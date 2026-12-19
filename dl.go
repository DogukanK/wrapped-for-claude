package main

import (
	"io"
	"io/fs"
	"net/http"
	"strings"
)

// embeddedDL holds the programs when a build embeds them (dl_embed.go, -tags embeddl); nil otherwise.
var embeddedDL fs.FS

// dlFiles are the prebuilt programs the install scripts fetch. Nothing else in the download folder is served.
var dlFiles = map[string]bool{
	"wrapped-darwin-arm64":      true,
	"wrapped-darwin-amd64":      true,
	"wrapped-linux-amd64":       true,
	"wrapped-linux-arm64":       true,
	"wrapped-windows-amd64.exe": true,
	"SHA256SUMS":                true,
}

// dlSum returns name's checksum from the download folder's SHA256SUMS, or "" when it has none.
func (sv *server) dlSum(name string) string {
	sums, err := fs.ReadFile(sv.dl, "SHA256SUMS")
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
	// The install scripts never add a query. Each new one misses every cache and pulls the whole program from
	// the origin again, which a loop could use to burn through the host's transfer quota.
	if sv.dl == nil || r.URL.RawQuery != "" || !dlFiles[name] || (sum != "" && (name == "SHA256SUMS" || sum != sv.dlSum(name))) {
		http.NotFound(w, r)
		return
	}
	f, err := sv.dl.Open(name)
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
	// Vercel's CDN keeps only what s-maxage allows (max-age is for browsers) and drops it on each deploy.
	switch {
	case sum != "":
		w.Header().Set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable")
	case name == "SHA256SUMS":
		w.Header().Set("Cache-Control", "public, max-age=0, s-maxage=300")
		w.Header().Set("Vercel-CDN-Cache-Control", untilDeploy)
	default:
		w.Header().Set("Cache-Control", "no-cache")
	}
	rs, ok := f.(io.ReadSeeker)
	if !ok {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, name, st.ModTime(), rs)
}

// handleInstall serves install.sh, install.ps1 or skill.md with this deployment's origin filled in.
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
	w.Header().Set("Cache-Control", "public, max-age=0, s-maxage=300") // the CDN keys on host, so each origin keeps its own copy
	w.Header().Set("Vercel-CDN-Cache-Control", untilDeploy)
	_, _ = io.WriteString(w, strings.ReplaceAll(script, "__WRAPPED_ORIGIN__", o))
}
