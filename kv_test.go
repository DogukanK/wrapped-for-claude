package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeUpstash answers the few commands kv.go sends, the way the Upstash REST API does.
func fakeUpstash(t *testing.T) *redisREST {
	var mu sync.Mutex
	str, hashes := map[string]string{}, map[string]map[string]string{}
	run := func(c []string) any {
		switch strings.ToUpper(c[0]) {
		case "SET":
			if len(c) > 3 && c[len(c)-1] == "NX" {
				if _, ok := str[c[1]]; ok {
					return nil
				}
			}
			str[c[1]] = c[2]
			return "OK"
		case "GET":
			if v, ok := str[c[1]]; ok {
				return v
			}
			return nil
		case "DEL":
			delete(str, c[1])
			return 1
		case "HSET":
			if hashes[c[1]] == nil {
				hashes[c[1]] = map[string]string{}
			}
			hashes[c[1]][c[2]] = c[3]
			return 1
		case "HDEL":
			delete(hashes[c[1]], c[2])
			return 1
		case "HVALS":
			vals := []string{}
			for _, v := range hashes[c[1]] {
				vals = append(vals, v)
			}
			return vals
		case "HLEN":
			return len(hashes[c[1]])
		case "INCR":
			n, _ := strconv.Atoi(str[c[1]])
			str[c[1]] = strconv.Itoa(n + 1)
			return n + 1
		case "EXPIRE":
			return 1
		}
		t.Errorf("unexpected command %v", c)
		return nil
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if r.URL.Path == "/multi-exec" {
			var cmds [][]string
			_ = json.NewDecoder(r.Body).Decode(&cmds)
			out := []map[string]any{}
			for _, c := range cmds {
				out = append(out, map[string]any{"result": run(c)})
			}
			_ = json.NewEncoder(w).Encode(out)
			return
		}
		var c []string
		_ = json.NewDecoder(r.Body).Decode(&c)
		_ = json.NewEncoder(w).Encode(map[string]any{"result": run(c)})
	}))
	t.Cleanup(srv.Close)
	t.Setenv("KV_REST_API_URL", srv.URL)
	t.Setenv("KV_REST_API_TOKEN", "tok")
	return redisFromEnv()
}

func TestRedisStore(t *testing.T) {
	st := &redisStore{fakeUpstash(t)}
	if _, err := st.get("aaaaaaaaaa"); err == nil {
		t.Fatal("missing card found")
	}
	for i, act := range []int{10, 20, 30, 40} {
		s := Share{Year: 2026, Chats: act, Persona: "night_shift_architect"}
		if i == 3 {
			s.Persona = "pair_programmer"
		}
		if err := st.put("aaaaaaaaa"+string(rune('a'+i)), &s); err != nil {
			t.Fatal(err)
		}
	}
	if pct, total := st.percentile(35); pct != 75 || total != 4 {
		t.Fatalf("percentile = %d of %d", pct, total)
	}
	if got := st.classShare("night_shift_architect"); got != 75 {
		t.Fatalf("classShare = %d", got)
	}
	got, err := st.get("aaaaaaaaab")
	if err != nil || got.Chats != 20 {
		t.Fatalf("get = %+v, %v", got, err)
	}
	if err := st.del("aaaaaaaaab"); err != nil {
		t.Fatal(err)
	}
	if st.count() != 3 {
		t.Fatalf("count = %d after delete", st.count())
	}
	if _, err := st.get("aaaaaaaaab"); err == nil {
		t.Fatal("deleted card still found")
	}
}

func TestRedisBlobs(t *testing.T) {
	b := &redisBlobs{fakeUpstash(t)}
	data := []byte{0, 1, 2, 250, 251, 252}
	id, err := b.put(data)
	if err != nil {
		t.Fatal(err)
	}
	got, err := b.get(id)
	if err != nil || string(got) != string(data) {
		t.Fatalf("get = %v, %v", got, err)
	}
	if _, err := b.get("zzzzzzzzzzzz"); err == nil {
		t.Fatal("missing blob found")
	}
}

func TestServerUsesRedisFromEnv(t *testing.T) {
	fakeUpstash(t)
	sv, err := newServer(t.TempDir(), "", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := sv.st.(*redisStore); !ok {
		t.Fatalf("store = %T", sv.st)
	}
}

func TestAnalyticsOnlyOnPublicPages(t *testing.T) {
	sv, _ := newTestServer(t)
	if err := sv.setAnalytics(true, "G-0RDFP77B4G", "phc_abc123", ""); err != nil {
		t.Fatal(err)
	}
	h := sv.routes()
	get := func(path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec
	}
	home := get("/")
	if !strings.Contains(home.Body.String(), `src="/analytics.js"`) || !strings.Contains(home.Body.String(), `data-ph-host="https://eu.i.posthog.com"`) {
		t.Fatal("home page has no analytics tag")
	}
	if csp := home.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "https://www.googletagmanager.com") || !strings.Contains(csp, "https://eu-assets.i.posthog.com") ||
		!strings.Contains(csp, "script-src 'self' https://static.cloudflareinsights.com") || !strings.Contains(csp, "connect-src 'self' https://cloudflareinsights.com") {
		t.Fatalf("csp = %q", csp)
	}
	if strings.Contains(get("/o/abcdefghijkl").Body.String(), "analytics.js") {
		t.Fatal("phone-link page loads analytics")
	}
	if err := sv.setAnalytics(false, `G-1"><script>`, "", ""); err == nil {
		t.Fatal("bad GA id accepted")
	}
}

func TestClientIPNeedsProxySecretForCloudflareHeader(t *testing.T) {
	sv, _ := newTestServer(t)
	sv.ipHeaders = []string{"CF-Connecting-IP", "X-Real-IP"}
	sv.proxySecret = "s3cret"
	req := func(secret string) *http.Request {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("CF-Connecting-IP", "203.0.113.7")
		r.Header.Set("X-Real-IP", "198.51.100.1")
		if secret != "" {
			r.Header.Set(proxySecretHeader, secret)
		}
		return r
	}
	if got := sv.clientIP(req("s3cret")); got != "203.0.113.7" {
		t.Fatalf("with secret: got %q, want the Cloudflare client address", got)
	}
	for _, s := range []string{"", "wrong"} {
		if got := sv.clientIP(req(s)); got != "198.51.100.1" {
			t.Fatalf("secret %q: got %q, want the platform address", s, got)
		}
	}
	sv.proxySecret = ""
	if got := sv.clientIP(req("")); got != "203.0.113.7" {
		t.Fatalf("no secret configured: got %q, want the first header", got)
	}
}

func TestRedisLimiterIsShared(t *testing.T) {
	r := fakeUpstash(t)
	a, b := newLimiter(2, time.Hour), newLimiter(2, time.Hour) // two instances of the server
	a.name, a.redis = "post", r
	b.name, b.redis = "post", r
	if !a.allow("1.2.3.4") || !b.allow("1.2.3.4") {
		t.Fatal("first two requests must pass")
	}
	if a.allow("1.2.3.4") || b.allow("1.2.3.4") {
		t.Fatal("the third request must be refused on every instance")
	}
	if !a.allow("5.6.7.8") {
		t.Fatal("another address has its own count")
	}

	down := newLimiter(1, time.Hour)
	down.name, down.redis = "post", &redisREST{url: "http://127.0.0.1:1", token: "tok", client: &http.Client{Timeout: time.Second}}
	if !down.allow("1.2.3.4") || down.allow("1.2.3.4") {
		t.Fatal("without Redis the instance must still count by itself")
	}
}
