package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// The local server holds private data, so its three guards are pinned here: token, Host and Origin.
func TestLocalGuards(t *testing.T) {
	st := &localState{code: []byte(`{"kind":"claude-code-wrapped"}`), changed: make(chan struct{})}
	h, err := localHandler(st, "tok", "launch", "127.0.0.1:5000", "http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name, host, token, origin string
		want                      int
	}{
		{"ok", "127.0.0.1:5000", "tok", "", http.StatusOK},
		{"localhost alias", "localhost:5000", "tok", "", http.StatusOK},
		{"no token", "127.0.0.1:5000", "", "", http.StatusForbidden},
		{"wrong token", "127.0.0.1:5000", "nope", "", http.StatusForbidden},
		{"rebinding host", "evil.example:5000", "tok", "", http.StatusForbidden},
		{"other origin", "127.0.0.1:5000", "tok", "https://evil.example", http.StatusForbidden},
	}
	for _, c := range cases {
		r := httptest.NewRequest("GET", "/api/local/code", nil)
		r.Host = c.host
		if c.token != "" {
			r.Header.Set("X-Token", c.token)
		}
		if c.origin != "" {
			r.Header.Set("Origin", c.origin)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.name, w.Code, c.want)
		}
	}
}

// The launch code from the browser's argv works once, then only redirects.
func TestLocalLaunchOnce(t *testing.T) {
	st := &localState{changed: make(chan struct{})}
	h, err := localHandler(st, "tok", "launch", "127.0.0.1:5000", "http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	visit := func(code string) string {
		r := httptest.NewRequest("GET", "/?launch="+code, nil)
		r.Host = "127.0.0.1:5000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != http.StatusSeeOther {
			t.Fatalf("launch %q: got %d", code, w.Code)
		}
		return w.Header().Get("Location")
	}
	if to := visit("wrong"); to != "/" {
		t.Fatalf("wrong code: %s", to)
	}
	if to := visit("launch"); to != "/#local=tok" {
		t.Fatalf("first launch: %s", to)
	}
	if to := visit("launch"); to != "/" {
		t.Fatal("launch code worked twice")
	}
}

// Reopening the story issues a new launch code; the old one stays spent and the new one works once.
func TestLocalLaunchRearm(t *testing.T) {
	st := &localState{changed: make(chan struct{})}
	h, err := localHandler(st, "tok", "first", "127.0.0.1:5000", "http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	visit := func(code string) string {
		r := httptest.NewRequest("GET", "/?launch="+code, nil)
		r.Host = "127.0.0.1:5000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Header().Get("Location")
	}
	if to := visit("first"); to != "/#local=tok" {
		t.Fatalf("first launch: %s", to)
	}
	if st.waitingForTab() {
		t.Fatal("waiting before any tab was seen")
	}
	next, err := st.rearm()
	if err != nil || next == "" || next == "first" {
		t.Fatalf("rearm: %q %v", next, err)
	}
	if to := visit("first"); to != "/" {
		t.Fatal("old code worked after rearm")
	}
	if to := visit(next); to != "/#local=tok" {
		t.Fatalf("new code: %s", to)
	}
	if to := visit(next); to != "/" {
		t.Fatal("new code worked twice")
	}
	st.mu.Lock()
	st.seen = true
	st.mu.Unlock()
	if !st.waitingForTab() {
		t.Fatal("not waiting with no clients after a tab was seen")
	}
}

// The terminal's link keeps working after the browser spent its one-time code, and in any number of tabs.
func TestLocalTerminalLinkReusable(t *testing.T) {
	st := &localState{changed: make(chan struct{}), link: "term"}
	h, err := localHandler(st, "tok", "launch", "127.0.0.1:5000", "http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	visit := func(code string) string {
		r := httptest.NewRequest("GET", "/?launch="+code, nil)
		r.Host = "127.0.0.1:5000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Header().Get("Location")
	}
	if to := visit("launch"); to != "/#local=tok" {
		t.Fatalf("browser code: %s", to)
	}
	for i := 0; i < 3; i++ {
		if to := visit("term"); to != "/#local=tok" {
			t.Fatalf("terminal link, visit %d: %s", i+1, to)
		}
	}
	if to := visit("terx"); to != "/" {
		t.Fatalf("wrong code: %s", to)
	}
}

// The local page is marked as such, so a tab without the token can explain itself instead of showing the public home page.
func TestLocalIndexMarked(t *testing.T) {
	st := &localState{changed: make(chan struct{})}
	h, err := localHandler(st, "tok", "launch", "127.0.0.1:5000", "https://example.test")
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.Host = "127.0.0.1:5000"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if !strings.Contains(w.Body.String(), `<meta name="w4c-local" content="https://example.test">`) {
		t.Fatal("local index lacks its marker")
	}
}

func TestPrintCoverageRetentionTip(t *testing.T) {
	swept := []covRow{
		{ID: "stats", Status: "ok", N: 214, From: "2026-01-08", To: "2026-12-10"},
		{ID: "history", Status: "ok", N: 1120, From: "2026-01-08", To: "2026-12-10"},
		{ID: "transcripts", Status: "ok", N: 96, From: "2026-11-10", To: "2026-12-10"},
	}
	var b strings.Builder
	printCoverage(&b, swept)
	if out := b.String(); !strings.Contains(out, "after 30 days by default") || !strings.Contains(out, `"cleanupPeriodDays": 365`) {
		t.Fatalf("swept transcripts should explain the gap and give the tip, got:\n%s", out)
	}

	fresh := []covRow{
		{ID: "history", Status: "ok", N: 40, From: "2026-11-08", To: "2026-12-10"},
		{ID: "transcripts", Status: "ok", N: 12, From: "2026-11-10", To: "2026-12-10"},
	}
	b.Reset()
	printCoverage(&b, fresh)
	if strings.Contains(b.String(), "cleanupPeriodDays") {
		t.Fatalf("no tip when transcripts cover the same span, got:\n%s", b.String())
	}
}
