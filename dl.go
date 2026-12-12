package main

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// dlFiles are the prebuilt programs the install scripts fetch. Nothing else in the download folder is served.
var dlFiles = map[string]bool{
	"wrapped-darwin-arm64":      true,
	"wrapped-darwin-amd64":      true,
	"wrapped-linux-amd64":       true,
	"wrapped-linux-arm64":       true,
	"wrapped-windows-amd64.exe": true,
	"SHA256SUMS":                true,
}

// dlSum returns name's checksum from the SHA256SUMS in the -dl folder, or "" when it has none.
func (sv *server) dlSum(name string) string {
	sums, err := os.ReadFile(filepath.Join(sv.dlDir, "SHA256SUMS"))
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(sums), "\n") {
		if f := strings.Fields(line); len(f) == 2 && f[1] == name {
			return strings.ToLower(f[0])
		}
	}
	return ""
}

// handleDL serves one prebuilt program, or the checksum list, from the folder given with -dl.
// /dl/{sha256}/{file} names the exact build, so caches may keep it for good; /dl/{file} always means the
// current build and must be checked again on every request, or a cache could pair it with newer SHA256SUMS.
func (sv *server) handleDL(w http.ResponseWriter, r *http.Request) {
	name, sum := r.PathValue("file"), r.PathValue("sum")
	if sv.dlDir == "" || !dlFiles[name] || (sum != "" && (name == "SHA256SUMS" || sum != sv.dlSum(name))) {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(filepath.Join(sv.dlDir, name))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	if name == "SHA256SUMS" {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	}
	if sum != "" {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeContent(w, r, name, st.ModTime(), f)
}

// handleInstall serves install.sh (macOS, Linux) or install.ps1 (Windows) with this deployment's origin filled in.
// The script downloads the program for the visitor's system, checks it against SHA256SUMS and runs "wrapped local".
func (sv *server) handleInstall(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/")
	script, ok := sv.installScripts[name]
	if !ok {
		http.NotFound(w, r)
		return
	}
	o := sv.origin(r)
	if !originRe.MatchString(o) {
		o = ""
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = io.WriteString(w, strings.Replace(script, "__WRAPPED_ORIGIN__", o, 1))
}
