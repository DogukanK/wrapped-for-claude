// Short links for opening a story on another device ("wrapped local --phone"). The program encrypts the summary
// with a key that stays in the link after "#" and uploads only the encrypted bytes; this server cannot read them
// and drops them after blobTTL.
package main

import (
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

const (
	blobTTL      = 24 * time.Hour
	blobMaxBytes = 96 << 10 // a phone link is at most a link's worth (maxLink); 20000 of them stay under 2 GB
	blobMaxCount = 20000
)

var blobIDRe = regexp.MustCompile(`^[a-z0-9]{12}$`)

type blobStore struct {
	dir       string
	mu        sync.Mutex
	lastSweep time.Time
}

func (b *blobStore) path(id string) string { return filepath.Join(b.dir, id+".bin") }

// sweep removes expired blobs at most once an hour and reports how many are left.
func (b *blobStore) sweep(now time.Time) int {
	b.mu.Lock()
	defer b.mu.Unlock()
	entries, err := os.ReadDir(b.dir)
	if err != nil {
		return 0
	}
	if now.Sub(b.lastSweep) < time.Hour {
		return len(entries)
	}
	b.lastSweep = now
	left := 0
	for _, e := range entries {
		info, err := e.Info()
		if err == nil && now.Sub(info.ModTime()) > blobTTL {
			_ = os.Remove(filepath.Join(b.dir, e.Name()))
			continue
		}
		left++
	}
	return left
}

func (b *blobStore) put(data []byte) (string, error) {
	if err := os.MkdirAll(b.dir, 0o700); err != nil {
		return "", err
	}
	if b.sweep(time.Now()) >= blobMaxCount {
		return "", errors.New("full")
	}
	id := randString(12)
	tmp := b.path(id) + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return "", err
	}
	return id, os.Rename(tmp, b.path(id))
}

func (b *blobStore) get(id string) ([]byte, error) {
	if !blobIDRe.MatchString(id) {
		return nil, os.ErrNotExist
	}
	p := b.path(id)
	info, err := os.Stat(p)
	if err != nil {
		return nil, err
	}
	if time.Since(info.ModTime()) > blobTTL {
		_ = os.Remove(p)
		return nil, os.ErrNotExist
	}
	return os.ReadFile(p)
}

func (sv *server) handleBlobCreate(w http.ResponseWriter, r *http.Request) {
	if !sv.blobLim.allow(sv.clientIP(r)) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}
	// The program sends no Origin; a browser on another site always does.
	if o := r.Header.Get("Origin"); o != "" && o != sv.origin(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "bad_origin"})
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, blobMaxBytes))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": errTooBig.Error()})
		return
	}
	if len(data) < 12+16+1 { // nonce, tag and at least one byte
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "too_small"})
		return
	}
	id, err := sv.blobs.put(data)
	if err != nil {
		log.Printf("blob: %v", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "store"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "url": sv.origin(r) + "/o/" + id})
}

func (sv *server) handleBlobGet(w http.ResponseWriter, r *http.Request) {
	data, err := sv.blobs.get(r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

// handleBlobPage serves the app for /o/{id}; the page fetches the bytes and decrypts them with the key in "#".
func (sv *server) handleBlobPage(w http.ResponseWriter, r *http.Request) {
	if !blobIDRe.MatchString(r.PathValue("id")) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	origin := sv.origin(r)
	sv.writePage(w, pagePreview{
		Title: "A Wrapped for Claude story",
		Desc:  "Open it to watch. It is deleted after a day.",
		URL:   origin + "/",
		Image: origin + "/social-preview.png",
		quiet: true,
	})
}
