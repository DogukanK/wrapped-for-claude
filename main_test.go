package main

import (
	"bytes"
	"encoding/json"
	"image/png"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

func newTestServer(t *testing.T) (*server, http.Handler) {
	t.Helper()
	sv, err := newServer(t.TempDir(), "", false)
	if err != nil {
		t.Fatal(err)
	}
	return sv, sv.routes()
}

func validShare() Share {
	return Share{Year: 2026, Name: "Ada", Chats: 120, Days: 80, Streak: 9, Persona: "night_owl",
		Badges: []string{"streak7", "centurion"}, Hours: "000000012345678998765432", PeakHour: 15, Level: 7}
}

func post(h http.Handler, body any, origin string) *httptest.ResponseRecorder {
	b, _ := json.Marshal(body)
	r := httptest.NewRequest(http.MethodPost, "/api/share", bytes.NewReader(b))
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestSanitize(t *testing.T) {
	s := validShare()
	s.Name = `<script>alert(1)</script> Ada "Lovelace" with a very long name indeed`
	s.Badges = append(s.Badges, "BAD BADGE!", "<img>")
	s.Chats = -5
	s.Sessions = 3
	s.Hours = "not-24-digits"
	if err := s.sanitize(); err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(s.Name, `<>"/()`) || len([]rune(s.Name)) > 24 {
		t.Errorf("name not sanitized: %q", s.Name)
	}
	if len(s.Badges) != 2 || s.Chats != 0 || s.Hours != strings.Repeat("0", 24) {
		t.Errorf("fields not sanitized: %+v", s)
	}
	for _, bad := range []Share{{Year: 1999, Persona: "x", Chats: 1}, {Year: 2026, Persona: "Bad Persona", Chats: 1}, {Year: 2026, Persona: "x"}} {
		if err := bad.sanitize(); err == nil {
			t.Errorf("expected rejection for %+v", bad)
		}
	}
}

func TestShareLifecycle(t *testing.T) {
	_, h := newTestServer(t)
	w := post(h, validShare(), "")
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	var created struct{ ID, Token, URL string }
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || !idRe.MatchString(created.ID) {
		t.Fatalf("bad create response: %s", w.Body)
	}

	get := func(path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec
	}
	if g := get("/api/share/" + created.ID); g.Code != 200 || strings.Contains(g.Body.String(), "delHash") {
		t.Fatalf("get: %d %s", g.Code, g.Body)
	}
	page := get("/w/" + created.ID)
	if !strings.Contains(page.Body.String(), `property="og:image" content="http://example.com/og/`+created.ID+`.png"`) {
		t.Errorf("share page missing og:image")
	}
	if page.Header().Get("Content-Security-Policy") == "" {
		t.Errorf("missing CSP")
	}
	og := get("/og/" + created.ID + ".png")
	if og.Code != 200 {
		t.Fatalf("og: %d", og.Code)
	}
	if cc := og.Header().Get("Cache-Control"); cc != "public, max-age=86400, s-maxage=86400" {
		t.Errorf("og cache: %q", cc)
	}
	if cc := og.Header().Get("CDN-Cache-Control"); cc != "max-age=86400" {
		t.Errorf("og CDN-Cache-Control: %q (Cloudflare never sees s-maxage)", cc)
	}
	if cc := page.Header().Get("CDN-Cache-Control"); cc != "max-age=60, stale-while-revalidate=60" {
		t.Errorf("share page CDN-Cache-Control: %q", cc)
	}
	if img, err := png.Decode(og.Body); err != nil || img.Bounds().Dx() != 1200 || img.Bounds().Dy() != 630 {
		t.Fatalf("og image invalid: %v", err)
	}

	del := func(token string) int {
		r := httptest.NewRequest(http.MethodDelete, "/api/share/"+created.ID, nil)
		r.Header.Set("X-Delete-Token", token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		return rec.Code
	}
	if c := del("wrong"); c != http.StatusForbidden {
		t.Errorf("delete with wrong token: %d", c)
	}
	if c := del(created.Token); c != http.StatusOK {
		t.Errorf("delete: %d", c)
	}
	if g := get("/api/share/" + created.ID); g.Code != http.StatusNotFound {
		t.Errorf("still present after delete: %d", g.Code)
	}
	if g := get("/w/" + created.ID); g.Code != http.StatusFound {
		t.Errorf("deleted share page should redirect: %d", g.Code)
	}
}

func TestCreateRejects(t *testing.T) {
	_, h := newTestServer(t)
	if w := post(h, validShare(), "https://evil.example"); w.Code != http.StatusForbidden {
		t.Errorf("cross-origin: %d", w.Code)
	}
	if w := post(h, map[string]any{"year": 2026}, ""); w.Code != http.StatusBadRequest {
		t.Errorf("empty: %d", w.Code)
	}
	big := validShare()
	big.Name = strings.Repeat("a", 10<<10)
	if w := post(h, big, ""); w.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("oversized: %d", w.Code)
	}
	for p, want := range map[string]int{"/nope": http.StatusFound, "/w": http.StatusFound, "/nope.js": http.StatusNotFound, "/app.js": http.StatusOK} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		if rec.Code != want || want == http.StatusFound && rec.Header().Get("Location") != "/" {
			t.Errorf("%s: %d %q, want %d", p, rec.Code, rec.Header().Get("Location"), want)
		}
	}
	for _, p := range []string{"/api/share/../../etc", "/api/share/ABCDEFGHIJ", "/og/nope.png"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		if rec.Code == 200 {
			t.Errorf("%s should not succeed", p)
		}
	}
}

func TestRateLimit(t *testing.T) {
	_, h := newTestServer(t)
	last := 0
	for i := 0; i < 12; i++ {
		last = post(h, validShare(), "").Code
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("expected rate limit, got %d", last)
	}
}

func TestPercentile(t *testing.T) {
	sv, _ := newTestServer(t)
	for i, n := range []int{10, 20, 30, 40} {
		s := validShare()
		s.Chats = n
		if err := sv.st.put("aaaaaaaaa"+string(rune('a'+i)), &s); err != nil {
			t.Fatal(err)
		}
	}
	if pct, total := sv.st.percentile(35); pct != 75 || total != 4 {
		t.Errorf("percentile = %d of %d", pct, total)
	}
}

func TestClassShare(t *testing.T) {
	sv, _ := newTestServer(t)
	for i, c := range []string{"night_shift_architect", "night_shift_architect", "pair_programmer"} {
		s := validShare()
		s.Persona = c
		if err := sv.st.put("bbbbbbbbb"+string(rune('a'+i)), &s); err != nil {
			t.Fatal(err)
		}
	}
	if got := sv.st.classShare("night_shift_architect"); got != 67 {
		t.Errorf("classShare = %d, want 67", got)
	}
	if err := sv.st.del("bbbbbbbbba"); err != nil {
		t.Fatal(err)
	}
	if got := sv.st.classShare("pair_programmer"); got != 50 {
		t.Errorf("after delete classShare = %d, want 50", got)
	}
	if got := sv.st.classShare(""); got != 0 {
		t.Errorf("empty class = %d, want 0", got)
	}
}

func TestFraming(t *testing.T) {
	_, h := newTestServer(t)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if csp := rec.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'self'") {
		t.Errorf("the demo preview needs same-origin framing: %s", csp)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/cc.py", nil))
	if rec.Code != http.StatusNotFound {
		t.Errorf("the old helper script is still served: %d", rec.Code)
	}
}

func TestLandingSocialPreview(t *testing.T) {
	sv, _ := newTestServer(t)
	const origin = "https://wrapped.example.com"
	sv.baseURL = origin
	h := sv.routes()

	for _, tc := range []struct{ path, canonical, title string }{
		{"/?utm_source=launch", origin + "/", "Your Claude and Claude Code year in review"},
		{"/?demo=cards&utm_source=launch", origin + "/?demo", "Try the Wrapped for Claude demo"},
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.path, nil))
		for _, want := range []string{
			`<link rel="canonical" href="` + tc.canonical + `">`,
			`<meta property="og:image" content="` + origin + `/social-preview.png">`,
			`<meta name="twitter:card" content="summary_large_image">`,
			tc.title,
		} {
			if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), want) {
				t.Errorf("%s: status %d, missing %s", tc.path, rec.Code, want)
			}
		}
	}

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/social-preview.png", nil))
	config, err := png.DecodeConfig(rec.Body)
	if rec.Code != http.StatusOK || err != nil || config.Width != 1200 || config.Height != 630 {
		t.Errorf("social image: status %d, size %dx%d, decode error %v", rec.Code, config.Width, config.Height, err)
	}
}

func TestLegacyOrigin(t *testing.T) {
	sv, _ := newTestServer(t)
	const current = "https://wrapped.example.com"
	const legacy = "https://old.example.com"
	sv.baseURL = current
	if err := sv.setLegacyURL(legacy); err != nil {
		t.Fatal(err)
	}
	h := sv.routes()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, legacy+"/?demo=cards", nil))
	if rec.Code != http.StatusTemporaryRedirect || rec.Header().Get("Location") != current+"/?demo=cards" {
		t.Fatalf("legacy landing: status %d, redirect %q", rec.Code, rec.Header().Get("Location"))
	}

	body, err := json.Marshal(validShare())
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, legacy+"/api/share", bytes.NewReader(body))
	req.Header.Set("Origin", legacy)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("legacy publish: %d %s", rec.Code, rec.Body.String())
	}
	var share struct{ ID, URL, Token string }
	if err := json.Unmarshal(rec.Body.Bytes(), &share); err != nil {
		t.Fatal(err)
	}
	if share.URL != legacy+"/w/"+share.ID {
		t.Fatalf("legacy card URL %q", share.URL)
	}

	for _, origin := range []string{current, legacy} {
		req := httptest.NewRequest(http.MethodGet, origin+"/w/"+share.ID, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), origin+"/og/"+share.ID+".png") {
			t.Errorf("share at %s: status %d or missing preview", origin, rec.Code)
		}
	}
	req = httptest.NewRequest(http.MethodDelete, legacy+"/api/share/"+share.ID, nil)
	req.Header.Set("X-Delete-Token", share.Token)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("legacy delete: %d %s", rec.Code, rec.Body.String())
	}
}

func TestOGVariants(t *testing.T) {
	for _, s := range []Share{
		{Year: 2026, Name: "Örnek Kişi Üzüm Çağrı", Lang: "tr", Chats: 40, Sessions: 30, Tools: 1200, Persona: "orchestrator", Level: 10, Hours: "000000001234567898765432", PeakHour: 18},
		{Year: 2026, Lang: "en", Chats: 2_400_000, Msgs: 12345, Days: 300, Persona: "unknown_persona", Level: 99},
		{Year: 2026, Lang: "en", Sessions: 5, Tools: 9, Prompts: 3, Persona: "night_owl", Level: 1, Hours: "bad"},
	} {
		b, err := renderOG(&s, "wrapped.example.com")
		if err != nil {
			t.Fatal(err)
		}
		if img, err := png.Decode(bytes.NewReader(b)); err != nil || img.Bounds().Dx() != ogW || img.Bounds().Dy() != ogH {
			t.Fatalf("bad image for %+v: %v", s, err)
		}
	}
	tr := ogTexts["tr"]
	for n, want := range map[int]string{999: "999", 8182: "8.182", 12600: "13K", 2_110_205: "2,1M"} {
		if got := tr.num(n); got != want {
			t.Errorf("num(%d) = %q, want %q", n, got, want)
		}
	}
}

// A stored card keeps the figures it displays and nothing else.
func TestTrimToShown(t *testing.T) {
	s := validShare()
	s.Chats, s.Sessions, s.Tools, s.Prompts, s.Msgs = 140, 191, 7265, 900, 5000
	s.WildTools, s.WildMins, s.Nights, s.Streak = 640, 43, 164, 8
	s.Longest, s.Words, s.Thanks, s.Busy = 184, 120000, 212, 9
	if err := s.sanitize(); err != nil {
		t.Fatal(err)
	}
	// wild, night and streak fill the three slots; everything behind them is dropped
	if s.WildTools != 640 || s.WildMins != 43 || s.Nights != 164 || s.Streak != 8 {
		t.Errorf("shown facts were lost: %+v", s)
	}
	if s.Longest != 0 || s.Words != 0 || s.Thanks != 0 || s.Busy != 0 || s.Msgs != 0 || s.Prompts != 0 {
		t.Errorf("figures that are not on the card were kept: %+v", s)
	}
	raw, _ := json.Marshal(s)
	for _, gone := range []string{"topTool", "topCat", "outTok", `"xp"`, `"night"`} {
		if strings.Contains(string(raw), gone) {
			t.Errorf("%s must not be stored: %s", gone, raw)
		}
	}

	chat := validShare()
	chat.Sessions, chat.Tools, chat.Prompts, chat.Chats, chat.Msgs, chat.Words = 0, 0, 0, 50, 900, 30000
	if err := chat.sanitize(); err != nil {
		t.Fatal(err)
	}
	if chat.Msgs != 900 || chat.Words != 30000 {
		t.Errorf("a chat-only card shows messages and may show words: %+v", chat)
	}

	code := validShare()
	code.Chats, code.Msgs, code.Sessions, code.Tools, code.Prompts = 0, 0, 27, 1293, 144
	if err := code.sanitize(); err != nil {
		t.Fatal(err)
	}
	if code.Prompts != 144 {
		t.Errorf("a Claude Code-only card shows prompts: %+v", code)
	}
}

// Cloudflare sits in front and keeps what it is told even across deploys: the page must name its
// scripts by content, and files without a version must not stay at Cloudflare for long.
func TestStaticCaching(t *testing.T) {
	_, h := newTestServer(t)
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		return rec
	}
	home := get("/").Body.String()
	m := regexp.MustCompile(`src="(/app\.js\?v=[0-9a-f]{12})"`).FindStringSubmatch(home)
	if m == nil || strings.Contains(home, `"/core.css"`) {
		t.Fatalf("home page must version its assets")
	}
	if rec := get(m[1]); rec.Code != 200 || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("versioned asset: %d %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	rec := get("/app.js")
	if rec.Header().Get("CDN-Cache-Control") != "max-age=300" || !strings.Contains(rec.Header().Get("Vercel-CDN-Cache-Control"), "max-age=86400") {
		t.Errorf("unversioned asset: CDN %q, Vercel %q", rec.Header().Get("CDN-Cache-Control"), rec.Header().Get("Vercel-CDN-Cache-Control"))
	}
	if rec := get("/about"); rec.Code != http.StatusFound || rec.Header().Get("CDN-Cache-Control") != "max-age=3600" {
		t.Errorf("unknown page redirect must be cacheable: %d %q", rec.Code, rec.Header().Get("CDN-Cache-Control"))
	}
	if cc := get("/api/stats").Header().Get("CDN-Cache-Control"); cc != "max-age=60" {
		t.Errorf("stats CDN-Cache-Control: %q", cc)
	}
}

func TestWithServerArgs(t *testing.T) {
	baked := "-data /tmp/data -base-url https://w.example"
	if got := withServerArgs([]string{"wrapped"}, "", "3000"); len(got) != 1 {
		t.Fatalf("no baked flags must keep the local flow: %q", got)
	}
	if got := withServerArgs([]string{"wrapped", "local"}, baked, "3000"); len(got) != 2 || got[1] != "local" {
		t.Fatalf("explicit arguments must win: %q", got)
	}
	got := withServerArgs([]string{"wrapped"}, baked, "3000")
	want := []string{"wrapped", "-addr", "0.0.0.0:3000", "-data", "/tmp/data", "-base-url", "https://w.example"}
	if strings.Join(got, " ") != strings.Join(want, " ") || !isServerArgs(got[1:]) {
		t.Fatalf("got %q, want %q", got, want)
	}
	if got := withServerArgs([]string{"wrapped"}, baked, ""); got[2] != "0.0.0.0:8787" {
		t.Fatalf("missing PORT must fall back to 8787: %q", got)
	}
}
