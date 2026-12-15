package main

import (
	"bytes"
	"compress/zlib"
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func sampleAgg() *codeAgg {
	return &codeAgg{Kind: "claude-code-wrapped", V: 2,
		Sessions: []codeSession{
			{Start: "2025-12-31T23:30", Prompts: 1, Tools: 2, Mins: 30, Src: "t", App: "c"},
			{Start: "2026-03-01T22:10", Prompts: 4, Tools: 9, Mins: 50, Src: "t", App: "c"},
			{Start: "2026-03-02T23:05", Prompts: 2, Tools: 1, Mins: 20, Src: "h"},
			{Start: "2026-03-03T00:15", Prompts: 3, Tools: 0, Mins: 10, Src: "d", App: "d"},
			{Start: "broken", Prompts: 9},
		},
		Tools:    map[string]int{"Read": 5, "Bash": 9, "Edit": 5, "Grep": 1},
		Models:   map[string]int{"claude-opus-5-5": 3},
		Daily:    map[string]dayTotal{"2026-03-05": {Msgs: 3, Sessions: 1}, "2026-03-04": {}},
		Coverage: []covRow{{ID: "stats", Status: "ok"}},
	}
}

// The address carries sessions as minutes since Jan 1 of the first year, wall-clock, and leaves the coverage out.
func TestCompactSummary(t *testing.T) {
	raw, err := compactSummary(sampleAgg())
	if err != nil {
		t.Fatal(err)
	}
	var c map[string]any
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	if c["v"] != float64(3) || c["y0"] != float64(2025) || c["coverage"] != nil || c["sessions"] != nil {
		t.Fatalf("shape: %s", raw)
	}
	s := c["s"].([]any)
	if len(s) != 4 {
		t.Fatalf("want 4 sessions (the broken one dropped), got %d", len(s))
	}
	first := s[0].([]any)
	if first[0] != float64(364*1440+23*60+30) || first[4] != "t" || first[5] != "c" {
		t.Fatalf("first session: %v", first)
	}
	second := s[1].([]any) // across the new year: 365 days of 2025, then Feb (28) and Jan (31)
	if second[0] != float64((365+31+28)*1440+22*60+10) {
		t.Fatalf("second session: %v", second)
	}
}

func TestFragmentLink(t *testing.T) {
	small := fragmentLink("https://x.test", []byte(`{"v":3}`))
	if small != "https://x.test/#cc=j"+base64.RawURLEncoding.EncodeToString([]byte(`{"v":3}`)) {
		t.Fatalf("small: %s", small)
	}
	big := bytes.Repeat([]byte("a"), 5000)
	l := fragmentLink("https://x.test", big)
	if !strings.HasPrefix(l, "https://x.test/#cc=z") || len(l) > 200 {
		t.Fatalf("big: %d %s", len(l), l[:40])
	}
	zb, _ := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(l, "https://x.test/#cc=z"))
	zr, err := zlib.NewReader(bytes.NewReader(zb))
	if err != nil {
		t.Fatal(err)
	}
	back, _ := io.ReadAll(zr)
	if !bytes.Equal(back, big) {
		t.Fatal("zlib round trip")
	}
}

// The terminal's numbers are the story's numbers: this year's sessions, days from sessions and daily totals.
func TestTeaser(t *testing.T) {
	tz, ok := makeTeaser(sampleAgg(), time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC))
	if !ok {
		t.Fatal("no teaser")
	}
	if tz.Year != 2026 || tz.Sessions != 3 || tz.Prompts != 9 || tz.Hours != 1 {
		t.Fatalf("totals: %+v", tz)
	}
	if tz.Streak != 3 { // Mar 1-3 from sessions; Mar 4 has no activity, Mar 5 stands alone
		t.Fatalf("streak: %d", tz.Streak)
	}
	if tz.Peak != 22 {
		t.Fatalf("peak: %d", tz.Peak)
	}
	if strings.Join(tz.Tools, ",") != "Bash,Edit,Read" {
		t.Fatalf("tools: %v", tz.Tools)
	}
	if _, ok := makeTeaser(&codeAgg{}, time.Now()); ok {
		t.Fatal("teaser without data")
	}
	if l := (teaser{Hours: 1, Sessions: 1200, Prompts: 1, Streak: 1}).lines(); l[0] != "1 hour · 1,200 sessions · 1 prompt" {
		t.Fatalf("lines: %q", l)
	}
	aggWithUsage := sampleAgg()
	aggWithUsage.Detail = &detail{Usage: map[string]*[5]int64{"claude-opus-5-5": {1_000_000, 0, 0, 0, 5_000_000}}}
	if tz2, ok := makeTeaser(aggWithUsage, time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC)); !ok || int(tz2.APICost) != 104 || !strings.Contains(strings.Join(tz2.lines(), "\n"), "~$104 at API rates") {
		t.Fatalf("api cost teaser: %+v %q", tz2, tz2.lines())
	}
}

// The short link's server only ever holds bytes it cannot read; the key in the link decrypts them.
func TestPhoneLink(t *testing.T) {
	_, h := newTestServer(t)
	ts := httptest.NewServer(h)
	defer ts.Close()
	raw := []byte(`{"v":3,"y0":2026,"s":[]}`)
	link, err := phoneLink(ts.URL, raw)
	if err != nil {
		t.Fatal(err)
	}
	i := strings.Index(link, "/o/")
	j := strings.Index(link, "#k=")
	if i < 0 || j < 0 {
		t.Fatalf("link: %s", link)
	}
	id, key := link[i+3:j], link[j+3:]
	resp, err := http.Get(ts.URL + "/api/blob/" + id)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("get: %v %v", err, resp.Status)
	}
	blob, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if bytes.Contains(blob, []byte("y0")) {
		t.Fatal("blob is not encrypted")
	}
	k, _ := base64.RawURLEncoding.DecodeString(key)
	block, _ := aes.NewCipher(k)
	gcm, _ := cipher.NewGCM(block)
	plain, err := gcm.Open(nil, blob[:12], blob[12:], nil)
	if err != nil {
		t.Fatal(err)
	}
	zr, _ := zlib.NewReader(bytes.NewReader(plain))
	back, _ := io.ReadAll(zr)
	if !bytes.Equal(back, raw) {
		t.Fatalf("round trip: %s", back)
	}
	page, err := http.Get(ts.URL + "/o/" + id)
	if err != nil || page.StatusCode != http.StatusOK || page.Header.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("page: %v %v", err, page.Status)
	}
	page.Body.Close()
}

func TestBlobRules(t *testing.T) {
	sv, h := newTestServer(t)
	do := func(method, path string, body []byte, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	ok := bytes.Repeat([]byte{1}, 64)
	if w := do("POST", "/api/blob", ok, "https://evil.test"); w.Code != http.StatusForbidden {
		t.Fatalf("cross-site post: %d", w.Code)
	}
	if w := do("POST", "/api/blob", []byte("tiny"), ""); w.Code != http.StatusBadRequest {
		t.Fatalf("tiny: %d", w.Code)
	}
	if w := do("POST", "/api/blob", make([]byte, blobMaxBytes+1), ""); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("huge: %d", w.Code)
	}
	w := do("POST", "/api/blob", ok, "")
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	var out struct{ ID string }
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	if w := do("GET", "/api/blob/"+out.ID, nil, ""); w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), ok) {
		t.Fatalf("get: %d", w.Code)
	}
	for _, bad := range []string{"abcdefghijk.", "ABCDEFGHIJKL", "short"} {
		if w := do("GET", "/api/blob/"+bad, nil, ""); w.Code != http.StatusNotFound {
			t.Fatalf("bad id %q: %d", bad, w.Code)
		}
	}
	// A day later it is gone.
	old := time.Now().Add(-blobTTL - time.Minute)
	if err := os.Chtimes(filepath.Join(sv.blobs.(*blobStore).dir, out.ID+".bin"), old, old); err != nil {
		t.Fatal(err)
	}
	if w := do("GET", "/api/blob/"+out.ID, nil, ""); w.Code != http.StatusNotFound {
		t.Fatalf("expired: %d", w.Code)
	}
	if _, err := os.Stat(filepath.Join(sv.blobs.(*blobStore).dir, out.ID+".bin")); !os.IsNotExist(err) {
		t.Fatal("expired blob still on disk")
	}
	if w := do("GET", "/o/NOPE", nil, ""); w.Code != http.StatusNotFound {
		t.Fatalf("bad page id: %d", w.Code)
	}
}

func TestIsTerminalDevNull(t *testing.T) {
	f, err := os.Open(os.DevNull)
	if err != nil {
		t.Skip(err)
	}
	defer f.Close()
	if isTerminal(f) {
		t.Fatal("/dev/null counted as a terminal")
	}
}

func TestQRText(t *testing.T) {
	q, err := qrText("https://wrapped.kurnaz.dev/o/abcdefghijkl#k=0123456789012345678901234567890123456789012", ui{color: true})
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimRight(q, "\n"), "\n")
	if len(lines) < 15 || !strings.Contains(q, "█") {
		t.Fatalf("qr: %d lines", len(lines))
	}
	if _, err := qrText("x", ui{color: false}); err == nil {
		t.Fatal("drew a QR code without colours")
	}
}

// The browser gets the link from a page only this user can read, never from the opener's command line.
func TestRedirectPage(t *testing.T) {
	link := "https://x.test/#cc=jabc</script><b>"
	p, err := redirectPage(link)
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(p)
	info, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Fatalf("mode %v", info.Mode().Perm())
	}
	b, _ := os.ReadFile(p)
	if strings.Contains(string(b), "</script><b>") || !strings.Contains(string(b), `location.replace("https://x.test/#cc=jabc\u003c/script\u003e\u003cb\u003e")`) {
		t.Fatalf("page: %s", b)
	}
}
