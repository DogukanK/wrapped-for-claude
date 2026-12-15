package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSkillInstallAndRoute(t *testing.T) {
	dir := t.TempDir()
	dest, err := installSkill(dir, "https://wrapped.kurnaz.dev/")
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	if strings.Contains(s, "__WRAPPED_ORIGIN__") || !strings.Contains(s, "https://wrapped.kurnaz.dev/install.sh") || !strings.Contains(s, "name: wrapped") {
		t.Fatalf("unexpected skill content: %s", s)
	}

	// GET /skill.md fills in the server's own origin.
	sv, _ := newTestServer(t)
	sv.baseURL = "https://wrapped.example.com"
	rec := httptest.NewRecorder()
	sv.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/skill.md", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "https://wrapped.example.com/install.sh") || strings.Contains(rec.Body.String(), "__WRAPPED_ORIGIN__") {
		t.Fatalf("/skill.md: %d %s", rec.Code, rec.Body.String())
	}

	// Uninstall removes SKILL.md cleanly and is idempotent.
	if _, removed, err := uninstallSkill(dir); err != nil || !removed {
		t.Fatalf("uninstall: removed=%v err=%v", removed, err)
	}
	if _, removed, err := uninstallSkill(dir); err != nil || removed {
		t.Fatalf("second uninstall: removed=%v err=%v", removed, err)
	}
}

func TestKeepFullYear(t *testing.T) {
	dir := t.TempDir()
	// 1. Creates settings.json when absent.
	dest, prev, changed, err := keepFullYear(dir)
	if err != nil || !changed || prev != 0 {
		t.Fatalf("create: dest=%s prev=%d changed=%v err=%v", dest, prev, changed, err)
	}
	// 2. No-op when already >= 365.
	if _, prev, changed, err := keepFullYear(dir); err != nil || changed || prev != 365 {
		t.Fatalf("idempotent: prev=%d changed=%v err=%v", prev, changed, err)
	}
	// 3. Preserves unrelated nested fields and writes .bak when upgrading from 30.
	orig := `{"cleanupPeriodDays":14,"permissions":{"allow":["Bash(git status)"]},"theme":"dark"}`
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(orig), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, prev, changed, err := keepFullYear(dir); err != nil || !changed || prev != 14 {
		t.Fatalf("upgrade: prev=%d changed=%v err=%v", prev, changed, err)
	}
	raw, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]any
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got["cleanupPeriodDays"] != float64(365) || got["theme"] != "dark" || got["permissions"] == nil {
		t.Fatalf("lost fields: %s", raw)
	}
	if bak, err := os.ReadFile(dest + ".bak"); err != nil || string(bak) != orig {
		t.Fatalf("backup mismatch: %v %q", err, bak)
	}
}

func TestIsServerArgs(t *testing.T) {
	for _, s := range [][]string{{"-addr", ":8080"}, {"--base-url=https://x.test"}, {"-data", "./d"}, {"-dl", "./dl"}} {
		if !isServerArgs(s) {
			t.Errorf("expected server args: %v", s)
		}
	}
	for _, l := range [][]string{nil, {"--dry-run"}, {"--phone"}, {"--install-skill"}, {"--keep-year"}, {"-claude-dir", "/tmp"}} {
		if isServerArgs(l) {
			t.Errorf("expected local args: %v", l)
		}
	}
}
