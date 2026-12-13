// Local scanner for "wrapped local": turns ~/.claude into the aggregate-only
// "claude-code-wrapped" document the browser app reads. Nothing here keeps
// prompt text, file names, project names or full commands.
package main

import (
	"archive/zip"
	"bufio"
	"encoding/json"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const idleGap = 10 * time.Minute // gaps longer than this do not count as active time

type codeSession struct {
	Start   string `json:"start"` // local time, YYYY-MM-DDTHH:MM
	Prompts int    `json:"prompts"`
	Tools   int    `json:"tools"`
	Mins    int    `json:"mins"`
	Src     string `json:"src"`           // "t" transcript, "h" prompt history only, "d" desktop app index only
	App     string `json:"app,omitempty"` // where it ran: c terminal, d desktop app, w Cowork, i IDE, s SDK
}

type dayTotal struct {
	Msgs     int `json:"msgs"`
	Sessions int `json:"sessions"`
	Tools    int `json:"tools"`
}

// covRow is one line of the coverage panel. Status: ok, missing, error, skipped.
type covRow struct {
	ID     string `json:"id"`
	N      int    `json:"n"`
	From   string `json:"from,omitempty"`
	To     string `json:"to,omitempty"`
	Status string `json:"status"`
}

// detail holds the transcript-only numbers, valid for the From..To window.
type detail struct {
	From        string         `json:"from"`
	To          string         `json:"to"`
	Autopilot   int            `json:"autopilot"` // most tool calls in a row without a user prompt
	Subagents   int            `json:"subagents"`
	SubTools    int            `json:"subTools"` // tool calls made by subagents, kept out of the per-session counts
	PlanMode    int            `json:"planMode"` // sessions that used plan mode
	Interrupts  int            `json:"interrupts"`
	Compactions int            `json:"compactions"`
	Commands    map[string]int `json:"commands"`
	WorkMins    int            `json:"workMins"`    // time from each typed prompt to Claude's last reply in that turn
	LongestTurn int            `json:"longestTurn"` // minutes, the longest single turn
	ThinkMins   int            `json:"thinkMins"`
	InTok       int64          `json:"inTok"` // input tokens, cache reads and writes included
	Added       int            `json:"added"` // lines added by edits and new files
	Removed     int            `json:"removed"`
	Files       int            `json:"files"` // files Claude created
	PRs         int            `json:"prs"`
	Images      int            `json:"images"` // images you pasted
	Searches    int            `json:"searches"`
	Effort      map[string]int `json:"effort,omitempty"`
	// Usage is tokens per model: input, cache writes (5 min), cache writes (1 hour), cache reads, output.
	// The page prices them at API list rates (apiCost in web/app.js).
	Usage map[string]*[5]int64 `json:"usage,omitempty"`
}

// extras are counters Claude Code and the desktop app keep about themselves. Only numbers leave this file,
// plus the name Claude Code generated for your buddy.
type extras struct {
	Startups  int    `json:"startups"`
	Queued    int    `json:"queued"` // prompts typed while Claude was still working
	Skills    int    `json:"skills"` // distinct skills used
	SkillRuns int    `json:"skillRuns"`
	Plugins   int    `json:"plugins"`
	Routines  int    `json:"routines"` // scheduled tasks set up
	Desktop   int    `json:"desktop"`  // sessions the desktop app indexed
	Turns     int    `json:"turns"`    // completed turns the desktop app counted
	Sides     int    `json:"sides"`    // side sessions spawned from another session
	Cowork    int    `json:"cowork"`
	Buddy     string `json:"buddy,omitempty"`
	BuddyDay  string `json:"buddyDay,omitempty"`
}

type codeAgg struct {
	Kind     string              `json:"kind"`
	V        int                 `json:"v"`
	Sessions []codeSession       `json:"sessions"`
	Tools    map[string]int      `json:"tools"`
	Models   map[string]int      `json:"models"`
	OutTok   int64               `json:"outTok"`
	Projects int                 `json:"projects"`
	Daily    map[string]dayTotal `json:"daily,omitempty"`
	First    string              `json:"first,omitempty"` // first Claude Code session date, YYYY-MM-DD
	Detail   *detail             `json:"detail,omitempty"`
	Extras   *extras             `json:"extras,omitempty"`
	Coverage []covRow            `json:"coverage"`
}

type sessAcc struct {
	first, last     time.Time
	active          time.Duration
	prompts, tools  int
	run             int
	fromTranscript  bool
	app             string
	turnStart       time.Time // when the current typed prompt was sent
	turnLast        time.Time // the latest record in the current turn
	turnMs          float64   // working time counted so far in the current turn
	historyPrompts  int
	historyActive   time.Duration
	historyFirst    time.Time
	historyHasFirst bool
}

// endTurn adds the turn that is open to Claude's working time. A turn runs from a typed prompt to the next one;
// only the gaps of up to idleGap between its records count, so a reply that came back hours later after
// a background task or a waiting permission prompt adds its work, not the wait.
func (s *sessAcc) endTurn(d *detail, workMs *float64) {
	if s.turnMs > 0 {
		*workMs += s.turnMs
		d.LongestTurn = max(d.LongestTurn, int(s.turnMs/60e3))
	}
	s.turnStart, s.turnLast, s.turnMs = time.Time{}, time.Time{}, 0
}

// turnStep extends the open turn to a record at t.
func (s *sessAcc) turnStep(t time.Time) {
	if s.turnStart.IsZero() || !t.After(s.turnLast) {
		return
	}
	if gap := t.Sub(s.turnLast); gap <= idleGap {
		s.turnMs += float64(gap / time.Millisecond)
	}
	s.turnLast = t
}

func (s *sessAcc) see(t time.Time) {
	if s.first.IsZero() || t.Before(s.first) {
		s.first = t
	}
	if gap := t.Sub(s.last); !s.last.IsZero() && gap > 0 && gap <= idleGap {
		s.active += gap
	}
	if t.After(s.last) {
		s.last = t
	}
}

const stampFmt = "2006-01-02T15:04"

func day(t time.Time) string { return t.In(time.Local).Format("2006-01-02") }

// scanClaude reads everything Claude Code keeps under dir (normally ~/.claude), its settings file next to it,
// and what the desktop app keeps under appDir (its sessions index and Cowork). appDir may be empty.
func scanClaude(dir, appDir string) *codeAgg {
	agg := &codeAgg{Kind: "claude-code-wrapped", V: 2, Tools: map[string]int{}, Models: map[string]int{}}
	sess := map[string]*sessAcc{}
	get := func(id string) *sessAcc {
		s := sess[id]
		if s == nil {
			s = &sessAcc{}
			sess[id] = s
		}
		return s
	}
	projects := map[string]bool{}
	x := &extras{}

	agg.Coverage = append(agg.Coverage, scanStatsCache(filepath.Join(dir, "stats-cache.json"), agg))
	agg.Coverage = append(agg.Coverage, scanHistory(filepath.Join(dir, "history.jsonl"), get, projects))
	d := &detail{Commands: map[string]int{}, Effort: map[string]int{}, Usage: map[string]*[5]int64{}}
	row := scanTranscripts(filepath.Join(dir, "projects"), "", agg, d, get, projects)
	agg.Coverage = append(agg.Coverage, row)
	agg.Coverage = append(agg.Coverage, scanConfig(dir, agg, x))
	x.Routines = countRoutines(filepath.Join(dir, "scheduled-tasks"), appDir)
	if appDir != "" {
		agg.Coverage = append(agg.Coverage, scanDesktop(filepath.Join(appDir, "claude-code-sessions"), x, sess))
		agg.Coverage = append(agg.Coverage, scanCowork(filepath.Join(appDir, "local-agent-mode-sessions"), agg, d, x, get, projects))
	}
	if d.From != "" {
		agg.Detail = d
		d.Commands, d.Effort = topN(d.Commands, 12), topN(d.Effort, 8)
	}
	if *x != (extras{}) {
		agg.Extras = x
	}

	for _, s := range sess {
		src := "t"
		if !s.fromTranscript {
			// History only: estimate one minute of attention per prompt plus the short gaps between them.
			s.first, s.prompts, s.active, src = s.historyFirst, s.historyPrompts, s.historyActive+time.Duration(s.historyPrompts)*time.Minute, "h"
			if s.app == "d" && !s.historyHasFirst {
				src = "d"
			}
		}
		if s.first.IsZero() {
			continue
		}
		agg.Sessions = append(agg.Sessions, codeSession{Start: s.first.In(time.Local).Format(stampFmt), Prompts: s.prompts, Tools: s.tools, Mins: int(s.active.Round(time.Minute) / time.Minute), Src: src, App: s.app})
	}
	sort.Slice(agg.Sessions, func(i, j int) bool {
		a, b := agg.Sessions[i], agg.Sessions[j]
		return a.Start < b.Start || (a.Start == b.Start && (a.Prompts > b.Prompts || (a.Prompts == b.Prompts && a.Tools > b.Tools)))
	})
	if len(agg.Sessions) > 0 && (agg.First == "" || agg.Sessions[0].Start[:10] < agg.First) {
		agg.First = agg.Sessions[0].Start[:10]
	}
	agg.Projects = len(projects)
	agg.Tools = topN(agg.Tools, 12)
	agg.Models = topN(agg.Models, 8)
	return agg
}

// scanConfig reads the counters in Claude Code's settings file. Only the named fields are decoded, so the
// account details in the same file are never read into memory as values.
func scanConfig(dir string, agg *codeAgg, x *extras) covRow {
	row := covRow{ID: "config", Status: "missing"}
	type usage map[string]struct {
		UsageCount int `json:"usageCount"`
	}
	var best struct {
		NumStartups         int    `json:"numStartups"`
		PromptQueueUseCount int    `json:"promptQueueUseCount"`
		FirstStartTime      string `json:"firstStartTime"`
		FirstTokenDate      string `json:"claudeCodeFirstTokenDate"`
		SkillUsage          usage  `json:"skillUsage"`
		PluginUsage         usage  `json:"pluginUsage"`
		Companion           struct {
			Name      string `json:"name"`
			HatchedAt int64  `json:"hatchedAt"`
		} `json:"companion"`
	}
	// The file sits next to ~/.claude by default and inside CLAUDE_CONFIG_DIR when that is set; take the busier one.
	for _, p := range []string{filepath.Join(filepath.Dir(dir), ".claude.json"), filepath.Join(dir, ".claude.json")} {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		c := best
		c.NumStartups = -1
		if json.Unmarshal(b, &c) != nil {
			row.Status = "error"
			continue
		}
		if c.NumStartups > best.NumStartups || row.Status != "ok" {
			best, row.Status = c, "ok"
		}
	}
	if row.Status != "ok" {
		return row
	}
	x.Startups, x.Queued = max(0, best.NumStartups), max(0, best.PromptQueueUseCount)
	for _, u := range best.SkillUsage {
		if u.UsageCount > 0 {
			x.Skills++
			x.SkillRuns += u.UsageCount
		}
	}
	for _, u := range best.PluginUsage {
		if u.UsageCount > 0 {
			x.Plugins++
		}
	}
	if n := buddyName(best.Companion.Name); n != "" {
		x.Buddy = n
		if best.Companion.HatchedAt > 0 {
			x.BuddyDay = day(time.UnixMilli(best.Companion.HatchedAt))
		}
	}
	for _, f := range []string{best.FirstStartTime, best.FirstTokenDate} {
		if t, err := time.Parse(time.RFC3339Nano, f); err == nil {
			if k := day(t); agg.First == "" || k < agg.First {
				agg.First = k
			}
		}
	}
	row.N, row.From = x.Startups, agg.First
	return row
}

// buddyName keeps a generated pet name only if it looks like one: a single short word of letters.
func buddyName(s string) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) == 0 || len(r) > 16 {
		return ""
	}
	for _, r := range s {
		if !unicode.IsLetter(r) {
			return ""
		}
	}
	return s
}

// countRoutines counts scheduled tasks: one folder each under ~/.claude/scheduled-tasks, and the desktop
// app's own lists. The same task can show up in both, so the larger count wins.
func countRoutines(dir, appDir string) int {
	n := 0
	if es, err := os.ReadDir(dir); err == nil {
		for _, e := range es {
			if e.IsDir() {
				n++
			}
		}
	}
	if appDir == "" {
		return n
	}
	lists, _ := filepath.Glob(filepath.Join(appDir, "local-agent-mode-sessions", "*", "*", "scheduled-tasks.json"))
	for _, p := range lists {
		var f struct {
			ScheduledTasks []json.RawMessage `json:"scheduledTasks"`
		}
		if b, err := os.ReadFile(p); err == nil && json.Unmarshal(b, &f) == nil {
			n = max(n, len(f.ScheduledTasks))
		}
	}
	return n
}

// appIndexRec is the part of a desktop app session record that is read: times and counts, never titles or folders.
type appIndexRec struct {
	CliSessionID   string          `json:"cliSessionId"`
	CreatedAt      int64           `json:"createdAt"`
	LastActivityAt int64           `json:"lastActivityAt"`
	CompletedTurns int             `json:"completedTurns"`
	SpawnedFrom    json.RawMessage `json:"spawnedFrom"`
}

func readAppIndex(pattern string) ([]appIndexRec, covRow) {
	row := covRow{Status: "missing"}
	files, _ := filepath.Glob(pattern)
	var out []appIndexRec
	for _, p := range files {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var r appIndexRec
		if json.Unmarshal(b, &r) != nil || r.CreatedAt <= 0 {
			row.Status = "error"
			continue
		}
		out = append(out, r)
		if k := day(time.UnixMilli(r.CreatedAt)); row.From == "" || k < row.From {
			row.From = k
		}
		if k := day(time.UnixMilli(max(r.CreatedAt, r.LastActivityAt))); k > row.To {
			row.To = k
		}
	}
	if len(out) > 0 {
		row.N, row.Status = len(out), "ok"
	}
	return out, row
}

// scanDesktop reads the desktop app's index of Claude Code sessions. Sessions it lists are tagged as desktop
// ones; a session whose transcript is gone is still counted, from its start time and turn count.
func scanDesktop(dir string, x *extras, sess map[string]*sessAcc) covRow {
	recs, row := readAppIndex(filepath.Join(dir, "*", "*", "local_*.json"))
	row.ID = "desktop"
	for _, r := range recs {
		x.Desktop++
		x.Turns += max(0, r.CompletedTurns)
		if len(r.SpawnedFrom) > 2 && string(r.SpawnedFrom) != "null" {
			x.Sides++
		}
		if r.CliSessionID == "" {
			continue
		}
		s := sess[r.CliSessionID]
		if s == nil {
			s = &sessAcc{}
			sess[r.CliSessionID] = s
		}
		if s.app == "" {
			s.app = "d"
		}
		if !s.fromTranscript && !s.historyHasFirst {
			s.historyFirst = time.UnixMilli(r.CreatedAt)
			s.historyPrompts = max(1, r.CompletedTurns)
		}
	}
	return row
}

// scanCowork counts Cowork tasks and reads their transcripts, which have the same shape as Claude Code's.
func scanCowork(dir string, agg *codeAgg, d *detail, x *extras, get func(string) *sessAcc, projects map[string]bool) covRow {
	recs, row := readAppIndex(filepath.Join(dir, "*", "*", "local_*.json"))
	row.ID = "cowork"
	x.Cowork = len(recs)
	roots, _ := filepath.Glob(filepath.Join(dir, "*", "*", "local_*", ".claude", "projects"))
	for _, r := range roots {
		scanTranscripts(r, "w", agg, d, get, projects)
	}
	return row
}

func topN(m map[string]int, n int) map[string]int {
	type kv struct {
		k string
		v int
	}
	all := make([]kv, 0, len(m))
	for k, v := range m {
		all = append(all, kv{k, v})
	}
	sort.Slice(all, func(i, j int) bool { return all[i].v > all[j].v || (all[i].v == all[j].v && all[i].k < all[j].k) })
	out := map[string]int{}
	for i := 0; i < len(all) && i < n; i++ {
		out[all[i].k] = all[i].v
	}
	return out
}

// scanStatsCache reads the undocumented daily totals file. Unknown shapes are reported, never fatal.
func scanStatsCache(path string, agg *codeAgg) covRow {
	row := covRow{ID: "stats", Status: "missing"}
	b, err := os.ReadFile(path)
	if err != nil {
		return row
	}
	var sc struct {
		DailyActivity []struct {
			Date          string `json:"date"`
			MessageCount  int    `json:"messageCount"`
			SessionCount  int    `json:"sessionCount"`
			ToolCallCount int    `json:"toolCallCount"`
		} `json:"dailyActivity"`
		FirstSessionDate string `json:"firstSessionDate"`
	}
	if json.Unmarshal(b, &sc) != nil || len(sc.DailyActivity) == 0 {
		row.Status = "error"
		return row
	}
	agg.Daily = map[string]dayTotal{}
	for _, d := range sc.DailyActivity {
		if len(d.Date) < 10 {
			continue
		}
		k := d.Date[:10]
		agg.Daily[k] = dayTotal{Msgs: max(0, d.MessageCount), Sessions: max(0, d.SessionCount), Tools: max(0, d.ToolCallCount)}
		if row.From == "" || k < row.From {
			row.From = k
		}
		if k > row.To {
			row.To = k
		}
	}
	if len(sc.FirstSessionDate) >= 10 {
		agg.First = sc.FirstSessionDate[:10]
	}
	row.N, row.Status = len(agg.Daily), "ok"
	return row
}

func scanHistory(path string, get func(string) *sessAcc, projects map[string]bool) covRow {
	row := covRow{ID: "history", Status: "missing"}
	f, err := os.Open(path)
	if err != nil {
		return row
	}
	defer f.Close()
	type ev struct {
		t   time.Time
		sid string
	}
	var evs []ev
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 64<<20)
	for sc.Scan() {
		var h struct {
			Timestamp int64  `json:"timestamp"`
			Project   string `json:"project"`
			SessionID string `json:"sessionId"`
		}
		if json.Unmarshal(sc.Bytes(), &h) != nil || h.Timestamp <= 0 {
			continue
		}
		t := time.UnixMilli(h.Timestamp)
		sid := h.SessionID
		if sid == "" { // older history lines carry no session: one session per project per day
			sid = "h:" + h.Project + ":" + day(t)
		}
		if h.Project != "" {
			projects[h.Project] = true
		}
		evs = append(evs, ev{t, sid})
	}
	if sc.Err() != nil && len(evs) == 0 {
		row.Status = "error"
		return row
	}
	sort.Slice(evs, func(i, j int) bool { return evs[i].t.Before(evs[j].t) })
	last := map[string]time.Time{}
	for _, e := range evs {
		s := get(e.sid)
		if !s.historyHasFirst {
			s.historyFirst, s.historyHasFirst = e.t, true
		}
		if p, ok := last[e.sid]; ok && e.t.Sub(p) <= idleGap {
			s.historyActive += e.t.Sub(p)
		}
		last[e.sid] = e.t
		s.historyPrompts++
	}
	row.N, row.Status = len(evs), "ok"
	if len(evs) > 0 {
		row.From, row.To = day(evs[0].t), day(evs[len(evs)-1].t)
	}
	return row
}

type tRec struct {
	Type             string          `json:"type"`
	Subtype          string          `json:"subtype"`
	UUID             string          `json:"uuid"`
	SessionID        string          `json:"sessionId"`
	Timestamp        string          `json:"timestamp"`
	IsSidechain      bool            `json:"isSidechain"`
	AgentID          string          `json:"agentId"`
	IsMeta           bool            `json:"isMeta"`
	IsCompactSummary bool            `json:"isCompactSummary"`
	Cwd              string          `json:"cwd"`
	PermissionMode   string          `json:"permissionMode"`
	Entrypoint       string          `json:"entrypoint"`
	Effort           string          `json:"effort"`
	DurationMs       float64         `json:"durationMs"`
	ThinkingMs       float64         `json:"thinkingDurationMs"`
	PrNumber         int             `json:"prNumber"`
	PrRepository     string          `json:"prRepository"`
	PrURL            string          `json:"prUrl"`
	ToolUseResult    json.RawMessage `json:"toolUseResult"`
	Message          struct {
		ID      string          `json:"id"`
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   struct {
			InputTokens   int64 `json:"input_tokens"`
			CacheRead     int64 `json:"cache_read_input_tokens"`
			CacheCreation int64 `json:"cache_creation_input_tokens"`
			CacheSplit    struct {
				Hour int64 `json:"ephemeral_1h_input_tokens"`
			} `json:"cache_creation"`
			OutputTokens  int64 `json:"output_tokens"`
			ServerToolUse struct {
				WebSearch int `json:"web_search_requests"`
			} `json:"server_tool_use"`
		} `json:"usage"`
	} `json:"message"`
}

type tBlock struct {
	Type  string `json:"type"`
	Name  string `json:"name"`
	Text  string `json:"text"`
	Input struct {
		Command string `json:"command"`
	} `json:"input"`
}

// editResult is what an Edit or Write leaves behind: a diff, or the whole new file.
type editResult struct {
	Type            string `json:"type"`
	Content         string `json:"content"`
	StructuredPatch []struct {
		Lines []string `json:"lines"`
	} `json:"structuredPatch"`
}

// appOf names where a session ran from the entrypoint Claude Code writes on every record.
func appOf(entry string) string {
	switch e := strings.ToLower(entry); {
	case e == "cli":
		return "c"
	case strings.Contains(e, "desktop"):
		return "d"
	case strings.Contains(e, "local-agent") || strings.Contains(e, "cowork"):
		return "w"
	case strings.Contains(e, "vscode") || strings.Contains(e, "jetbrains") || strings.Contains(e, "ide"):
		return "i"
	case strings.HasPrefix(e, "sdk") || strings.Contains(e, "action"):
		return "s"
	}
	return ""
}

func lineCount(s string) int {
	if s == "" {
		return 0
	}
	return strings.Count(strings.TrimSuffix(s, "\n"), "\n") + 1
}

// scanTranscripts reads every transcript under root into agg and d. app, when set, overrides where the sessions ran.
func scanTranscripts(root, app string, agg *codeAgg, d *detail, get func(string) *sessAcc, projects map[string]bool) covRow {
	row := covRow{ID: "transcripts", Status: "missing"}
	if _, err := os.Stat(root); err != nil {
		return row
	}
	seenRec, seenMsg, planSess, prs, agents, files, bad := map[string]bool{}, map[string]bool{}, map[string]bool{}, map[string]bool{}, map[string]bool{}, 0, 0
	calls := 0 // Agent and Task calls; workflow and nested agents only show up as subagent transcripts
	tool := func(b tBlock) {
		agg.Tools[toolLabel(b.Name)]++
		if b.Name == "Bash" {
			for _, c := range commandNames(b.Input.Command) {
				d.Commands[c]++
			}
		}
	}
	var lo, hi time.Time
	var workMs, thinkMs float64
	touched := map[string]*sessAcc{}
	_ = filepath.WalkDir(root, func(path string, e fs.DirEntry, err error) error {
		if err != nil || e.IsDir() || !strings.HasSuffix(path, ".jsonl") {
			return nil
		}
		f, err := os.Open(path)
		if err != nil {
			bad++
			return nil
		}
		defer f.Close()
		files++
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 1<<20), 256<<20)
		for sc.Scan() {
			var r tRec
			if json.Unmarshal(sc.Bytes(), &r) != nil || r.SessionID == "" {
				continue
			}
			if r.UUID != "" {
				if seenRec[r.UUID] { // forked and resumed sessions repeat earlier records
					continue
				}
				seenRec[r.UUID] = true
			}
			if r.Type == "pr-link" && r.PrNumber > 0 {
				prs[r.PrRepository+"#"+strconv.Itoa(r.PrNumber)+r.PrURL] = true
				continue
			}
			// Subagent work counts toward tokens, lines written, models and top tools; sessions, prompts and per-session tools stay main-thread only.
			if r.Type == "assistant" && (r.Message.ID == "" || !seenMsg[r.Message.ID]) {
				u := r.Message.Usage
				agg.OutTok += u.OutputTokens
				d.InTok += u.InputTokens + u.CacheRead + u.CacheCreation
				if m := r.Message.Model; strings.HasPrefix(m, "claude-") {
					m = clip(m, 48)
					if d.Usage[m] == nil {
						d.Usage[m] = &[5]int64{}
					}
					hour := min(u.CacheSplit.Hour, u.CacheCreation)
					c := d.Usage[m]
					c[0] += u.InputTokens
					c[1] += u.CacheCreation - hour
					c[2] += hour
					c[3] += u.CacheRead
					c[4] += u.OutputTokens
				}
				d.Searches += u.ServerToolUse.WebSearch
				if !r.IsSidechain && (r.Effort == "low" || r.Effort == "medium" || r.Effort == "high" || r.Effort == "xhigh" || r.Effort == "max") {
					d.Effort[r.Effort]++
				}
				seenMsg[r.Message.ID] = true
			}
			if r.Type == "user" && len(r.ToolUseResult) > 0 && r.ToolUseResult[0] == '{' {
				var er editResult
				if json.Unmarshal(r.ToolUseResult, &er) == nil {
					if er.Type == "create" && len(er.StructuredPatch) == 0 {
						d.Added += lineCount(er.Content)
						d.Files++
					}
					for _, h := range er.StructuredPatch {
						for _, l := range h.Lines {
							if strings.HasPrefix(l, "+") {
								d.Added++
							} else if strings.HasPrefix(l, "-") {
								d.Removed++
							}
						}
					}
				}
			}
			if r.IsSidechain {
				if r.AgentID != "" {
					agents[r.AgentID] = true
				}
				if r.Type == "assistant" {
					if m := r.Message.Model; m != "" && !strings.HasPrefix(m, "<") {
						agg.Models[clip(m, 32)]++
					}
					blocks, _ := contentBlocks(r.Message.Content)
					for _, b := range blocks {
						if b.Type == "tool_use" && b.Name != "SubagentHandback" { // the handback is plumbing, not work
							tool(b)
							d.SubTools++
						}
					}
				}
				continue
			}
			if r.Type == "system" && r.Subtype == "compact_boundary" {
				d.Compactions++
				continue
			}
			if r.PermissionMode == "plan" {
				planSess[r.SessionID] = true
			}
			if r.Type != "user" && r.Type != "assistant" {
				continue
			}
			t, err := time.Parse(time.RFC3339Nano, r.Timestamp)
			if err != nil {
				continue
			}
			if lo.IsZero() || t.Before(lo) {
				lo = t
			}
			if t.After(hi) {
				hi = t
			}
			s := get(r.SessionID)
			s.fromTranscript = true
			s.see(t)
			touched[r.SessionID] = s
			if a := app; a != "" {
				s.app = a
			} else if a := appOf(r.Entrypoint); a != "" && s.app == "" {
				s.app = a
			}
			if r.Cwd != "" {
				projects[r.Cwd] = true
			}
			blocks, text := contentBlocks(r.Message.Content)
			if r.Type == "user" {
				if r.IsMeta || r.IsCompactSummary {
					continue
				}
				for _, b := range blocks {
					switch b.Type {
					case "text":
						text += b.Text
					case "image":
						d.Images++
					}
				}
				if text != "" { // any new turn ends an autopilot run; only typed text counts as a prompt
					s.run = 0
				}
				switch {
				case strings.Contains(text, "[Request interrupted by user"):
					d.Interrupts++
				case text != "" && !strings.HasPrefix(text, "<"):
					s.prompts++
					s.endTurn(d, &workMs)
					s.turnStart, s.turnLast = t, t
				default:
					s.turnStep(t) // tool results belong to the turn
				}
				continue
			}
			s.turnStep(t)
			if m := r.Message.Model; m != "" && !strings.HasPrefix(m, "<") {
				agg.Models[clip(m, 32)]++
			}
			// A reply split across records repeats its thinking time on each, so count it once per message.
			if k := "think:" + r.Message.ID; r.ThinkingMs > 0 && r.ThinkingMs < 3600e3 && (r.Message.ID == "" || !seenMsg[k]) {
				thinkMs += r.ThinkingMs
				seenMsg[k] = true
			}
			for _, b := range blocks {
				if b.Type != "tool_use" {
					continue
				}
				tool(b)
				s.tools++
				s.run++
				d.Autopilot = max(d.Autopilot, s.run)
				switch b.Name {
				case "Agent", "Task":
					calls++
				case "ExitPlanMode":
					planSess[r.SessionID] = true
				}
			}
		}
		if sc.Err() != nil {
			bad++
		}
		return nil
	})
	for _, s := range touched {
		s.endTurn(d, &workMs)
	}
	d.Subagents += max(calls, len(agents))
	d.PlanMode += len(planSess)
	d.PRs += len(prs)
	d.WorkMins += int(workMs / 60e3)
	d.ThinkMins += int(thinkMs / 60e3)
	row.N, row.Status = files, "ok"
	if files == 0 && bad > 0 {
		row.Status = "error"
	}
	if lo.IsZero() {
		return row
	}
	row.From, row.To = day(lo), day(hi)
	if d.From == "" || row.From < d.From {
		d.From = row.From
	}
	if row.To > d.To {
		d.To = row.To
	}
	return row
}

// contentBlocks accepts a message content that is either a string or a list of blocks.
func contentBlocks(raw json.RawMessage) ([]tBlock, string) {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return nil, s
	}
	var bs []tBlock
	_ = json.Unmarshal(raw, &bs)
	return bs, ""
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

var digitRe = regexp.MustCompile(`\d`)

// toolLabel collapses MCP tool names to their server so private tool ids are not exported.
func toolLabel(n string) string {
	if strings.HasPrefix(n, "mcp__") {
		p := strings.Split(n, "__")
		server := "mcp"
		if len(p) > 2 {
			server = p[1]
		}
		low := strings.ToLower(server)
		if strings.Contains(low, "chrome") || strings.Contains(low, "browser") {
			return "Browser"
		}
		if len(server) > 20 || len(digitRe.FindAllString(server, -1)) > 4 {
			return "MCP"
		}
		return clip("MCP:"+server, 24)
	}
	if n == "" {
		return "?"
	}
	return clip(n, 24)
}

// Commands are reduced to a known program and, for a few, its subcommand; everything else is "other",
// so arguments (paths, hosts, secrets) can never reach a card.
var (
	subcmdTools = set("git go npm pnpm yarn bun docker kubectl cargo gh brew terraform pip pip3 uv poetry rtk swift helm aws gcloud wrangler vercel")
	plainTools  = set("ls cat grep rg find sed awk curl wget make python python3 node npx deno jq yq head tail echo cd mkdir rm cp mv chmod ln ssh scp rsync psql sqlite3 mysql redis-cli pytest tsc eslint prettier vim nano open touch wc sort uniq diff tar zip unzip ps kill pkill lsof sleep env which du df xargs tee date base64 openssl dig nslookup ping nc nmap whoami pwd file stat xxd hexdump strings shasum sha256sum md5 printf test sh bash zsh source export java javac mvn gradle ruby gem bundle php composer dotnet xcodebuild xcrun clang gcc ffmpeg sqlmap nuclei semgrep trivy gofmt golangci-lint ruff black mypy")
	subRe       = regexp.MustCompile(`^[a-z][a-z0-9-]{0,19}$`)
	splitRe     = regexp.MustCompile(`&&|\|\||[;|]`)
	quotedRe    = regexp.MustCompile(`'[^']*'|"(?:\\.|[^"\\])*"`)
	prefixes    = set("sudo time nohup command exec rtk ( {")
	assignRe    = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*=`)
)

func set(s string) map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(s) {
		m[w] = true
	}
	return m
}

// Only the first line is read (later lines are usually heredoc bodies), quotes are blanked before
// splitting, and "cd" is skipped because it only sets up the real command.
func commandNames(cmd string) []string {
	var out []string
	cmd, _, _ = strings.Cut(cmd, "\n")
	for _, seg := range splitRe.Split(quotedRe.ReplaceAllString(cmd, "Q"), -1) {
		f := strings.Fields(seg)
		for len(f) > 0 && (assignRe.MatchString(f[0]) || prefixes[f[0]]) {
			f = f[1:]
		}
		if len(f) == 0 || f[0] == "cd" {
			continue
		}
		name := strings.TrimLeft(filepath.Base(f[0]), "({")
		switch {
		case subcmdTools[name]:
			label := name
			for _, a := range f[1:] {
				if strings.HasPrefix(a, "-") {
					continue
				}
				if subRe.MatchString(a) {
					label += " " + a
				}
				break
			}
			out = append(out, label)
		case plainTools[name]:
			out = append(out, name)
		default:
			out = append(out, "other")
		}
	}
	return out
}

// maxConversations caps what a zip found in Downloads may make us decode; the header size can lie, so reads are capped too.
const maxConversations = 1 << 30

var conversationExportPart = regexp.MustCompile(`(?i)^conversations[-_][0-9]+\.(zip|json)$`)

// findExport returns the newest single-file claude.ai export. Numbered parts are
// selected together in the browser so the local watcher cannot import half a story.
func findExport(dir string) (string, covRow) {
	row := covRow{ID: "chats", Status: "missing"}
	matches, _ := filepath.Glob(filepath.Join(dir, "*.zip"))
	sort.Slice(matches, func(i, j int) bool { return modTime(matches[i]).After(modTime(matches[j])) })
	for _, p := range matches {
		if conversationExportPart.MatchString(filepath.Base(p)) {
			continue
		}
		zr, err := zip.OpenReader(p)
		if err != nil {
			continue
		}
		var conv *zip.File
		for _, f := range zr.File {
			name := filepath.Base(f.Name)
			if conversationExportPart.MatchString(name) {
				conv = nil
				break
			}
			if strings.EqualFold(name, "conversations.json") {
				conv = f
			}
		}
		if conv == nil || conv.UncompressedSize64 > maxConversations {
			zr.Close()
			continue
		}
		row = countConversations(conv)
		zr.Close()
		return p, row
	}
	return "", row
}

func modTime(p string) time.Time {
	if st, err := os.Stat(p); err == nil {
		return st.ModTime()
	}
	return time.Time{}
}

func countConversations(f *zip.File) covRow {
	row := covRow{ID: "chats", Status: "error"}
	rc, err := f.Open()
	if err != nil {
		return row
	}
	defer rc.Close()
	var convs []struct {
		CreatedAt string `json:"created_at"`
	}
	if json.NewDecoder(io.LimitReader(rc, maxConversations)).Decode(&convs) != nil {
		return row
	}
	for _, c := range convs {
		t, err := time.Parse(time.RFC3339Nano, c.CreatedAt)
		if err != nil {
			continue
		}
		if k := day(t); row.From == "" || k < row.From {
			row.From = k
		}
		if k := day(t); k > row.To {
			row.To = k
		}
	}
	row.N, row.Status = len(convs), "ok"
	return row
}
