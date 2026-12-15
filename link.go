// The default "wrapped local" flow: no server on this computer. The summary goes to the public site in the
// address fragment (the part after #), which browsers never send to a server; the page keeps it in this browser
// so the chats can be added later on the same site.
package main

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode"

	"rsc.io/qr"
)

// maxLink is the longest address the default flow hands to a browser; bigger summaries use the local server.
const maxLink = 60000

// compactAgg is codeAgg for the address: each session becomes [minutes since Jan 1 of y0, prompts, tools,
// mins, src, app], and the coverage table, which only this terminal shows, is left out.
type compactAgg struct {
	V        int                 `json:"v"`
	Y0       int                 `json:"y0"`
	S        [][]any             `json:"s"`
	Tools    map[string]int      `json:"tools"`
	Models   map[string]int      `json:"models"`
	OutTok   int64               `json:"outTok"`
	Projects int                 `json:"projects"`
	Daily    map[string]dayTotal `json:"daily,omitempty"`
	First    string              `json:"first,omitempty"`
	Detail   *detail             `json:"detail,omitempty"`
	Extras   *extras             `json:"extras,omitempty"`
}

const stampLayout = "2006-01-02T15:04"

// compactSummary packs the summary the page reads back in fromHash (web/app.js). Times stay wall-clock: both
// sides count minutes on the calendar, not in a time zone.
func compactSummary(agg *codeAgg) ([]byte, error) {
	y0 := 0
	for _, s := range agg.Sessions {
		if t, err := time.Parse(stampLayout, s.Start); err == nil && (y0 == 0 || t.Year() < y0) {
			y0 = t.Year()
		}
	}
	if y0 == 0 {
		y0 = time.Now().Year()
	}
	jan1 := time.Date(y0, 1, 1, 0, 0, 0, 0, time.UTC)
	c := compactAgg{V: 3, Y0: y0, S: make([][]any, 0, len(agg.Sessions)), Tools: agg.Tools, Models: agg.Models, OutTok: agg.OutTok,
		Projects: agg.Projects, Daily: agg.Daily, First: agg.First, Detail: agg.Detail, Extras: agg.Extras}
	for _, s := range agg.Sessions {
		t, err := time.Parse(stampLayout, s.Start)
		if err != nil {
			continue
		}
		c.S = append(c.S, []any{int(t.Sub(jan1) / time.Minute), s.Prompts, s.Tools, s.Mins, s.Src, s.App})
	}
	return json.Marshal(c)
}

func deflate(b []byte) []byte {
	var buf bytes.Buffer
	w, _ := zlib.NewWriterLevel(&buf, zlib.BestCompression)
	_, _ = w.Write(b)
	_ = w.Close()
	return buf.Bytes()
}

// fragmentLink is the public site's address with the summary after "#cc=": "j" plain JSON, "z" zlib-compressed.
func fragmentLink(public string, raw []byte) string {
	kind, data := "j", raw
	if len(raw) > 3000 {
		kind, data = "z", deflate(raw)
	}
	return public + "/#cc=" + kind + base64.RawURLEncoding.EncodeToString(data)
}

// teaser is the few lines the terminal shows before the browser opens. It counts the way the story does
// (analyze in web/app.js), so the numbers match the first slides.
type teaser struct {
	Year, Hours, Sessions, Prompts, Streak, Peak int
	APICost                                      float64
	Tools                                        []string
}

var apiPriceRules = []struct {
	re              *regexp.Regexp
	in, out, cached float64
}{
	{regexp.MustCompile(`(fable|mythos)-5-2`), 8, 40, 0.2},
	{regexp.MustCompile(`(fable|mythos)-5-1`), 10, 50, 0.25},
	{regexp.MustCompile(`fable|mythos`), 10, 50, 1},
	{regexp.MustCompile(`opus-5-5`), 4, 20, 0.2},
	{regexp.MustCompile(`opus-4(-[01])?(-20|$)|3-opus`), 15, 75, 1.5},
	{regexp.MustCompile(`opus`), 5, 25, 0.5},
	{regexp.MustCompile(`sonnet-5-5`), 2, 10, 0.1},
	{regexp.MustCompile(`sonnet-5`), 2, 10, 0.2},
	{regexp.MustCompile(`sonnet`), 3, 15, 0.3},
	{regexp.MustCompile(`haiku-5-5`), 0.1, 0.5, 0.01},
	{regexp.MustCompile(`3-5-haiku`), 0.8, 4, 0.08},
	{regexp.MustCompile(`3-haiku`), 0.25, 1.25, 0.03},
	{regexp.MustCompile(`haiku`), 1, 5, 0.1},
}

// estimateAPICost prices detail.Usage at Anthropic's API list rates, matching apiCost in web/app.js.
func estimateAPICost(d *detail) float64 {
	if d == nil {
		return 0
	}
	total := 0.0
	for model, u := range d.Usage {
		if u == nil {
			continue
		}
		for _, r := range apiPriceRules {
			if r.re.MatchString(model) {
				inp, w5, w1h, read, outp := float64(max(0, u[0])), float64(max(0, u[1])), float64(max(0, u[2])), float64(max(0, u[3])), float64(max(0, u[4]))
				total += (inp*r.in + w5*r.in*1.25 + w1h*r.in*2 + read*r.cached + outp*r.out) / 1e6
				break
			}
		}
	}
	return total
}

func makeTeaser(agg *codeAgg, now time.Time) (teaser, bool) {
	years := map[int]bool{}
	type sess struct {
		t time.Time
		s codeSession
	}
	var all []sess
	for _, s := range agg.Sessions {
		if t, err := time.Parse(stampLayout, s.Start); err == nil {
			all = append(all, sess{t, s})
			years[t.Year()] = true
		}
	}
	for k := range agg.Daily {
		if y, err := strconv.Atoi(k[:min(4, len(k))]); err == nil {
			years[y] = true
		}
	}
	if len(years) == 0 {
		return teaser{}, false
	}
	year := now.Year()
	if !years[year] {
		year = 0
		for y := range years {
			year = max(year, y)
		}
	}
	tz := teaser{Year: year}
	days := map[string]bool{}
	var byHour [24]int
	mins := 0
	for _, x := range all {
		if x.t.Year() != year {
			continue
		}
		tz.Sessions++
		tz.Prompts += x.s.Prompts
		mins += x.s.Mins
		days[x.t.Format("2006-01-02")] = true
		byHour[x.t.Hour()]++
	}
	for k, v := range agg.Daily {
		if strings.HasPrefix(k, strconv.Itoa(year)+"-") && (v.Sessions > 0 || v.Msgs > 0) {
			days[k] = true
		}
	}
	if len(days) == 0 {
		return teaser{}, false
	}
	tz.Hours = max(1, int(math.Round(float64(mins)/60)))
	keys := make([]string, 0, len(days))
	for k := range days {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	run := 0
	var prev time.Time
	for i, k := range keys {
		d, _ := time.Parse("2006-01-02", k)
		if i > 0 && d.Sub(prev) == 24*time.Hour {
			run++
		} else {
			run = 1
		}
		tz.Streak = max(tz.Streak, run)
		prev = d
	}
	best := -1
	for h := 0; h < 24; h++ {
		if v := byHour[h] + byHour[(h+1)%24] + byHour[(h+2)%24]; v > best {
			best, tz.Peak = v, h
		}
	}
	type kv struct {
		k string
		v int
	}
	var tools []kv
	for k, v := range agg.Tools {
		if v > 0 {
			tools = append(tools, kv{k, v})
		}
	}
	sort.Slice(tools, func(i, j int) bool {
		return tools[i].v > tools[j].v || (tools[i].v == tools[j].v && tools[i].k < tools[j].k)
	})
	for i := 0; i < len(tools) && i < 3; i++ {
		tz.Tools = append(tz.Tools, tools[i].k)
	}
	tz.APICost = estimateAPICost(agg.Detail)
	return tz, true
}

// group writes n with thousands separators: 12,345.
func group(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func plural(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return group(n) + " " + many
}

func (tz teaser) lines() []string {
	first := []string{plural(tz.Hours, "hour", "hours"), plural(tz.Sessions, "session", "sessions")}
	if tz.Prompts > 0 {
		first = append(first, plural(tz.Prompts, "prompt", "prompts"))
	}
	var second []string
	if tz.APICost >= 1 {
		second = append(second, fmt.Sprintf("~$%s at API rates", group(int(math.Round(tz.APICost)))))
	}
	if tz.Streak > 1 {
		second = append(second, fmt.Sprintf("%d-day streak", tz.Streak))
	}
	if tz.Sessions > 0 {
		second = append(second, fmt.Sprintf("busiest %02d:00–%02d:00", tz.Peak, (tz.Peak+3)%24))
	}
	out := []string{strings.Join(first, " · ")}
	if len(second) > 0 {
		out = append(out, strings.Join(second, " · "))
	}
	if len(tz.Tools) > 0 {
		out = append(out, "Top tools: "+strings.Join(tz.Tools, ", "))
	}
	return out
}

// ui styles terminal output when it goes to a terminal that takes ANSI codes.
type ui struct{ color bool }

func newUI() ui {
	c := isTerminal(os.Stdout) && os.Getenv("NO_COLOR") == "" && os.Getenv("TERM") != "dumb"
	if runtime.GOOS == "windows" && os.Getenv("WT_SESSION") == "" {
		c = false // the old console prints the codes as text
	}
	return ui{c}
}

func (u ui) wrap(code, s string) string {
	if !u.color {
		return s
	}
	return "\x1b[" + code + "m" + s + "\x1b[0m"
}
func (u ui) bold(s string) string  { return u.wrap("1", s) }
func (u ui) dim(s string) string   { return u.wrap("2", s) }
func (u ui) brand(s string) string { return u.wrap("1;38;5;209", s) }

// openLink opens a link in the browser through a small page in the temp folder that only this user can read.
// The link never becomes an argument of the opener, whose command line other users of this computer can list,
// and long links are not cut by launchers. The returned function waits until that page may be removed.
func openLink(link string, failed func(error)) (wait func()) {
	if os.Getenv("WSL_DISTRO_NAME") != "" {
		// Windows opens it and cannot read this temp folder. A WSL distribution normally has one user, so the
		// command line is seen by nobody else; very long links can fail here (p in the terminal gives a short one).
		openBrowser(link, failed)
		return func() {}
	}
	path, err := redirectPage(link)
	if err != nil {
		if failed != nil {
			failed(err) // says how to open the link by hand; it is not put on a command line
		}
		return func() {}
	}
	target := "file://" + filepath.ToSlash(path)
	if runtime.GOOS == "windows" {
		target = path
	}
	openBrowser(target, failed)
	done := make(chan struct{})
	time.AfterFunc(8*time.Second, func() { _ = os.Remove(path); close(done) })
	return func() { <-done }
}

// redirectPage writes a page that sends the browser on to link, readable only by this user (CreateTemp: 0600).
func redirectPage(link string) (string, error) {
	js, _ := json.Marshal(link) // escapes <, > and &, so the link cannot end the script
	page := "<!doctype html><meta charset=utf-8><title>Wrapped for Claude</title><script>location.replace(" + string(js) + ")</script>"
	f, err := os.CreateTemp("", "wrapped-*.html")
	if err != nil {
		return "", err
	}
	_, werr := f.WriteString(page)
	if cerr := f.Close(); werr == nil {
		werr = cerr
	}
	if werr != nil {
		_ = os.Remove(f.Name())
		return "", werr
	}
	return f.Name(), nil
}

// phoneLink uploads the summary encrypted with a fresh key and returns a short link that carries the key after
// "#", which browsers do not send: the server stores bytes it cannot read, and drops them after a day.
func phoneLink(public string, raw []byte) (string, error) {
	key := make([]byte, 32)
	nonce := make([]byte, 12)
	if _, err := rand.Read(key); err != nil {
		return "", err
	}
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	blob := gcm.Seal(append([]byte{}, nonce...), nonce, deflate(raw), nil)
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Post(public+"/api/blob", "application/octet-stream", bytes.NewReader(blob))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var out struct {
		ID    string `json:"id"`
		Error string `json:"error"`
	}
	_ = json.NewDecoder(io.LimitReader(resp.Body, 4<<10)).Decode(&out)
	if resp.StatusCode != http.StatusCreated || !blobIDRe.MatchString(out.ID) {
		if out.Error == "" {
			out.Error = resp.Status
		}
		return "", errors.New(out.Error)
	}
	return public + "/o/" + out.ID + "#k=" + base64.RawURLEncoding.EncodeToString(key), nil
}

// qrText draws a QR code with half blocks, two rows per line, black on white whatever the terminal's colours.
func qrText(text string, u ui) (string, error) {
	c, err := qr.Encode(text, qr.M)
	if err != nil {
		return "", err
	}
	if !u.color {
		return "", errors.New("no colour")
	}
	const quiet = 4 // the white margin scanners need around the code
	black := func(x, y int) bool { return x >= 0 && y >= 0 && x < c.Size && y < c.Size && c.Black(x, y) }
	var b strings.Builder
	for y := -quiet; y < c.Size+quiet; y += 2 {
		b.WriteString("    \x1b[30;47m")
		for x := -quiet; x < c.Size+quiet; x++ {
			top, bot := black(x, y), black(x, y+1)
			switch {
			case top && bot:
				b.WriteString("█")
			case top:
				b.WriteString("▀")
			case bot:
				b.WriteString("▄")
			default:
				b.WriteString(" ")
			}
		}
		b.WriteString("\x1b[0m\n")
	}
	return b.String(), nil
}

type linkRun struct {
	u            ui
	public, link string
	raw          []byte
	canOpen      bool
	waits        []func()
	interactive  bool
	remote       bool
	remoteWhy    string
	noData       bool
}

func (lr *linkRun) open(msg string) {
	if msg != "" {
		fmt.Println(msg)
	}
	lr.waits = append(lr.waits, openLink(lr.link, func(error) {
		fmt.Println("\nCouldn't open your browser. Open the link yourself" + lr.howToGetLink())
	}))
}

func (lr *linkRun) howToGetLink() string {
	if len(lr.link) <= 2000 {
		return ":\n\n    " + lr.link + "\n"
	}
	if lr.interactive {
		return ": press l to print it, or p for a short one."
	}
	return ": run this again with --phone for a short one."
}

func (lr *linkRun) phone() {
	fmt.Println(lr.u.dim("Uploading an encrypted copy (the key stays in the link; the copy is deleted after 24 hours)…"))
	short, err := phoneLink(lr.public, lr.raw)
	if err != nil {
		fmt.Println("Couldn't make a short link:", err)
		return
	}
	fmt.Println()
	if q, err := qrText(short, lr.u); err == nil {
		fmt.Print(q)
		fmt.Println()
		fmt.Println("    Scan it with your phone's camera, or open this link on any device:")
	} else {
		fmt.Println("    Open this link on your phone or any other device:")
	}
	fmt.Printf("\n    %s\n\n", lr.u.bold(short))
}

func (lr *linkRun) menu() {
	var keys []string
	if lr.canOpen {
		keys = append(keys, lr.u.bold("Enter")+" open again")
	}
	keys = append(keys, lr.u.bold("p")+" phone or other device")
	keys = append(keys, lr.u.bold("l")+" print the link") // also for when the browser said yes but showed nothing
	keys = append(keys, lr.u.bold("q")+" quit")
	fmt.Println("  " + strings.Join(keys, lr.u.dim("  ·  ")))
}

// runLink is the default flow; stdin is the terminal when interactive.
func runLink(lr *linkRun, tz teaser, hasTeaser bool, phoneNow bool, stdin *bufio.Reader) {
	u := lr.u
	fmt.Println()
	if hasTeaser {
		fmt.Println("  " + u.brand("✻") + " " + u.bold(fmt.Sprintf("Your %d with Claude Code", tz.Year)))
		for _, l := range tz.lines() {
			fmt.Println("    " + l)
		}
		fmt.Println("    " + u.dim("Your class, level and badges are waiting in the story."))
		fmt.Println()
	} else if lr.noData {
		fmt.Println("  No Claude Code history on this computer. Your claude.ai chats can still make a Wrapped:")
		fmt.Println("  request the export, then add the conversation ZIP or manifest JSON on the page.")
		fmt.Println()
	}
	switch {
	case lr.canOpen:
		fmt.Println("  Opening your Wrapped in the browser…")
		lr.open("")
		if !lr.interactive && len(lr.link) <= 2000 {
			fmt.Println("  If it didn't open, use this link:\n\n    " + lr.link)
		}
	case lr.remote:
		fmt.Println("  " + lr.remoteWhy)
		if len(lr.link) <= 2000 {
			fmt.Println("  Open this link on your own computer:\n\n    " + lr.link)
		} else if lr.interactive {
			fmt.Println("  Press p for a short link and QR code to open it on your own computer or phone.")
		} else {
			fmt.Println("  Run this again with --phone for a short link to open on your own computer or phone.")
		}
	default:
		fmt.Println("  Open your Wrapped" + lr.howToGetLink())
	}
	if !lr.noData {
		fmt.Println()
		fmt.Println("  " + u.dim("Your claude.ai chats add a chapter: request the export at the end of the story. When the"))
		fmt.Println("  " + u.dim("email arrives, add the conversation ZIP or manifest JSON on the same page."))
	}
	fmt.Println()
	if phoneNow && !lr.noData {
		lr.phone()
	}
	if !lr.interactive {
		for _, w := range lr.waits {
			w()
		}
		return
	}
	// Keys act as soon as they are pressed. Where the terminal can't do that, each key still works followed by Enter.
	restore := keyMode(os.Stdin)
	if restore != nil {
		defer restore()
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
		defer signal.Stop(sig)
		go func() {
			if _, ok := <-sig; ok {
				restore()
				os.Exit(130)
			}
		}()
	}
	lr.menu()
	for {
		var key string
		if restore != nil {
			r, _, err := stdin.ReadRune()
			if err != nil {
				break
			}
			switch {
			case r == '\r' || r == '\n':
				key = ""
			case unicode.IsLetter(r):
				key = strings.ToLower(string(r))
			default: // the rest of an arrow key and the like
				continue
			}
		} else {
			line, err := stdin.ReadString('\n')
			if err != nil {
				break
			}
			key = strings.ToLower(strings.TrimSpace(line))
		}
		switch key {
		case "":
			if lr.canOpen {
				lr.open("Opening it again.")
			}
		case "p":
			if lr.noData {
				fmt.Println("There is no Claude Code history to send. Open the site on your phone and add your chat export there.")
				continue
			}
			lr.phone()
		case "l":
			fmt.Printf("\n%s\n\n", lr.link)
		case "q", "quit", "exit":
			for _, w := range lr.waits {
				w()
			}
			return
		default:
			lr.menu()
			continue
		}
		lr.menu()
	}
	for _, w := range lr.waits {
		w()
	}
}
