package main

import (
	"archive/zip"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestFindExportSkipsNumberedParts(t *testing.T) {
	dir := t.TempDir()
	writeExport := func(name string, entries ...string) string {
		t.Helper()
		path := filepath.Join(dir, name)
		f, err := os.Create(path)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		z := zip.NewWriter(f)
		for _, entry := range entries {
			w, err := z.Create(entry)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := w.Write([]byte(`[{"created_at":"2026-01-15T10:00:00Z"}]`)); err != nil {
				t.Fatal(err)
			}
		}
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		return path
	}
	writeExport("conversations-000.zip", "conversations.json")
	writeExport("renamed.zip", "conversations.json", "conversations-001.json")
	if path, row := findExport(dir); path != "" || row.Status != "missing" {
		t.Fatalf("picked a multipart export automatically: %q, %+v", path, row)
	}
	want := writeExport("export.zip", "conversations.json")
	if path, row := findExport(dir); path != want || row.Status != "ok" || row.N != 1 {
		t.Fatalf("single-file export: %q, %+v", path, row)
	}
}

var update = flag.Bool("update", false, "rewrite golden files")

// The golden file pins the aggregate schema the browser reads (web/app.js normalizeCode).
func TestScanGolden(t *testing.T) {
	time.Local = time.UTC
	got, err := json.MarshalIndent(scanClaude("testdata/claude", "testdata/app"), "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if *update {
		if err := os.WriteFile("testdata/scan.golden.json", got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile("testdata/scan.golden.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("scan output changed; run go test -mod=vendor -run Golden -update if intended\n%s", got)
	}
	for _, secret := range []string{"secret", "Secret", "/tmp/demo", "fix the test", "./...", "/sessions", "personality", "lastCost", "12.5"} {
		if strings.Contains(string(got), secret) {
			t.Errorf("aggregate leaks %q", secret)
		}
	}
}

func TestCommandNames(t *testing.T) {
	cases := map[string][]string{
		"cd /x && git status":                     {"git status"},
		"GOOS=linux go build -o x . | tee log":    {"go build", "tee"},
		"git -C /repo push origin main":           {"git"}, // "/repo" is not a subcommand
		`grep -r "a|b" . ; ./deploy.sh --token=x`: {"grep", "other"},
		"sudo rtk docker compose up":              {"docker compose"},
		"python3 - <<'X'\nimport os | sys\nX":     {"python3"},
	}
	for in, want := range cases {
		if got := commandNames(in); !reflect.DeepEqual(got, want) {
			t.Errorf("commandNames(%q) = %v, want %v", in, got, want)
		}
	}
}
