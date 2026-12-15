// "wrapped local": scan this machine, then serve the app on 127.0.0.1 only.
package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

const exportPage = "https://claude.ai/settings/data-privacy-controls"

type localState struct {
	mu         sync.Mutex
	version    int
	code       []byte
	coverage   []covRow
	exportPath string
	clients    int
	seen       bool
	launch     string        // current one-time launch code, the one handed to the browser on its command line
	claimed    bool          // whether that code has been used
	link       string        // the code in the link printed in the terminal: works as often as needed while running
	changed    chan struct{} // closed and replaced on every change
}

// claimLaunch trades a launch code for the token: the browser's one-time code once, the terminal link's code
// every time. The terminal link never appears on a command line, so only this user can see it (as with Jupyter's
// token links); it lets someone open the story again in any tab, also after the browser opened it by itself.
func (st *localState) claimLaunch(code string) bool {
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.link != "" && subtle.ConstantTimeCompare([]byte(code), []byte(st.link)) == 1 {
		return true
	}
	ok := st.launch != "" && !st.claimed && subtle.ConstantTimeCompare([]byte(code), []byte(st.launch)) == 1
	st.claimed = st.claimed || ok
	return ok
}

func randHex() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// rearm issues a fresh launch code, so the browser can be opened again without reusing the old one.
func (st *localState) rearm() (string, error) {
	code, err := randHex()
	if err != nil {
		return "", err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	st.launch, st.claimed = code, false
	return st.launch, nil
}

// tabSeen reports whether a tab has connected since the last (re)open.
func (st *localState) tabSeen() bool {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.seen
}

// waitingForTab reports whether nobody has the page open after someone did.
func (st *localState) waitingForTab() bool {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.seen && st.clients == 0
}

func (st *localState) snapshot() (int, []covRow, bool, bool, chan struct{}) {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.version, st.coverage, st.code != nil, st.exportPath != "", st.changed
}

func (st *localState) setExport(path string, row covRow) {
	st.mu.Lock()
	defer st.mu.Unlock()
	st.exportPath = path
	for i := range st.coverage {
		if st.coverage[i].ID == "chats" {
			st.coverage[i] = row
		}
	}
	st.version++
	close(st.changed)
	st.changed = make(chan struct{})
}

func runLocal(args []string) error {
	home, _ := os.UserHomeDir()
	fl := flag.NewFlagSet("local", flag.ContinueOnError)
	defDir := filepath.Join(home, ".claude")
	if d := os.Getenv("CLAUDE_CONFIG_DIR"); d != "" {
		defDir = d
	}
	defApp := ""
	if d, err := os.UserConfigDir(); err == nil {
		defApp = filepath.Join(d, "Claude")
	}
	claudeDir := fl.String("claude-dir", defDir, "Claude Code data folder")
	appDir := fl.String("app-dir", defApp, "Claude desktop app data folder (its Claude Code sessions and Cowork)")
	downloads := fl.String("downloads", filepath.Join(home, "Downloads"), "folder to look in for the claude.ai export zip")
	public := fl.String("public", "https://wrapped.kurnaz.dev", "public site that receives published cards")
	noOpen := fl.Bool("no-open", false, "do not open the browser or wait for keys")
	offline := fl.Bool("offline", false, "serve the page from this computer instead of the public site: nothing is fetched from or sent to it")
	phone := fl.Bool("phone", false, "also print a short link and QR code to open the story on another device (uploads an encrypted copy for 24 hours)")
	life := fl.Duration("max-life", 2*time.Hour, "with the local page: stop after this long")
	port := fl.Int("port", 0, "with the local page: port on 127.0.0.1 (default: a random free port)")
	dryRun := fl.Bool("dry-run", false, "print the aggregate the page would get, then exit: no server, browser or network")
	agent := fl.Bool("agent", os.Getenv("CLAUDECODE") == "1" || os.Getenv("CLAUDE_CODE_REMOTE") == "true", "open the story without printing usage data or a personal link")
	instSkill := fl.Bool("install-skill", false, "install the /wrapped skill into Claude Code (~/.claude/skills/wrapped/SKILL.md) and exit")
	uninstSkill := fl.Bool("uninstall-skill", false, "remove the /wrapped skill from Claude Code and exit")
	keepYear := fl.Bool("keep-year", false, "set cleanupPeriodDays to 365 in ~/.claude/settings.json so Claude Code keeps a full year of transcripts")
	if err := fl.Parse(args); err != nil {
		return err
	}

	pub := strings.TrimRight(*public, "/")
	if *instSkill && *uninstSkill {
		return errors.New("choose either --install-skill or --uninstall-skill")
	}
	if *uninstSkill {
		dest, removed, err := uninstallSkill(*claudeDir)
		if err != nil {
			return err
		}
		if removed {
			fmt.Printf("Removed /wrapped skill (%s).\n", dest)
		} else {
			fmt.Printf("No /wrapped skill was installed at %s.\n", dest)
		}
		return nil
	}
	if *instSkill {
		dest, err := installSkill(*claudeDir, pub)
		if err != nil {
			return err
		}
		fmt.Printf("Installed /wrapped skill to %s\nType /wrapped inside any Claude Code session to open your story.\n", dest)
		if *keepYear {
			if p, _, changed, err := keepFullYear(*claudeDir); err != nil {
				return err
			} else if changed {
				fmt.Printf("Set \"cleanupPeriodDays\": 365 in %s.\n", p)
			}
		}
		return nil
	}
	if *keepYear {
		dest, prev, changed, err := keepFullYear(*claudeDir)
		if err != nil {
			return err
		}
		if changed {
			fmt.Printf("Set \"cleanupPeriodDays\": 365 in %s so Claude Code keeps a full year of transcripts.\n", dest)
		} else {
			fmt.Printf("%s already keeps %d days of transcripts.\n", dest, prev)
		}
		return nil
	}
	if *agent {
		if *noOpen || *offline || *phone || *dryRun {
			return errors.New("agent mode only opens the local browser; use an ordinary terminal for other modes")
		}
		return openAgentStory(*claudeDir, *appDir, pub)
	}
	agg := scanClaude(*claudeDir, *appDir)
	exportPath, chatRow := findExport(*downloads)
	agg.Coverage = append(agg.Coverage, chatRow)
	code, err := json.Marshal(agg)
	if err != nil {
		return err
	}
	printCoverage(os.Stdout, agg.Coverage)
	if *dryRun {
		out, err := json.MarshalIndent(agg, "", "  ")
		if err != nil {
			return err
		}
		fmt.Printf("%s\n", out)
		return nil
	}

	// On a machine without a screen (an SSH session, a server) there is no browser to open here: say how to reach
	// the page instead of trying.
	remote, why := noLocalBrowser()
	canOpen := !*noOpen && !remote
	interactive := !*noOpen && isTerminal(os.Stdin)
	stdin := bufio.NewReader(os.Stdin)

	// The default: open the public site with the summary in the address, no server here. The local page is for
	// --offline, for handing over a chat export that is already in Downloads, and for summaries too big for a link.
	raw, err := compactSummary(agg)
	if err != nil {
		return err
	}
	noData := len(agg.Sessions) == 0 && len(agg.Daily) == 0
	link := fragmentLink(pub, raw)
	if noData {
		link = pub + "/#chats" // the site opens on the claude.ai path
	}
	why2 := ""
	switch {
	case *offline:
	case exportPath != "":
		why2 = "Your chat export is in Downloads, so a private page on this computer hands it to your browser."
	case len(link) > maxLink:
		why2 = "Your history is too big for a link, so a private page on this computer shows it."
	default:
		tz, ok := makeTeaser(agg, time.Now())
		runLink(&linkRun{u: newUI(), public: pub, link: link, raw: raw, canOpen: canOpen, interactive: interactive,
			remote: remote, remoteWhy: why, noData: noData}, tz, ok, *phone, stdin)
		return nil
	}
	if why2 != "" {
		fmt.Println("\n" + why2)
	}
	st := &localState{code: code, coverage: agg.Coverage, exportPath: exportPath, changed: make(chan struct{})}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		return err
	}
	token := make([]byte, 16)
	if _, err := rand.Read(token); err != nil {
		return err
	}
	tok := hex.EncodeToString(token)
	// The browser opens with a one-time launch code, not the token: argv of "open" is visible to other local users.
	launch, err := st.rearm()
	if err != nil {
		return err
	}
	// The terminal shows a different, reusable code, so its link still works after the browser used its own.
	if st.link, err = randHex(); err != nil {
		return err
	}
	host := ln.Addr().String()
	h, err := localHandler(st, tok, launch, host, pub)
	if err != nil {
		return err
	}
	ctx, stop := context.WithTimeout(context.Background(), *life)
	defer stop()
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 5 * time.Second}
	url := "http://" + host + "/?launch=" + st.link
	// fallback prints the terminal link prominently: when the browser could not be started, or no tab connected.
	var fbMu sync.Mutex
	told := false
	fallback := func(reason string) {
		fbMu.Lock()
		defer fbMu.Unlock()
		if told || st.tabSeen() {
			return
		}
		told = true
		fmt.Printf("\n%s Open this link in your browser:\n\n    %s\n\n", reason, url)
	}
	open := func(msg string) {
		code, err := st.rearm()
		if err != nil {
			return
		}
		// Wait for the new tab before the tab-close timer can stop the program.
		st.mu.Lock()
		st.seen = false
		st.mu.Unlock()
		fbMu.Lock()
		told = false
		fbMu.Unlock()
		if msg != "" {
			fmt.Println(msg)
		}
		openBrowser("http://"+host+"/?launch="+code, func(error) { fallback("Couldn't open your browser.") })
		// A browser that is not running yet can take a while; after that, assume it did not open.
		time.AfterFunc(12*time.Second, func() { fallback("No browser tab has connected yet.") })
	}
	reopen := func() {
		if canOpen {
			open("Opening your Wrapped again with your chats.")
		} else {
			fmt.Println("Your chats are in. Reload the page, or open", url)
		}
	}
	go watchDownloads(ctx, st, *downloads, reopen)
	go exitWhenTabCloses(ctx, st, stop, *downloads)
	go func() { <-ctx.Done(); _ = srv.Close() }()

	fmt.Println("\nYour Wrapped is running. Open it here, in any browser on this computer, as often as you like:")
	fmt.Printf("\n    %s\n\n", url)
	if remote {
		fmt.Println(why)
		if _, port, err := net.SplitHostPort(host); err == nil {
			fmt.Printf("To see it from your own computer, run there:  ssh -N -L %s:127.0.0.1:%s <this machine>\nthen open the link above on your computer.\n", port, port)
		}
	}
	if exportPath == "" {
		fmt.Println("Your claude.ai chats add a chapter: request the export at", exportPage)
		fmt.Println("Open the export email and add the conversation ZIP or manifest JSON on the Wrapped page.")
	}
	if canOpen && interactive {
		fmt.Println("Press Enter to open it in your browser again.")
	}
	fmt.Println("It stops when you close the tab, or after", *life, "- press Ctrl+C to stop now.")
	if canOpen {
		open("")
		if interactive {
			go func() {
				for {
					if _, err := stdin.ReadString('\n'); err != nil {
						return
					}
					open("Opening your Wrapped.")
				}
			}()
		}
	}
	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	if _, _, _, has, _ := st.snapshot(); !has {
		fmt.Println("Stopped. When your chat export arrives, add the conversation ZIP or manifest JSON on the Wrapped page.")
	}
	return nil
}

// In a coding chat, stdout can become part of the conversation transcript.
func openAgentStory(claudeDir, appDir, public string) error {
	if remote, _ := noLocalBrowser(); remote || os.Getenv("CLAUDE_CODE_REMOTE") == "true" || os.Getenv("WSL_DISTRO_NAME") != "" {
		return errors.New("open wrapped.kurnaz.dev on the computer that has your local Claude Code history")
	}
	if !originRe.MatchString(public) {
		return errors.New("invalid Wrapped origin")
	}
	agg := scanClaude(claudeDir, appDir)
	if len(agg.Sessions) == 0 && len(agg.Daily) == 0 {
		return errors.New("no local Claude Code history found; open wrapped.kurnaz.dev to use a Claude chat export")
	}
	raw, err := compactSummary(agg)
	if err != nil {
		return errors.New("could not prepare the story; run the command in your own terminal")
	}
	link := fragmentLink(public, raw)
	if len(link) > maxLink {
		return errors.New("this history needs the local viewer; run the command in your own terminal")
	}
	failed := make(chan struct{}, 1)
	wait := openLink(link, func(error) {
		select {
		case failed <- struct{}{}:
		default:
		}
	})
	wait()
	select {
	case <-failed:
		return errors.New("could not open the browser; run the command in your own terminal")
	default:
		fmt.Println("Check your browser for Wrapped for Claude.")
		return nil
	}
}

func printCoverage(w io.Writer, rows []covRow) {
	names := map[string]string{"stats": "Claude Code daily totals", "history": "Claude Code prompts", "transcripts": "Claude Code transcripts",
		"config": "Claude Code counters", "desktop": "Claude app: Code sessions", "cowork": "Claude app: Cowork tasks", "chats": "claude.ai chats"}
	units := map[string]string{"stats": "days", "history": "prompts", "transcripts": "files", "config": "launches", "desktop": "sessions", "cowork": "tasks", "chats": "chats"}
	fmt.Fprintln(w, "Found on this machine:")
	for _, r := range rows {
		// Rows the program cannot use yet, and optional sources this machine simply does not have, are noise here.
		if r.Status == "skipped" || (r.Status == "missing" && r.ID != "history" && r.ID != "transcripts" && r.ID != "chats") {
			continue
		}
		var s string
		switch r.Status {
		case "ok":
			u := units[r.ID]
			if r.N == 1 {
				u = strings.TrimSuffix(u, "s")
			}
			s = fmt.Sprintf("%d %s", r.N, u)
			if r.From != "" && r.To != "" {
				s += fmt.Sprintf(", %s to %s", r.From, r.To)
			} else if r.From != "" {
				s += ", first used " + r.From
			}
			if r.ID == "transcripts" {
				s += " (Claude Code deletes them after 30 days by default)"
			}
		case "missing":
			s = "not found"
			if r.ID == "chats" {
				s = "no export zip in Downloads yet"
			}
		case "error":
			s = "couldn't read"
		case "skipped":
			s = "not covered yet"
			if r.N > 0 {
				s = fmt.Sprintf("%d %s found, not read yet", r.N, units[r.ID])
			}
		}
		fmt.Fprintf(w, "  %-26s %s\n", names[r.ID], s)
	}
	if transcriptsSwept(rows) {
		fmt.Fprintln(w, "  Older months come from your prompts and daily totals, so the detailed numbers only cover the transcript dates.")
		fmt.Fprintln(w, `  To keep a full year next time, run with --keep-year (sets "cleanupPeriodDays": 365 in ~/.claude/settings.json).`)
	}
}

// transcriptsSwept reports whether prompts or daily totals go back further than the transcripts, which means
// Claude Code's cleanupPeriodDays sweep has most likely removed older transcripts.
func transcriptsSwept(rows []covRow) bool {
	var tr, oldest string
	for _, r := range rows {
		if r.Status != "ok" || r.From == "" {
			continue
		}
		switch r.ID {
		case "transcripts":
			tr = r.From
		case "stats", "history":
			if oldest == "" || r.From < oldest {
				oldest = r.From
			}
		}
	}
	if tr == "" || oldest == "" {
		return false
	}
	a, err1 := time.Parse("2006-01-02", oldest)
	b, err2 := time.Parse("2006-01-02", tr)
	// A few days' gap can come from sessions that never wrote a transcript; a sweep leaves a bigger one.
	return err1 == nil && err2 == nil && b.Sub(a) > 7*24*time.Hour
}

// watchDownloads polls for the export zip until it shows up or the context ends. If nobody has the page open
// when it lands, the story opens again.
func watchDownloads(ctx context.Context, st *localState, dir string, reopen func()) {
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	for {
		if _, _, _, has, _ := st.snapshot(); has {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if p, row := findExport(dir); p != "" {
				st.setExport(p, row)
				fmt.Println("Found your chat export:", filepath.Base(p))
				if st.waitingForTab() {
					reopen()
				}
			}
		}
	}
}

// exitWhenTabCloses stops the server 15 seconds after the last open tab goes away, unless the chat export
// has not arrived yet: then it keeps watching Downloads until -max-life.
func exitWhenTabCloses(ctx context.Context, st *localState, stop func(), downloads string) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	var empty time.Time
	told := false
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		st.mu.Lock()
		n, seen := st.clients, st.seen
		st.mu.Unlock()
		switch {
		case !seen || n > 0:
			empty = time.Time{}
		case empty.IsZero():
			empty = time.Now()
		case time.Since(empty) > 15*time.Second:
			if _, _, _, has, _ := st.snapshot(); !has {
				if !told {
					fmt.Println("Tab closed. Still watching", downloads, "for your chat export; press Ctrl+C to stop.")
					told = true
				}
				continue
			}
			fmt.Println("Tab closed. Bye.")
			stop()
			return
		}
	}
}

func localHandler(st *localState, tok, launch, host, public string) (http.Handler, error) {
	static, err := fs.Sub(webFS, "web")
	if err != nil {
		return nil, err
	}
	index, err := fs.ReadFile(static, "index.html")
	if err != nil {
		return nil, err
	}
	// Tells the page it is served by "wrapped local": a tab without the token then explains how to get in,
	// instead of showing the public site's home page. Carries the public site for the command to run again.
	index = []byte(strings.Replace(string(index), "<!--OG-->", `<meta name="w4c-local" content="`+html.EscapeString(public)+`">`, 1))
	authed := func(r *http.Request) bool {
		got := r.Header.Get("X-Token")
		if got == "" {
			got = r.URL.Query().Get("t")
		}
		return subtle.ConstantTimeCompare([]byte(got), []byte(tok)) == 1
	}
	need := func(f http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !authed(r) {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "bad_token"})
				return
			}
			f(w, r)
		}
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/local/events", need(func(w http.ResponseWriter, r *http.Request) {
		fl, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "no streaming", http.StatusInternalServerError)
			return
		}
		st.mu.Lock()
		st.clients++
		st.seen = true
		st.mu.Unlock()
		defer func() { st.mu.Lock(); st.clients--; st.mu.Unlock() }()
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-store")
		last := -1
		for {
			v, cov, code, export, changed := st.snapshot()
			if v != last {
				b, _ := json.Marshal(map[string]any{"v": v, "coverage": cov, "code": code, "export": export, "public": public})
				fmt.Fprintf(w, "data: %s\n\n", b)
				fl.Flush()
				last = v
			}
			select {
			case <-r.Context().Done():
				return
			case <-changed:
			case <-time.After(20 * time.Second):
				fmt.Fprint(w, ": ping\n\n")
				fl.Flush()
			}
		}
	}))
	mux.HandleFunc("GET /api/local/code", need(func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		b := st.code
		st.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(b)
	}))
	mux.HandleFunc("GET /api/local/export", need(func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		p := st.exportPath
		st.mu.Unlock()
		if p == "" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, p)
	}))
	// Publishing goes through here so the page never talks to another origin; only the sanitized card leaves.
	client := &http.Client{Timeout: 20 * time.Second}
	relay := func(w http.ResponseWriter, req *http.Request) {
		resp, err := client.Do(req)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "offline"})
			return
		}
		defer resp.Body.Close()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, io.LimitReader(resp.Body, 64<<10))
	}
	mux.HandleFunc("POST /api/share", need(func(w http.ResponseWriter, r *http.Request) {
		var s Share
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&s); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_json"})
			return
		}
		if err := s.sanitize(); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		b, _ := json.Marshal(s)
		req, _ := http.NewRequestWithContext(r.Context(), http.MethodPost, public+"/api/share", bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		relay(w, req)
	}))
	mux.HandleFunc("DELETE /api/share/{id}", need(func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if !idRe.MatchString(id) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
			return
		}
		req, _ := http.NewRequestWithContext(r.Context(), http.MethodDelete, public+"/api/share/"+id, nil)
		req.Header.Set("X-Delete-Token", r.Header.Get("X-Delete-Token"))
		relay(w, req)
	}))
	files := http.FileServer(http.FS(static))
	st.mu.Lock()
	if st.launch == "" {
		st.launch = launch
	}
	st.mu.Unlock()
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		if l := r.URL.Query().Get("launch"); l != "" {
			// Single use: the first visit trades the launch code for the token in the fragment; the page moves it to
			// sessionStorage, which is scoped to this port (a cookie would not be).
			ok := st.claimLaunch(l)
			to := "/"
			if ok {
				to = "/#local=" + tok
			}
			w.Header().Set("Referrer-Policy", "no-referrer")
			http.Redirect(w, r, to, http.StatusSeeOther)
			return
		}
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(index)
			return
		}
		files.ServeHTTP(w, r)
	})
	allowed := map[string]bool{host: true, "localhost:" + host[strings.LastIndex(host, ":")+1:]: true}
	return secure(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !allowed[r.Host] { // blocks DNS rebinding: other sites cannot reach this server under their own name
			http.Error(w, "bad host", http.StatusForbidden)
			return
		}
		if o := r.Header.Get("Origin"); o != "" && o != "http://"+r.Host {
			http.Error(w, "bad origin", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(w, r)
	})), nil
}

func isTerminal(f *os.File) bool {
	st, err := f.Stat()
	if err != nil || st.Mode()&os.ModeCharDevice == 0 {
		return false
	}
	// /dev/null is a character device too, but nobody types into it.
	if null, err := os.Stat(os.DevNull); err == nil && os.SameFile(st, null) {
		return false
	}
	return true
}

// noLocalBrowser reports whether this session has no screen of its own to open a browser on, and why.
func noLocalBrowser() (bool, string) {
	if os.Getenv("SSH_CONNECTION") != "" || os.Getenv("SSH_TTY") != "" {
		return true, "This looks like an SSH session, so no browser was opened here."
	}
	if runtime.GOOS == "linux" && os.Getenv("WSL_DISTRO_NAME") == "" && os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
		return true, "There is no screen in this session, so no browser was opened here."
	}
	return false, ""
}

// openBrowser starts the system's URL opener. failed, if set, runs when it could not start or reported failure.
func openBrowser(url string, failed func(error)) {
	var cmd *exec.Cmd
	switch {
	case runtime.GOOS == "darwin":
		cmd = exec.Command("open", url)
	case runtime.GOOS == "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case os.Getenv("WSL_DISTRO_NAME") != "":
		// WSL usually has no Linux browser; hand the link to Windows, which reaches 127.0.0.1 here.
		if _, err := exec.LookPath("wslview"); err == nil {
			cmd = exec.Command("wslview", url)
		} else {
			cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
		}
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		log.Printf("couldn't open the browser: %v", err)
		if failed != nil {
			failed(err)
		}
		return
	}
	go func() {
		if err := cmd.Wait(); err != nil && failed != nil {
			failed(err)
		}
	}()
}
