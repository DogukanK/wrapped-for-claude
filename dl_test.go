package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestInstallScripts(t *testing.T) {
	sv, h := newTestServer(t)
	sv.baseURL = "https://wrapped.example.com"
	for _, name := range []string{"install.sh", "install.ps1"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/"+name, nil))
		body := rec.Body.String()
		if rec.Code != http.StatusOK || strings.Contains(body, "__WRAPPED_ORIGIN__") || !strings.Contains(body, `"https://wrapped.example.com"`) {
			t.Errorf("%s: origin not filled in (status %d)", name, rec.Code)
		}
		for _, r := range body {
			if r > 127 {
				t.Fatalf("%s must stay ASCII (it is piped into a shell): found %q", name, r)
			}
		}
		if !strings.Contains(body, "SHA256SUMS") || !strings.Contains(body, " local --public ") {
			t.Errorf("%s: must check the download and run local mode", name)
		}
	}
}

func TestDownloads(t *testing.T) {
	sv, h := newTestServer(t)
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		return rec
	}
	if rec := get("/dl/wrapped-linux-amd64"); rec.Code != http.StatusNotFound {
		t.Fatalf("downloads must be off without -dl, got %d", rec.Code)
	}
	dir := t.TempDir()
	sv.dl = os.DirFS(dir)
	if err := os.WriteFile(filepath.Join(dir, "wrapped-linux-amd64"), []byte("bin"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "secret.txt"), []byte("no"), 0o644); err != nil {
		t.Fatal(err)
	}
	if rec := get("/dl/wrapped-linux-amd64"); rec.Code != http.StatusOK || rec.Body.String() != "bin" || rec.Header().Get("Content-Type") != "application/octet-stream" {
		t.Errorf("listed file: %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Content-Type"))
	}
	for _, p := range []string{"/dl/secret.txt", "/dl/SHA256SUMS", "/dl/..%2fsecret.txt", "/dl/"} {
		if rec := get(p); rec.Code == http.StatusOK {
			t.Errorf("%s must not be served", p)
		}
	}

	sum := "ABC123"
	if err := os.WriteFile(filepath.Join(dir, "SHA256SUMS"), []byte(sum+"  wrapped-linux-amd64\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if rec := get("/dl/wrapped-linux-amd64"); rec.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("unversioned download must be revalidated, got %q", rec.Header().Get("Cache-Control"))
	}
	if rec := get("/dl/SHA256SUMS"); !strings.Contains(rec.Header().Get("Cache-Control"), "s-maxage=300") {
		t.Errorf("checksum list must be CDN-cacheable, got %q", rec.Header().Get("Cache-Control"))
	}
	if rec := get("/dl/abc123/wrapped-linux-amd64"); rec.Code != http.StatusOK || rec.Body.String() != "bin" || !strings.Contains(rec.Header().Get("Cache-Control"), "s-maxage=31536000, immutable") {
		t.Errorf("versioned download: %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Cache-Control"))
	}
	for _, p := range []string{"/dl/abc124/wrapped-linux-amd64", "/dl/abc123/SHA256SUMS", "/dl/abc123/secret.txt", "/dl/abc123/wrapped-darwin-arm64",
		"/dl/abc123/wrapped-linux-amd64?x=1", "/dl/SHA256SUMS?x=1"} {
		if rec := get(p); rec.Code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", p, rec.Code)
		}
	}
}
