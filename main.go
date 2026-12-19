// Wrapped for Claude: a small self-contained server.
//
// All analysis happens in the visitor's browser. The server only serves static
// files and stores the small, aggregate-only summary a visitor explicitly
// chooses to publish as a share link.
package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

//go:embed web
var webFS embed.FS

// Share is the only thing the server ever stores about a visitor.
// It contains aggregates only: no chat titles, no message text, no project names.
type Share struct {
	V         int      `json:"v"`
	Year      int      `json:"year"`
	Name      string   `json:"name"`
	Lang      string   `json:"lang"`
	Chats     int      `json:"chats"`
	Msgs      int      `json:"msgs"`
	Words     int      `json:"words"`
	Days      int      `json:"days"`
	Streak    int      `json:"streak"`
	PeakHour  int      `json:"peakHour"`
	Nights    int      `json:"nights"` // visits after midnight
	Sessions  int      `json:"sessions"`
	Prompts   int      `json:"prompts"`
	Tools     int      `json:"tools"`
	WildTools int      `json:"wildTools"` // tool calls in the busiest Claude Code session
	WildMins  int      `json:"wildMins"`
	Longest   int      `json:"longest"` // messages in the longest chat
	Thanks    int      `json:"thanks"`
	Busy      int      `json:"busy"` // visits on the busiest day
	Level     int      `json:"level"`
	Persona   string   `json:"persona"`
	Mod       string   `json:"mod,omitempty"` // class modifier, e.g. weekend_warrior
	Badges    []string `json:"badges"`
	Hours     string   `json:"hours"` // 24 digits 0-9: relative activity per hour of day, shape only

	Created int64  `json:"created"`
	DelHash string `json:"delHash,omitempty"`
}

var (
	idRe      = regexp.MustCompile(`^[a-z0-9]{10}$`)
	hoursRe   = regexp.MustCompile(`^[0-9]{24}$`)
	originRe  = regexp.MustCompile(`^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$`)
	slugRe    = regexp.MustCompile(`^[a-z0-9_]{1,24}$`)
	errTooBig = errors.New("payload too large")
)

func clamp(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// sanitize enforces strict bounds so stored shares can never carry free-form content.
func (s *Share) sanitize() error {
	s.V = 2
	if s.Year < 2023 || s.Year > 2100 {
		return errors.New("bad year")
	}
	name := strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == ' ' || r == '_' || r == '-' || r == '.' {
			return r
		}
		return -1
	}, s.Name)
	name = strings.TrimSpace(name)
	if r := []rune(name); len(r) > 24 {
		name = string(r[:24])
	}
	s.Name = name
	if s.Lang != "tr" {
		s.Lang = "en"
	}
	const big = 100_000_000
	s.Chats = clamp(s.Chats, 0, 1_000_000)
	s.Msgs = clamp(s.Msgs, 0, big)
	s.Words = clamp(s.Words, 0, 2_000_000_000)
	s.Days = clamp(s.Days, 0, 366)
	s.Streak = clamp(s.Streak, 0, 366)
	s.PeakHour = clamp(s.PeakHour, 0, 23)
	s.Nights = clamp(s.Nights, 0, 1_000_000)
	s.WildTools = clamp(s.WildTools, 0, 1_000_000)
	s.WildMins = clamp(s.WildMins, 0, 100_000)
	s.Longest = clamp(s.Longest, 0, 1_000_000)
	s.Thanks = clamp(s.Thanks, 0, big)
	s.Busy = clamp(s.Busy, 0, 100_000)
	if !hoursRe.MatchString(s.Hours) {
		s.Hours = strings.Repeat("0", 24)
	}
	s.Sessions = clamp(s.Sessions, 0, 1_000_000)
	s.Prompts = clamp(s.Prompts, 0, big)
	s.Tools = clamp(s.Tools, 0, big)
	s.Level = clamp(s.Level, 1, 999)
	if !slugRe.MatchString(s.Persona) {
		return errors.New("bad persona")
	}
	if s.Mod != "" && !slugRe.MatchString(s.Mod) {
		s.Mod = ""
	}
	if len(s.Badges) > 32 {
		s.Badges = s.Badges[:32]
	}
	out := s.Badges[:0]
	for _, b := range s.Badges {
		if slugRe.MatchString(b) {
			out = append(out, b)
		}
	}
	s.Badges = out
	if s.Chats == 0 && s.Sessions == 0 {
		return errors.New("empty")
	}
	s.trimToShown()
	return nil
}

// trimToShown zeroes every figure the card does not display, so a stored card holds what it shows and no more.
// The order and thresholds repeat facts() and shown() in web/app.js; change them together.
func (s *Share) trimToShown() {
	lev := 0
	if s.Prompts > 0 {
		lev = int(math.Round(float64(s.Tools) / float64(s.Prompts)))
	}
	candidates := []struct {
		ok  bool
		key string
	}{
		{s.WildTools >= 100 && s.WildMins > 0, "wild"}, {s.Nights >= 5, "night"}, {s.Streak >= 5, "streak"}, {s.Longest >= 60, "long"},
		{lev >= 5, "lev"}, {s.Words >= 20000, "words"}, {s.Thanks >= 50, "thanks"}, {s.Busy >= 5, "busy"},
	}
	picked := map[string]bool{}
	for _, c := range candidates {
		if c.ok && len(picked) < 3 {
			picked[c.key] = true
		}
	}
	if !(s.Chats > 0 && s.Sessions == 0) {
		s.Msgs = 0
	}
	if s.Chats > 0 && !picked["lev"] {
		s.Prompts = 0
	}
	if !picked["wild"] {
		s.WildTools, s.WildMins = 0, 0
	}
	if !picked["night"] {
		s.Nights = 0
	}
	if !picked["long"] {
		s.Longest = 0
	}
	if !picked["words"] {
		s.Words = 0
	}
	if !picked["thanks"] {
		s.Thanks = 0
	}
	if !picked["busy"] {
		s.Busy = 0
	}
}

// Activity is the single number shares are ranked by.
func (s *Share) activity() int { return s.Chats + s.Sessions }

type store struct {
	dir string
	mu  sync.RWMutex
	act map[string]int    // id -> activity, for percentiles
	cls map[string]string // id -> class, for the class share
}

func newStore(dir string) (*store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	st := &store{dir: dir, act: map[string]int{}, cls: map[string]string{}}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		id := strings.TrimSuffix(e.Name(), ".json")
		if !idRe.MatchString(id) {
			continue
		}
		if s, err := st.get(id); err == nil {
			st.act[id] = s.activity()
			st.cls[id] = s.Persona
		}
	}
	return st, nil
}

func (st *store) path(id string) string { return filepath.Join(st.dir, id+".json") }

func (st *store) get(id string) (*Share, error) {
	if !idRe.MatchString(id) {
		return nil, os.ErrNotExist
	}
	b, err := os.ReadFile(st.path(id))
	if err != nil {
		return nil, err
	}
	var s Share
	if err := json.Unmarshal(b, &s); err != nil {
		return nil, err
	}
	return &s, nil
}

func (st *store) put(id string, s *Share) error {
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	tmp := st.path(id) + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, st.path(id)); err != nil {
		return err
	}
	st.mu.Lock()
	st.act[id] = s.activity()
	st.cls[id] = s.Persona
	st.mu.Unlock()
	return nil
}

func (st *store) del(id string) error {
	st.mu.Lock()
	delete(st.act, id)
	delete(st.cls, id)
	st.mu.Unlock()
	return os.Remove(st.path(id))
}

// percentile returns the share of published wraps with strictly less activity, and the total count.
func (st *store) percentile(activity int) (pct int, total int) {
	st.mu.RLock()
	defer st.mu.RUnlock()
	total = len(st.act)
	if total == 0 {
		return 0, 0
	}
	below := 0
	for _, a := range st.act {
		if a < activity {
			below++
		}
	}
	return below * 100 / total, total
}

// classShare is the rounded percentage of published cards with this class.
func (st *store) classShare(class string) int {
	st.mu.RLock()
	defer st.mu.RUnlock()
	if len(st.cls) == 0 || class == "" {
		return 0
	}
	n := 0
	for _, c := range st.cls {
		if c == class {
			n++
		}
	}
	return (n*100 + len(st.cls)/2) / len(st.cls)
}

func (st *store) count() int {
	st.mu.RLock()
	defer st.mu.RUnlock()
	return len(st.act)
}

const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"

func randString(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	for i := range b {
		b[i] = alphabet[int(b[i])%len(alphabet)]
	}
	return string(b)
}

// limiter is a fixed-window per-key counter. With Redis every instance shares the count; the map is
// used without Redis (local mode, self-hosting) and when Redis does not answer.
type limiter struct {
	mu     sync.Mutex
	hits   map[string]int
	window time.Duration
	max    int
	reset  time.Time
	name   string // Redis key part, e.g. "post"
	redis  *redisREST
}

func newLimiter(max int, window time.Duration) *limiter {
	return &limiter{hits: map[string]int{}, window: window, max: max, reset: time.Now().Add(window)}
}

func (l *limiter) allow(key string) bool {
	if l.redis != nil {
		win := strconv.FormatInt(time.Now().Unix()/int64(l.window/time.Second), 10)
		n, err := l.redis.incr("rl:"+l.name+":"+win+":"+key, l.window)
		if err == nil {
			return n <= l.max
		}
		log.Printf("limiter %s: %v", l.name, err)
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if now := time.Now(); now.After(l.reset) {
		l.hits = map[string]int{}
		l.reset = now.Add(l.window)
	}
	l.hits[key]++
	return l.hits[key] <= l.max
}

// shareStore holds published cards: the data folder by default, Redis on Vercel (kv.go).
type shareStore interface {
	get(id string) (*Share, error)
	put(id string, s *Share) error
	del(id string) error
	percentile(activity int) (pct int, total int)
	classShare(class string) int
	count() int
}

// blobBackend holds the encrypted phone links for blobTTL.
type blobBackend interface {
	put(data []byte) (string, error)
	get(id string) ([]byte, error)
}

type server struct {
	st             shareStore
	static         fs.FS
	index          []byte
	installScripts map[string]string // install.sh and install.ps1, origin not yet filled in
	dl             fs.FS             // prebuilt programs for the install scripts; nil turns /dl off
	shareTmpl      *template.Template
	baseURL        string
	legacyURL      string
	legacyHost     string
	trustXFF       bool
	ipHeaders      []string // set by the hosting platform, trusted as the client address when present
	proxySecret    string   // when set, ipHeaders but the last need it in proxySecretHeader
	analytics      string   // script tag for the public site's analytics; empty in local mode and tests
	csp            string
	postLim        *limiter
	blobLim        *limiter
	blobs          blobBackend
	ogLim          *limiter
	ogMu           sync.Mutex
	ogCache        map[string][]byte
}

// clientIP honours X-Forwarded-For only when the direct peer is a local reverse proxy.
const proxySecretHeader = "X-Wrapped-Proxy"

// version is set at release time with -ldflags "-X main.version=vX.Y.Z".
var version = "dev"

// serverArgs holds server flags baked in at build time (scripts/vercel-build.sh). Vercel starts the binary with
// no arguments and a PORT, which would otherwise run the local flow.
var serverArgs = ""

// withServerArgs turns a bare start into a server start when flags were baked in.
func withServerArgs(args []string, baked, port string) []string {
	if baked == "" || len(args) != 1 {
		return args
	}
	if port == "" {
		port = "8787"
	}
	return append([]string{args[0], "-addr", "0.0.0.0:" + port}, strings.Fields(baked)...)
}

func (sv *server) clientIP(r *http.Request) string {
	// Anyone reaching the platform URL directly can forge CF-Connecting-IP, so with a proxy secret set only
	// requests carrying it (added by a Cloudflare rule) may use the earlier headers; the rest get the last one,
	// which the platform sets itself.
	hs := sv.ipHeaders
	if sv.proxySecret != "" && len(hs) > 1 && subtle.ConstantTimeCompare([]byte(r.Header.Get(proxySecretHeader)), []byte(sv.proxySecret)) != 1 {
		hs = hs[len(hs)-1:]
	}
	for _, h := range hs {
		if v := strings.TrimSpace(r.Header.Get(h)); v != "" {
			return v
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if sv.trustXFF {
		if ip := net.ParseIP(host); ip != nil && (ip.IsLoopback() || ip.IsPrivate()) {
			if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
				parts := strings.Split(xff, ",")
				return strings.TrimSpace(parts[len(parts)-1])
			}
		}
	}
	return host
}

func (sv *server) origin(r *http.Request) string {
	if sv.isLegacy(r) {
		return sv.legacyURL
	}
	if sv.baseURL != "" {
		return sv.baseURL
	}
	scheme := "http"
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}

func (sv *server) isLegacy(r *http.Request) bool {
	return sv.legacyHost != "" && strings.EqualFold(r.Host, sv.legacyHost)
}

func (sv *server) setLegacyURL(raw string) error {
	raw = strings.TrimRight(raw, "/")
	if raw == "" {
		return nil
	}
	if !originRe.MatchString(raw) || !originRe.MatchString(sv.baseURL) ||
		!strings.HasPrefix(raw, "https://") || !strings.HasPrefix(sv.baseURL, "https://") {
		return errors.New("-legacy-url requires two valid HTTPS origins")
	}
	host := strings.TrimPrefix(raw, "https://")
	if strings.EqualFold(host, strings.TrimPrefix(sv.baseURL, "https://")) {
		return errors.New("-legacy-url must use a different host from -base-url")
	}
	sv.legacyURL, sv.legacyHost = raw, host
	return nil
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (sv *server) handleCreate(w http.ResponseWriter, r *http.Request) {
	if !sv.postLim.allow(sv.clientIP(r)) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	// Browsers always send Origin on cross-site POSTs; reject anything that is not us.
	if o := r.Header.Get("Origin"); o != "" && o != sv.origin(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "bad_origin"})
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<10))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": errTooBig.Error()})
		return
	}
	var s Share
	if err := json.Unmarshal(body, &s); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_json"})
		return
	}
	if err := s.sanitize(); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	id, token := randString(10), randString(24)
	sum := sha256.Sum256([]byte(token))
	s.DelHash = hex.EncodeToString(sum[:])
	s.Created = time.Now().Unix()
	if err := sv.st.put(id, &s); err != nil {
		log.Printf("store: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "store"})
		return
	}
	pct, total := sv.st.percentile(s.activity())
	writeJSON(w, http.StatusCreated, map[string]any{
		"id": id, "token": token, "url": sv.origin(r) + "/w/" + id, "pct": pct, "total": total, "cls": sv.st.classShare(s.Persona),
	})
}

func (sv *server) handleGet(w http.ResponseWriter, r *http.Request) {
	s, err := sv.st.get(r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
		return
	}
	s.DelHash = ""
	pct, total := sv.st.percentile(s.activity())
	writeJSON(w, http.StatusOK, map[string]any{"share": s, "pct": pct, "total": total, "cls": sv.st.classShare(s.Persona)})
}

func (sv *server) handleDelete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s, err := sv.st.get(id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
		return
	}
	sum := sha256.Sum256([]byte(r.Header.Get("X-Delete-Token")))
	if subtle.ConstantTimeCompare([]byte(hex.EncodeToString(sum[:])), []byte(s.DelHash)) != 1 {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "bad_token"})
		return
	}
	if err := sv.st.del(id); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "store"})
		return
	}
	sv.ogMu.Lock()
	delete(sv.ogCache, id)
	sv.ogMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (sv *server) handleStats(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=0, s-maxage=60") // a counter on the home page; a minute old is fine
	// Vercel's CDN answers for ten minutes, so the counter alone does not start the server.
	w.Header().Set("Vercel-CDN-Cache-Control", "max-age=600, stale-while-revalidate=3600")
	_ = json.NewEncoder(w).Encode(map[string]int{"total": sv.st.count()})
}

// handleSharePage serves the app shell with Open Graph tags for one share.
func (sv *server) handleSharePage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s, err := sv.st.get(id)
	if err != nil {
		http.Redirect(w, r, "/", http.StatusFound)
		return
	}
	name := s.Name
	if name == "" {
		name = "Someone"
	}
	origin := sv.origin(r)
	sv.writePage(w, pagePreview{
		Title: name + "'s " + itoa(s.Year) + " with Claude",
		Desc:  describe(s),
		URL:   origin + "/w/" + id,
		Image: origin + "/og/" + id + ".png",
		// The CDN may keep a deleted card's page up to two minutes; the OG image lingers up to a day.
		cache: "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
	})
}

type pagePreview struct {
	Title string
	Desc  string
	URL   string
	Image string
	quiet bool   // no analytics: the page holds a story decrypted in the browser
	cache string // optional Cache-Control override (default: no-cache)
}

func (sv *server) writePage(w http.ResponseWriter, preview pagePreview) {
	var meta strings.Builder
	if err := sv.shareTmpl.Execute(&meta, preview); err != nil {
		http.Error(w, "template", http.StatusInternalServerError)
		return
	}
	if !preview.quiet {
		meta.WriteString(sv.analytics)
	}
	page := strings.Replace(string(sv.index), "<!--OG-->", meta.String(), 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	cc := preview.cache
	if cc == "" {
		cc = "no-cache"
	}
	w.Header().Set("Cache-Control", cc)
	_, _ = io.WriteString(w, page)
}

func (sv *server) handleOG(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSuffix(r.PathValue("file"), ".png")
	sv.ogMu.Lock()
	png, ok := sv.ogCache[id]
	sv.ogMu.Unlock()
	if !ok {
		if !sv.ogLim.allow(sv.clientIP(r)) {
			http.Error(w, "slow down", http.StatusTooManyRequests)
			return
		}
		s, err := sv.st.get(id)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		png, err = renderOG(s, strings.TrimPrefix(strings.TrimPrefix(sv.baseURL, "https://"), "http://"))
		if err != nil {
			log.Printf("og: %v", err)
			http.Error(w, "render", http.StatusInternalServerError)
			return
		}
		sv.ogMu.Lock()
		if len(sv.ogCache) > 2000 { // crude bound; images are cheap to re-render
			sv.ogCache = map[string][]byte{}
		}
		sv.ogCache[id] = png
		sv.ogMu.Unlock()
	}
	w.Header().Set("Content-Type", "image/png")
	// A card's picture never changes; a deleted one may linger a day, as crawlers keep their own copy anyway.
	w.Header().Set("Cache-Control", "public, max-age=86400, s-maxage=86400")
	_, _ = w.Write(png)
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func describe(s *Share) string {
	parts := []string{}
	if s.Chats > 0 {
		parts = append(parts, itoa(s.Chats)+" chats")
	}
	if s.Sessions > 0 {
		parts = append(parts, itoa(s.Sessions)+" Claude Code sessions")
	}
	if s.Streak > 1 {
		parts = append(parts, itoa(s.Streak)+"-day streak")
	}
	parts = append(parts, "level "+itoa(s.Level))
	return strings.Join(parts, " · ") + ". Make yours: your chats stay on your device."
}

const securityCSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'"

func secure(next http.Handler) http.Handler { return secureWith(securityCSP, next) }

func secureWith(csp string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "geolocation=(), camera=(), microphone=()")
		next.ServeHTTP(&cdnWriter{ResponseWriter: w}, r)
	})
}

// untilDeploy keeps a response at Vercel's CDN, which every deploy purges, for anything that changes only with
// a deploy. Cloudflare still gets the shorter s-maxage through CDN-Cache-Control, as it is never purged.
const untilDeploy = "max-age=86400, stale-while-revalidate=604800"

var sMaxAgeRe = regexp.MustCompile(`s-maxage=(\d+)`)
var swrRe = regexp.MustCompile(`stale-while-revalidate=\d+`)

// cdnWriter copies a response's s-maxage into CDN-Cache-Control. Vercel strips s-maxage before Cloudflare
// sees it, so without the copy Cloudflare revalidates every request against the server.
type cdnWriter struct {
	http.ResponseWriter
	done bool
}

func (c *cdnWriter) mirror() {
	if c.done {
		return
	}
	c.done = true
	h := c.Header()
	cc := h.Get("Cache-Control")
	if m := sMaxAgeRe.FindStringSubmatch(cc); m != nil && h.Get("CDN-Cache-Control") == "" {
		v := "max-age=" + m[1]
		if swr := swrRe.FindString(cc); swr != "" {
			v += ", " + swr
		}
		h.Set("CDN-Cache-Control", v)
	}
}

func (c *cdnWriter) WriteHeader(code int)        { c.mirror(); c.ResponseWriter.WriteHeader(code) }
func (c *cdnWriter) Write(b []byte) (int, error) { c.mirror(); return c.ResponseWriter.Write(b) }
func (c *cdnWriter) Unwrap() http.ResponseWriter { return c.ResponseWriter }
func (c *cdnWriter) Flush() {
	if f, ok := c.ResponseWriter.(http.Flusher); ok {
		c.mirror()
		f.Flush()
	}
}

const ogTmpl = `<link rel="canonical" href="{{.URL}}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Wrapped for Claude">
<meta property="og:title" content="{{.Title}}">
<meta property="og:description" content="{{.Desc}}">
<meta property="og:url" content="{{.URL}}">
<meta property="og:image" content="{{.Image}}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{{.Title}}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{.Title}}">
<meta name="twitter:description" content="{{.Desc}}">
<meta name="twitter:image" content="{{.Image}}">
<meta name="twitter:image:alt" content="{{.Title}}">`

func newServer(dataDir, baseURL string, trustXFF bool) (*server, error) {
	var st shareStore
	var blobs blobBackend
	r := redisFromEnv()
	if r != nil {
		st, blobs = &redisStore{r}, &redisBlobs{r}
	} else {
		s, err := newStore(dataDir)
		if err != nil {
			return nil, err
		}
		st, blobs = s, &blobStore{dir: filepath.Join(dataDir, "blobs")}
	}
	static, err := fs.Sub(webFS, "web")
	if err != nil {
		return nil, err
	}
	index, err := fs.ReadFile(static, "index.html")
	if err != nil {
		return nil, err
	}
	// Cloudflare isn't purged on deploy, so the page names its own scripts and styles by content.
	for _, name := range []string{"core.css", "style.css", "core.js", "app.js"} {
		b, err := fs.ReadFile(static, name)
		if err != nil {
			return nil, err
		}
		sum := sha256.Sum256(b)
		index = bytes.ReplaceAll(index, []byte(`"/`+name+`"`), []byte(`"/`+name+`?v=`+hex.EncodeToString(sum[:6])+`"`))
	}
	installs := map[string]string{}
	for _, name := range []string{"install.sh", "install.ps1", "skill.md"} {
		b, err := fs.ReadFile(static, name)
		if err != nil {
			return nil, err
		}
		installs[name] = string(b)
	}
	sv := &server{
		st: st, static: static, index: index, installScripts: installs,
		shareTmpl: template.Must(template.New("og").Parse(ogTmpl)),
		baseURL:   strings.TrimRight(baseURL, "/"),
		trustXFF:  trustXFF,
		csp:       securityCSP,
		postLim:   newLimiter(10, time.Hour),
		blobLim:   newLimiter(30, time.Hour),
		blobs:     blobs,
		ogLim:     newLimiter(120, time.Minute),
		ogCache:   map[string][]byte{},
	}
	for name, l := range map[string]*limiter{"post": sv.postLim, "blob": sv.blobLim, "og": sv.ogLim} {
		l.name, l.redis = name, r
	}
	return sv, nil
}

func (sv *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/share", sv.handleCreate)
	mux.HandleFunc("GET /api/share/{id}", sv.handleGet)
	mux.HandleFunc("DELETE /api/share/{id}", sv.handleDelete)
	mux.HandleFunc("GET /api/stats", sv.handleStats)
	mux.HandleFunc("GET /w/{id}", sv.handleSharePage)
	mux.HandleFunc("POST /api/blob", sv.handleBlobCreate)
	mux.HandleFunc("GET /api/blob/{id}", sv.handleBlobGet)
	mux.HandleFunc("GET /o/{id}", sv.handleBlobPage)
	mux.HandleFunc("GET /og/{file}", sv.handleOG)
	mux.HandleFunc("GET /install.sh", sv.handleInstall)
	mux.HandleFunc("GET /install.ps1", sv.handleInstall)
	mux.HandleFunc("GET /skill.md", sv.handleInstall)
	mux.HandleFunc("GET /dl/{file}", sv.handleDL)
	mux.HandleFunc("GET /dl/{sum}/{file}", sv.handleDL)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, "ok") })
	files := http.FileServer(http.FS(sv.static))
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			if sv.isLegacy(r) {
				target := sv.baseURL + "/"
				if r.URL.RawQuery != "" {
					target += "?" + r.URL.RawQuery
				}
				http.Redirect(w, r, target, http.StatusTemporaryRedirect)
				return
			}
			origin := sv.origin(r)
			preview := pagePreview{
				Title: "Wrapped for Claude | Your Claude and Claude Code year in review",
				Desc:  "See what your Claude Code tokens would cost on the API, your busiest hour, longest streak and developer persona. Processed locally on your device.",
				URL:   origin + "/",
				Image: origin + "/social-preview.png",
				cache: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
			}
			w.Header().Set("Vercel-CDN-Cache-Control", untilDeploy)
			if r.URL.Query().Has("demo") {
				preview.Title = "Try the Wrapped for Claude demo"
				preview.URL += "?demo"
			}
			sv.writePage(w, preview)
			return
		}
		// A mistyped or outdated page link lands on the home page; a missing file still gets a 404.
		if _, err := fs.Stat(sv.static, strings.TrimPrefix(r.URL.Path, "/")); err != nil && !strings.Contains(path.Base(r.URL.Path), ".") {
			// Crawlers guess /about, /contact and the like over and over; answer them from the CDN.
			w.Header().Set("Cache-Control", "public, max-age=3600, s-maxage=3600")
			w.Header().Set("Vercel-CDN-Cache-Control", untilDeploy)
			http.Redirect(w, r, "/", http.StatusFound)
			return
		}
		h := w.Header()
		switch {
		case strings.HasPrefix(r.URL.Path, "/fonts/") || r.URL.Query().Has("v"):
			h.Set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable")
		default:
			// Vercel's cache is purged on every deploy, Cloudflare's is not: keep the long copy at Vercel and
			// let Cloudflare check back every five minutes, which Vercel answers without the server.
			browser := "300"
			if strings.HasPrefix(r.URL.Path, "/install/") || strings.HasPrefix(r.URL.Path, "/social/") ||
				strings.HasSuffix(r.URL.Path, ".png") || strings.HasSuffix(r.URL.Path, ".ico") || strings.HasSuffix(r.URL.Path, ".svg") {
				browser = "3600"
			}
			h.Set("Cache-Control", "public, max-age="+browser)
			h.Set("Vercel-CDN-Cache-Control", untilDeploy)
			h.Set("CDN-Cache-Control", "max-age=300")
		}
		files.ServeHTTP(w, r)
	})
	return secureWith(sv.csp, mux)
}

// setAnalytics turns on the same analytics as kurnaz.dev for the public site: Vercel Web Analytics and
// Speed Insights (same origin), GA4 and PostHog, and lets Cloudflare's own beacon through the CSP.
// web/analytics.js sends page views without the "#" part, with autocapture and session recording off.
// "wrapped local" never calls this.
func (sv *server) setAnalytics(vercel bool, gaID, posthogKey, posthogHost string) error {
	if !vercel && gaID == "" && posthogKey == "" {
		return nil
	}
	if posthogHost == "" {
		posthogHost = "https://eu.i.posthog.com"
	}
	if gaID != "" && !regexp.MustCompile(`^G-[A-Z0-9]+$`).MatchString(gaID) ||
		posthogKey != "" && !regexp.MustCompile(`^phc_[A-Za-z0-9]+$`).MatchString(posthogKey) ||
		!regexp.MustCompile(`^https://[a-z0-9-]+\.i\.posthog\.com$`).MatchString(posthogHost) {
		return errors.New("bad analytics settings")
	}
	tag := `<script defer src="/analytics.js"`
	scripts, connects, imgs := []string{"'self'", "https://static.cloudflareinsights.com"}, []string{"'self'", "https://cloudflareinsights.com"}, []string{"'self'", "data:", "blob:"}
	if vercel {
		tag += ` data-vercel="1"`
	}
	if gaID != "" {
		tag += ` data-ga="` + gaID + `"`
		scripts = append(scripts, "https://www.googletagmanager.com")
		connects = append(connects, "https://*.google-analytics.com", "https://*.analytics.google.com", "https://*.googletagmanager.com")
		imgs = append(imgs, "https://*.google-analytics.com", "https://*.googletagmanager.com")
	}
	if posthogKey != "" {
		assets := strings.Replace(posthogHost, ".i.posthog.com", "-assets.i.posthog.com", 1)
		tag += ` data-ph-key="` + posthogKey + `" data-ph-host="` + posthogHost + `"`
		scripts = append(scripts, assets)
		connects = append(connects, posthogHost, assets)
	}
	sv.analytics = tag + "></script>"
	sv.csp = "default-src 'self'; img-src " + strings.Join(imgs, " ") + "; style-src 'self' 'unsafe-inline'; script-src " +
		strings.Join(scripts, " ") + "; connect-src " + strings.Join(connects, " ") +
		"; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'"
	return nil
}

// isServerArgs reports whether args start with one of the HTTP server flags rather than a local CLI option.
func isServerArgs(args []string) bool {
	if len(args) == 0 {
		return false
	}
	first := strings.TrimLeft(args[0], "-")
	if i := strings.IndexByte(first, '='); i >= 0 {
		first = first[:i]
	}
	switch first {
	case "addr", "data", "base-url", "legacy-url", "trust-proxy", "dl", "ip-header":
		return true
	}
	return false
}

func main() {
	os.Args = withServerArgs(os.Args, serverArgs, os.Getenv("PORT"))
	// No arguments (as npx, brew or a double click run it) or local flags mean the local flow; the server gets server flags.
	if len(os.Args) == 2 && (os.Args[1] == "--version" || os.Args[1] == "-version" || os.Args[1] == "version") {
		fmt.Println("wrapped", version)
		return
	}
	if len(os.Args) == 1 || os.Args[1] == "local" {
		if err := runLocal(os.Args[min(2, len(os.Args)):]); err != nil {
			log.Fatal(err)
		}
		return
	}
	switch os.Args[1] {
	case "install-skill", "uninstall-skill", "keep-year":
		if err := runLocal(append([]string{"--" + os.Args[1]}, os.Args[2:]...)); err != nil {
			log.Fatal(err)
		}
		return
	}
	if !isServerArgs(os.Args[1:]) {
		if err := runLocal(os.Args[1:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	addr := flag.String("addr", "127.0.0.1:8787", "listen address")
	data := flag.String("data", "./data", "directory for published share summaries")
	base := flag.String("base-url", "", "public origin, e.g. https://wrapped.example.com (recommended behind a proxy)")
	legacy := flag.String("legacy-url", "", "previous HTTPS origin for existing share links and installers")
	trust := flag.Bool("trust-proxy", true, "honour X-Forwarded-For from loopback/private peers")
	dl := flag.String("dl", "", "folder with the prebuilt programs that install.sh and install.ps1 download (empty: off)")
	ipHeaders := flag.String("ip-header", "", "comma-separated headers the hosting platform sets to the client address, e.g. CF-Connecting-IP,X-Real-IP")
	flag.Parse()

	sv, err := newServer(*data, *base, *trust)
	if err != nil {
		log.Fatal(err)
	}
	if err := sv.setLegacyURL(*legacy); err != nil {
		log.Fatal(err)
	}
	switch {
	case *dl != "":
		sv.dl = os.DirFS(*dl)
	case embeddedDL != nil:
		sv.dl = embeddedDL
	}
	if *ipHeaders != "" {
		sv.ipHeaders = strings.Split(*ipHeaders, ",")
		sv.proxySecret = strings.TrimSpace(os.Getenv("WRAPPED_PROXY_SECRET"))
	}
	if err := sv.setAnalytics(os.Getenv("WRAPPED_VERCEL_ANALYTICS") == "1", os.Getenv("WRAPPED_GA_ID"),
		os.Getenv("WRAPPED_POSTHOG_KEY"), os.Getenv("WRAPPED_POSTHOG_HOST")); err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{
		Addr: *addr, Handler: sv.routes(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second,
		WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}
	log.Printf("wrapped-for-claude listening on %s (data: %s)", *addr, *data)
	log.Fatal(srv.ListenAndServe())
}
