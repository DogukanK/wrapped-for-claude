"use strict";
(() => {
const W = window.Wrapped, PRESET = window.W4C_PRESET || null, SERVER = !(PRESET && PRESET.noServer);
// Local mode: "wrapped local" trades a one-time launch code for a token in the fragment; sessionStorage keeps it per port.
const LOCAL = (() => {
  const m = /(?:^|[#&])local=([a-f0-9]{32})/.exec(location.hash);
  try { if (m) { sessionStorage.setItem("w4c-local", m[1]); history.replaceState(null, "", location.pathname); } return sessionStorage.getItem("w4c-local") || ""; } catch { return m ? m[1] : ""; }
})();
// Served by "wrapped local" (the server marks the page); its content is the public site, for the command to run again.
const LOCAL_SITE = (document.querySelector('meta[name="w4c-local"]') || {}).content;
const LOCKED = LOCAL_SITE !== undefined && !LOCAL; // a local tab that did not come through a link with the code
const api = (u, o = {}) => fetch(u, LOCAL ? { ...o, headers: { ...(o.headers || {}), "X-Token": LOCAL } } : o);
let PUBLIC_HOST = location.host;
const PEEK = SERVER && location.search === "?peek"; // the silent demo that plays inside the landing page's phone frame
let SITE = SERVER ? location.host : (PRESET && PRESET.site) || "Wrapped for Claude";

const telemetry = SERVER && !LOCAL && !PRESET && !PEEK && window.top === window &&
  document.querySelector('script[src="/analytics.js"][data-ph-key]');
const visitStarted = performance.now();
let phase = "landing", storyProgress = null;
function track(event, properties = {}, beacon = false) {
  if (!telemetry) return;
  const capture = window.wrappedCapture;
  if (capture) capture(event, properties, beacon);
  else if (!beacon) {
    const queue = window.wrappedEvents ||= [];
    if (queue.length < 30) queue.push([event, properties]);
  }
}
function setup(method, place = "setup") {
  phase = "setup";
  track("wrapped_setup_selected", { method, place });
}
if (telemetry) addEventListener("pagehide", () => {
  track("wrapped_visit_ended", { phase, elapsed_seconds: Math.round((performance.now() - visitStarted) / 1000), ...storyProgress }, true);
});

// ---------- i18n ----------
const T = {
  en: {
    hero_k: "Your data is processed on your device.",
    hero_h: "Your year with Claude, wrapped.",
    hero_p: "Find your busiest hour, your coding persona, and what a year with Claude looked like.",
    hero_sub: "Pure local JS · zero binary downloads · runs in ~1 second",
    start_wrap: "Make my Wrapped", sample_story: "Sample story", sh_link_summary: "Creates a public link to this card.",
    choose_source: "Choose where you use Claude", source_chats: "Claude chats",
    setup_code_title: "Open your Claude Code story",
    install_options: "Terminal and install options", choose_method: "Choose an install method",
    install_terminal_group: "Run in a terminal", install_claude_group: "Add to Claude Code",
    install_npx: "Node.js", install_unix: "macOS / Linux", install_windows: "PowerShell",
    install_plugin: "Plugin", install_skill: "/wrapped skill", install_skill_catalog: "Skills CLI",
    install_skill_file: "Skill file", install_mcp: "MCP",
    story_pause: "Pause story", story_resume: "Resume story", story_prev: "Previous slide", story_next: "Next slide", story_position: "{n} / {total}", story_sound: "Story sound", sh_customize: "Edit name and caption", sh_networks: "Share to a specific app", sh_image_options: "More image options",
    match_title: "Your Claude match", match_how: "How is this calculated?", match_explainer: "The score weighs your daily activity patterns, coding personas, mix of chats and Code, night activity, and total activity.", match_metrics: "Your year side by side",
    match_empty: "There are no activity totals to compare on these cards.", dismiss_compare: "Dismiss comparison",
    count: "{n} wraps published so far",
    ph_hi: "Hey, Product Hunters. Make yours today for the Launch Day badge.", ph_hi_after: "Hey, Product Hunters. Thanks for stopping by.",
    demo: "Watch the demo", copy: "Copy", copied: "Copied", go: "Watch my Wrapped",
    snd_on: "Sound on", snd_off: "Sound off",
    preset_h: "{name}'s {year}", preset_go: "Watch it", preset_own: "Or make your own below.", preset_site: "Make your own at {site}",
    path_cc_h: "Run in your terminal",
    path_cc_s: "Pure local JavaScript (Node 18+), no binary download. Paste it to open your Claude Code story right away.", see_code: "Read the code", copy_agent: "Copy for Claude Code",
    open_cli: "Open in Claude Code CLI", open_desk: "Open Claude Desktop",
    open_note: "In the app, choose a local Code session. Send the request and approve Run.",
    paste_hint: "Copy the request, paste it into Claude Code on this computer, and approve Run when asked.",
    paste_ready: "Copied. Paste into a local Claude Code session, press Enter, then approve Run.",
    setup_options: "Other ways to start", manual_copy: "Copy this request manually",
    setup_help: "Wrapped didn’t open?", report_issue: "Report a problem on GitHub",
    help_remote_title: "I’m using Claude in a browser or cloud session",
    help_history_title: "Claude Code couldn’t find my history",
    help_run_title: "The command failed or no browser opened",
    help_keep_title: "Only the last 30 days show tokens & API value",
    help_browser: "Using Claude in a browser or a cloud Code session? Open Claude Code on the computer where you usually code, or run the terminal command on that computer.",
    help_history: "No local history? Try the machine or user account you code with. For regular Claude conversations, use the chat export below.",
    help_approval: "Command denied, blocked, or unable to open the browser? Run the terminal command yourself from Terminal and install options. Press L if you need the story link.",
    help_keep: "Claude Code deletes transcripts older than 30 days by default. Run this once to keep 365 days in ~/.claude/settings.json:",
    path_mob_p: "Open this page on the computer where you use Claude Code.",
    embed_claude: "Add /wrapped inside Claude Code (skill, slash command, MCP or plugin)",
    alt_skill: "With the skills CLI (adds /wrapped in every project):",
    alt_skill_self: "Install /wrapped in your personal Claude Code skills.",
    alt_skill_curl: "Download the skill file with curl.",
    alt_mcp: "Add Wrapped as a local MCP server for Claude Code.",
    other_ways: "No Node? Homebrew, curl & PowerShell",
    alt_brew: "Homebrew on macOS or Linux (on Homebrew 7, run brew trust --formula dogukank/tap/wrapped-for-claude once):",
    alt_sh: "macOS / Linux, no Node needed:", alt_ps: "Windows PowerShell, no Node needed:", alt_cc: "In Claude Code, add the plugin, then type /wrapped:wrapped",
    send_pc: "Send to my computer", show_commands: "Show commands", send_subj: "Make your Wrapped for Claude on your computer", send_body: "Open this on the computer where you use Claude Code:",
    make_h: "Make yours", make_p: "Choose where you use Claude.",
    chat_only: "Make a Wrapped from Claude chats", chat_add: "Add Claude chats",
    chat_p: "Request an export from Claude. When the email arrives, add the conversations ZIP or JSON file here.", chat_btn: "Open Claude export settings",
    drop_h: "Drop your Claude export here", drop_p: "ZIP or JSON", drop_h_mob: "Choose ZIP or JSON",
    keep_note: "Remembered in this browser only.", forget: "Forget my data", forgot: "Forgotten.",
    half_cc: "Your Claude Code story is ready. Add chats anytime.", half_chat: "Your chat story is ready. Add Claude Code anytime.", add_btn: "Add",
    faq_h: "Questions", faq_link: "How is this calculated?",
    faq: [
      ["How is XP calculated?", "Every active day earns 40 + 15 × log₂(1 + chats) + 20 × log₂(1 + Claude Code sessions) + 5 × log₂(1 + tool calls) that day, at most 300, so steady use beats one huge day. Every day of your best streak adds 20. Every badge adds 100.\nThe total, rounded, is your XP."],
      ["How do levels work?", "Your level is 1 plus the whole part of √(XP ÷ 50). Level 2 starts at 50 XP, level 5 at 800, level 10 at 4,050, level 20 at 18,050.\nTitles: {v0} (1 to 4), {v1} (5 to 9), {v2} (10 to 19), {v3} (20 to 34), {v4} (35 and up)."],
      ["How is my class picked?", "Two measures put you in one cell of a 2×2.\nNight: more than half of your visits with a known time are between 20:00 and 06:00.\nDelegator: 4 or more tool calls per prompt in your Claude Code transcripts, or 10 or more subagents at one per ten prompts or more.\n{c0}: day, hands-on. {c1}: day, delegator. {c2}: night, hands-on. {c3}: night, delegator.\nWithout Claude Code you are {c4} or {c5}, by day or night."], ["What is the + after my class?", "A modifier, the first that fits:\n{m0}: a streak of 14 days or more.\n{m1}: a Claude Code session of 4 hours or more.\n{m2}: at least 10 visits, 40% or more of them on weekends.\n{m3}: more chats than Claude Code sessions."],
      ["What are the badges?", "There are {nb}:\n{badges}"],
      ["What counts as a visit, an active day, a streak?", "A visit is one chat or one Claude Code session, dated by when it started, in your device's time zone. An active day has at least one visit. A streak is active days in a row. “Past midnight” means between 00:00 and 05:00."],
      ["How is the match with a friend's card worked out?", "From the two cards only, in your browser: the shape of your 24 hours (45%), same persona (15%), your mix of chats and Claude Code (15%), how much of your activity is at night (10%) and how active you are overall (15%)."],
      ["Where do topics and the word of the year come from?", "Topics are guessed from keywords in each chat's title and the start of your first message. Your word of the year is the word you typed most, common words left out. Both are counted in your browser and can be off."],
      ["How is the API value worked out?", "Each reply in your Claude Code transcripts records its model and tokens. We price them at Anthropic's API list rates for that model: input, output, cache reads, and cache writes (1.25× input for 5 minutes, 2× for an hour). Chats on claude.ai are not counted. It is what the same tokens would cost on the API, not what you paid."],
      ["Why do some cards only cover the last month?", "Claude Code deletes its session transcripts after 30 days by default (the cleanupPeriodDays setting). Tokens, models, API value, lines changed, pull requests, commands and subagents only live in those transcripts, so those cards show the dates they cover.\nYour prompt history and daily totals are kept, so sessions, prompts, streaks and active days still cover the whole year. Hours for months without transcripts are estimated from when you sent prompts.\nTo keep everything next year, add \"cleanupPeriodDays\": 365 to ~/.claude/settings.json. It only keeps what is still on disk."],
      ["Which year do I get?", "This year if you have any activity in it, otherwise your latest year with data."],
      ["What does “more active than X%” compare?", "Only cards that people chose to publish, ranked by chats plus sessions. It shows once 50 cards exist."]
    ],
    priv_h: "What leaves your device",
    priv_p: "With the command, a small program reads your data on your computer and opens this page with the totals after the “#” in the address, a part browsers never send to a server; nothing is uploaded. (Prefer the page itself served from your computer? Add --offline.) Files you add on this page are read in this browser and never uploaded either. What you add is remembered on this device until you press “Forget my data”. Only link sharing publishes a standard card: your display name, badges and totals. Open the private manage link to keep access from this browser.",
    made_by: "Made by", privacy: "Privacy", foot: "A fan project. Not affiliated with or endorsed by Anthropic or Spotify. Claude is a trademark of Anthropic.",
    src_chat: "Chats", src_code: "Claude Code", n_chats: "{n} chats", n_sessions: "{n} sessions", n_days: "{n} days", n_msgs: "{n} messages", n_words: "{n} words",
    reading: "Reading {f}…", unzip: "Unzipping… {p}%",
    export_manifest: "Download your chats", export_parts: "Claude packs your chats into a ZIP. Download it while signed in to Claude, then add it here.", export_add: "Add the ZIP", export_no_parts: "This manifest has no Claude conversation download links.",
    range_h: "Data coverage", range_cc: "Claude Code activity", range_details: "Detailed Code sessions", range_chat: "Claude chats", range_no_details: "No detailed sessions found", range_keep: "Keep 365 days next time:",
    e_zip: "No conversations.json found in that zip.", e_json: "That file is not valid JSON.", e_unknown: "Could not recognise {f}.", e_empty: "No chats or sessions found in those files.",
    e_link: "That link is damaged. Run the command again.", e_old: "This browser cannot open that link. Update it, or run the command with --offline.",
    seal: "Wrapped for Claude · {year}",
    s_intro_k: "{name}, ready?", s_intro_h: "Your {year} with Claude.", s_intro_s: "Tap to continue · hold to pause", hey: "Hey",
    s_total_k: "This year you came to Claude", times: "times",
    s_cal_k: "Your calendar", s_cal_h: "{month} was your peak.", gap: "Longest break: {n} days",
    s_busy_k: "Your busiest day", busy_code: "{n} sessions that day", busy_chat: "{n} chats that day", busy_mix: "{n} chats and sessions that day", streak: "Best streak: {n} days", session: "Claude Code session", untitled: "Untitled chat",
    s_clock_k: "Your hours", s_clock_h: "{dow}s, around {h}:00.", s_clock_peak: "peak hours", night: "Past midnight ×{n}", latest: "Latest: {t}", nonight: "Never past midnight",
    s_cat_k: "What you talked about",
    s_long_k: "Your longest chat", msgs_u: "messages",
    s_words_k: "Your word of the year",
    s_man_k: "Your manners", man_thanks: "thank you", man_please: "please", man_fix: "“that's wrong”", man_v1: "Polite. Claude noticed.", man_v2: "Tough crowd.", man_v3: "Firm but fair.",
    s_cc_k: "Claude Code", s_cc_h: "{n} sessions in the terminal.", cc_prompts: "prompts", cc_tools: "tool calls", cc_tok: "output tokens", cc_hours: "active hours", cc_lev: "tool calls per prompt", cc_sub: "+{n} more by subagents",
    s_wild_k: "Your wildest session", wild_m: "{m} minutes", wild_s: "one every {s}s",
    s_badges_k: "Badges", s_badges_h: "{n} of {total} badges.", locked: "Still locked", no_badges: "No badges yet. There is always next year.",
    s_persona_k: "Your Claude persona", lvl_line: "Level {n} · {title} · {xp} XP",
    st_chats: "Chats", st_sessions: "Sessions", st_days: "Active days", st_streak: "Best streak", st_tools: "Tool calls", st_level: "Level", level: "Level {n}", days_n: "{n}d",
    deck_prev: "Previous card", deck_next: "Next card", cv_top: "Top 5", cv_receipt: "Receipt", cv_term: "Terminal", cv_holo: "Holo", cv_grid: "Year grid", deck_hint: "Swipe or use the arrows to pick a card", deck_of: "{i} of {n}",
    cv_top_k: "My top tools", cv_cmd_k: "My top commands", cv_grid_k: "My year in squares", cv_grid_s: "{n} active days · best streak {s}", cv_term_k: "my year in the terminal",
    rc_title: "ONE YEAR WITH CLAUDE", rc_order: "Order #{n}", rc_hours: "hours together", rc_lines: "lines written", rc_tok: "tokens read", rc_prs: "pull requests", rc_streak: "best streak (days)", rc_total: "LEVEL", rc_thanks: "Thank you for building with Claude", rc_paid: "PAID IN PROMPTS",
    holo_hp: "LVL", holo_moves: "Signature moves", holo_r: ["Common", "Uncommon", "Rare", "Epic", "Legendary"], holo_weak: "Weakness", holo_weak_v: "a full context window",
    x_top: "My {year} with Claude: my top tool was {tool}. Make yours. Your chats stay on your device:", x_receipt: "My {year} with Claude, itemised. Make yours. Your chats stay on your device:", x_receipt_cost: "My {year} with Claude, itemised: {cost} in API tokens. Make yours. Your chats stay on your device:", x_term: "$ claude --wrapped {year}. Make yours. Your chats stay on your device:", x_term_cost: "$ claude --wrapped {year} ({cost} in API tokens). Make yours. Your chats stay on your device:",
    x_holo: "Pulled a {r} card: {persona}, level {n}. Make yours. Your chats stay on your device:", x_grid: "My {year} with Claude: {n} active days. Make yours. Your chats stay on your device:",
    sh_open: "Share", sh_title: "Share your card", fmt_post: "Post · 4:5", fmt_story: "Story · 9:16", sh_caption: "Caption", sh_copycap: "Copy caption", sh_img_h: "Post the image", sh_link_h: "Post with a link",
    sh_link_note: "The link previews your standard card with its display name, totals and badges.", sh_link_clip: "If your browser allows it, the selected image is also copied so you can paste it in the composer.", sh_copyimg: "Copy image", sh_imgcopied: "Image copied. Paste it into your post.", sh_image_fail: "Could not prepare or copy the image.",
    sh_ig: "Instagram Story", sh_ig_tip: "Story image saved and caption copied. Open Instagram, add the image to your story and paste the caption.", sh_saved: "Saved to your downloads.", sh_working: "Publishing your card…",
    sh_manage: "Keep access to delete this link", sh_popup: "Your browser blocked the new tab. Allow pop-ups or copy the link.", sh_open_net: "Open {net}", sh_live: "Your card is live", sh_readme: "Copy for GitHub README", sh_readme_tip: "Paste it into your GitHub profile README to show your card there.", sh_cmp_h: "Compare with a friend", sh_more: "Share image…", sh_link_native: "On this phone your image, caption and link go out together.", sh_pick: "Pick {net} in the menu to post your card.", sh_tap_again: "Your link is ready. Tap {net} again to share.", sh_post_saved: "Image saved. Attach it to your post.", sh_private: "Image only. Nothing is uploaded.",
    st_story_k: "My {year} with Claude", st_story_cta: "Make yours at {site}",
    s_apps_k: "Where you ran Claude Code", s_apps_h: "{k} places, {n} sessions.", s_apps_h1: "All in {app}.", app: { c: "Terminal", d: "Desktop app", w: "Cowork", i: "IDE", s: "SDK & automations" },
    launches: "Launched {n} times", sides: "{n} side sessions", app_turns: "{n} turns in the app",
    s_work_k: "While you waited", work_u: "hours of Claude working on your turns", think: "Thought for {n} h", longest_turn: "Longest turn: {n} min", effort_top: "Mostly {e} effort", tok_read: "{n} tokens read",
    s_cost_k: "On the API, that would be", cost_u: "for your Claude Code tokens at list price", cost_note: "An estimate from your transcripts. Your plan may have cost much less.", rc_cost: "API value",
    s_lines_k: "Lines of code", lines_u: "lines added with Claude", lines_rm: "{n} removed", files_new: "{n} new files", n_prs: "{n} pull requests", n_images: "{n} screenshots shown", n_searches: "{n} web searches",
    s_kit_k: "Your toolkit", kit_skills: "different skills", kit_runs: "skill runs", kit_plugins: "plugins used", kit_routines: "scheduled tasks", kit_queued: "prompts queued while Claude worked", buddy: "Your buddy {name} hatched {d}",
    cv_class: "Class", cv_clock: "Clock", cv_streak: "Streak", cv_pick: "Pick a card",
    cv_night: "Most of my hours are after dark.", cv_day: "Most of my hours are in daylight.", cv_kicker: "My class this year", cv_hours_k: "My 24 hours", cv_streak_k: "My longest streak", cv_streak_u: "days in a row", cv_days: "{n} active days", cv_badges: "{n} badges",
    c_peak: "peak hour", c_made: "Make yours", c_level: "Level {n} · {title}",
    l_chats: "chats", l_sess: "Claude Code sessions", l_tools: "tool calls", l_msgs: "messages", l_days: "active days", l_prompts: "prompts",
    hl_wild: "{n} tool calls in one {m}-minute session", hl_night: "Up past midnight {n} times", hl_streak: "{n} days in a row", hl_long: "One chat ran {n} messages", hl_lev: "{n} tool calls per prompt", hl_words: "{n} words typed", hl_thanks: "Said thanks {n} times", hl_busy: "{n} visits in a single day", hl_days: "{n} active days", hl_peak: "Most active around {h}:00",
    card_alt: "{name}, {persona}: {a}, {b}, {c}.",
    sh_name: "Name on your card (optional)", sh_make: "Create share link", sh_note: "Publishes this card, your badges and your totals (chats, sessions, tool calls, active days, best streak). Nothing else. Delete it any time.", sh_img: "Save image", sh_native: "Share…", sh_again: "Watch again", sh_x: "Post on X", sh_reddit: "Post on Reddit", sh_copy: "Copy link", sh_del: "Delete link", sh_deleted: "Link deleted.", sh_fail: "Could not create the link. Try again later.", sh_rate: "Too many links from this network. Try again in an hour.",
    img_hint: "Press and hold the image to save it.", close: "Close",
    pct: "More active than {p}% of {n} published wraps.", cls_pct: "{p}% of published cards are {c}.",
    cmp_ph: "Paste a friend's Wrapped link", cmp_btn: "Compare", cmp_bad: "That doesn't look like a Wrapped link.",
    x_text: "My {year} with Claude: {a} · {b} · “{persona}”. Make yours. Your chats stay on your device:",
    x_text_cost: "My {year} with Claude: {cost} in API tokens · {a} · “{persona}”. Make yours. Your chats stay on your device:",
    x_clock_n: "My {year} with Claude: busiest at {h}:00, mostly after dark. Make yours. Your chats stay on your device:",
    x_clock_d: "My {year} with Claude: busiest at {h}:00, mostly in daylight. Make yours. Your chats stay on your device:",
    x_streak: "My {year} with Claude: {n} days in a row. Make yours. Your chats stay on your device:",
    v_h: "{name}'s {year} with Claude", v_cta: "Make your own", v_cta_cmp: "Make yours & compare with {name}", v_p: "Runs on your computer. Your chats never leave it.", v_404: "This wrap does not exist any more.",
    tw_h: "You and {name}", tw_pct: "{p}% match", tw: ["Claude twins.", "Close relatives.", "Distant cousins.", "Opposites."],
    tw_none: "Make yours below and come right back — you'll see your match score and a head-to-head VS card automatically.", tw_tip: "Friends who open it see how closely they match you.", vs_you: "You",
    foe_banner: "Comparing with {name}: make yours below and your match appears at the end.", foe_btn: "Compare & get VS card ↗",
    vs_save: "Save VS card", vs_copy: "Copy VS card", vs_copied: "VS card copied. Paste it into your reply.", vs_saved: "VS card saved to your downloads.",
    anon: "Someone",
    hero_k_local: "Your data is processed on this computer.",
    welcome_k: "Welcome back", welcome_h_cc: "Your Claude Code chapter is saved in this browser.", welcome_p_cc: "Got the export email from claude.ai? Add the conversation ZIP files or the manifest JSON here.",
    welcome_h_chat: "Your chats are saved in this browser.", welcome_p_chat: "Watch your chat story or add Claude Code later.", welcome_h_all: "Your Wrapped is saved in this browser.", welcome_p_all: "Both chapters are in. Watch it again or share your card.",
    welcome_play: "Watch my Wrapped", welcome_add_chats: "Add my chats", welcome_add_code: "Add Claude Code",
    add_chats_btn: "Add your claude.ai chats: up to 6 more slides", add_code_btn: "Add Claude Code: up to 8 more slides",
    e_gone: "That link has expired. Short links last a day: run the command again for a new one.", e_crypto: "This browser can't open that link. Try an up-to-date browser.",
    lock_h: "Open your Wrapped from the terminal",
    lock_p: "Your data never leaves this computer, so this page opens only through the link in the terminal window where wrapped is running. It looks like this:",
    lock_tab: "You can open that link as often as you like, in any browser on this computer. Or press Enter in that window to open a new tab.",
    lock_rerun: "Closed that window? Run the command again:",
    cov_h: "Found on this machine", cov_wait: "add your export to include chats", cov_missing: "not found", cov_error: "couldn't read", cov_skipped: "not covered yet", cov_since: "first used {d}", cov_old: "Claude Code deletes transcripts after 30 days by default, so tokens, models, diffs and other detailed numbers cover {from} – {to}. Earlier months come from your prompts and daily totals. To keep a full year next time, set \"cleanupPeriodDays\": 365 in ~/.claude/settings.json.",
    cov: { stats: "Claude Code daily totals", history: "Claude Code prompts", transcripts: "Claude Code transcripts", config: "Claude Code counters", desktop: "Claude app: Code sessions", cowork: "Claude app: Cowork tasks", chats: "claude.ai chats", web: "Claude Code on the web" },
    u_stats: "days", u_history: "prompts", u_transcripts: "files", u_config: "launches", u_desktop: "sessions", u_chats: "chats", u_cowork: "tasks",
    s_hours_k: "This year you spent about", hours_u: "hours with Claude", est: "Estimated from active time.", since: "With Claude since {d}",
    lark: "Lark: mornings are yours", owl: "Owl: you come alive at night", wkday: "Weekday person", wkend: "Weekend person",
    s_auto_k: "Your autopilot record", auto_u: "tool calls in a row without you",
    s_cmd_k: "Your terminal", s_cmd_h: "You ran {cmd} {n} times.",
    s_hab_k: "Your habits", hab_sub: "subagents launched", hab_plan: "plan mode sessions", hab_esc: "times you stopped Claude", hab_comp: "context compactions",
    s_ends_k: "Bookends", ends_first: "First chat of {year}", ends_late: "Latest-night chat",
    s_ratio_k: "Between the two of you", s_ratio_h: "Claude wrote {x}× more than you.", ratio_you: "Your words: {n}", ratio_ai: "Claude's words: {n}", artifacts: "{n} artifacts made",
    s_wait_k: "Your chats", s_wait_h: "Waiting for your export.", s_wait_p: "Request it on claude.ai under Settings, Privacy, Export data. Open the link in your email and add the export on the Wrapped page.", s_wait_ok: "Your chats just arrived.", s_wait_go: "Play the chats chapter",
    src_cc_p: "Claude Code", src_app: "Source: Claude Code and Claude app counters, all time", src_year: "Source: {s} · {year}", src_tr: "Source: Claude Code transcripts · {from} to {to}", src_chats: "Source: claude.ai export · {year}",
    s_class_k: "Your developer class", q_day: "Daytime", q_night: "Night", q_hands: "Hands-on", q_del: "Delegator",
    mods: { weekend_warrior: "Weekend Warrior", streak_keeper: "Streak Keeper", marathoner: "Marathoner", rubber_ducker: "Rubber Ducker" },
    lv: ["Newcomer", "Regular", "Power User", "Operator", "Legend"],
    cats: { code: "Code & projects", sec: "Security", pc: "Hardware & setup", write: "Writing", life: "Life & plans", learn: "Learning", data: "Data & analysis", hello: "Just saying hi", other: "Everything else" },
    personas: {
      pair_programmer: ["Pair Programmer", "Daytime, hands on the keyboard, Claude at your side."],
      daylight_commander: ["Daylight Commander", "Office hours, and Claude does the typing."],
      midnight_tinkerer: ["Midnight Tinkerer", "Late nights, small steps, every change checked."],
      night_shift_architect: ["Night Shift Architect", "While others sleep, your agents build."],
      day_conversationalist: ["Daytime Conversationalist", "You think out loud with Claude, in daylight."],
      night_conversationalist: ["Night Conversationalist", "Your best conversations happen after dark."],
      night_owl: ["Night Owl", "Your best ideas arrive after midnight."],
      orchestrator: ["The Orchestrator", "You do not type code. You direct it."],
      marathoner: ["Marathon Runner", "Once you are in, you do not leave until it is done."],
      sniper: ["One-Line Sniper", "Short messages, exact asks. Not a word wasted."],
      streaker: ["Streak Machine", "Not a tool for you. A habit."],
      polymath: ["The Polymath", "Code at ten, recipes at noon, contract law at midnight."],
      weekend_warrior: ["Weekend Warrior", "Saturday comes and the side projects wake up."],
      day_architect: ["Daylight Architect", "Working hours, steady rhythm, like a good colleague."]
    },
    badges: {
      three_am: ["3AM", "3 a.m. Club", "Active at 3 in the morning"], night_owl: ["00H", "Night Shift", "10+ visits after midnight"], early_bird: ["6AM", "Early Bird", "10+ visits before 8 a.m."],
      streak7: ["7D", "Week Streak", "7 days in a row"], streak30: ["30D", "Month Streak", "30 days in a row"], centurion: ["100", "Centurion", "100+ chats"],
      k_club: ["1K", "1K Club", "1,000+ messages"], novelist: ["50K", "Novelist", "50,000+ words written"], marathon: ["∞", "Marathon", "One chat with 100+ messages"],
      weekender: ["S+S", "Weekender", "30%+ on weekends"], all_year: ["12", "All Year", "Active in all 12 months"], terminal_native: [">_", "Terminal Native", "20+ Claude Code sessions"],
      toolsmith: ["TOOL", "Toolsmith", "1,000+ tool calls"], bash_main: ["$", "Bash Main", "Bash is your top tool"], browser_pilot: ["WWW", "Browser Pilot", "Browser is your top tool"],
      multi_model: ["×3", "Model Hopper", "Worked with 3+ models"], million_tokens: ["1M", "Million Tokens", "1M+ output tokens"], full_stack: ["A+B", "Full Stack", "Both chat and Claude Code"],
      shipper: ["PR", "Shipper", "10+ pull requests from Claude Code"], line_machine: ["10K", "Line Machine", "10,000+ lines added"], deep_thinker: ["10H", "Deep Thinker", "Claude thought for 10+ hours"],
      billion_club: ["1B", "Billion Club", "1B+ tokens read"], everywhere: ["3×", "Everywhere", "Claude Code in 3+ places"], skill_collector: ["SK", "Skill Collector", "10+ different skills"], automator: ["CRON", "Automator", "3+ scheduled tasks"],
      launch_day: ["PH", "Launch Day", "Made on Product Hunt launch day, Dec 12"]
    },
    mon: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    monl: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    dows: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  },
  tr: {
    hero_k: "Verilerin cihazında işlenir.",
    hero_h: "Claude'la geçen yılın, paketlendi.",
    hero_p: "En yoğun saatini, kodlama tarzını ve Claude’la geçen yılının nasıl göründüğünü keşfet.",
    hero_sub: "Saf yerel JS · sıfır binary indirme · ~1 saniyede açılır",
    start_wrap: "Wrapped’imi çıkar", sample_story: "Örnek hikâye", sh_link_summary: "Bu kart için herkese açık bir bağlantı oluşturur.",
    choose_source: "Claude’u nerede kullanıyorsun?", source_chats: "Claude sohbetleri",
    setup_code_title: "Claude Code hikâyeni aç",
    install_options: "Terminal ve kurulum seçenekleri", choose_method: "Kurulum yöntemi seç",
    install_terminal_group: "Terminalde çalıştır", install_claude_group: "Claude Code’a ekle",
    install_npx: "Node.js", install_unix: "macOS / Linux", install_windows: "PowerShell",
    install_plugin: "Eklenti", install_skill: "/wrapped skill", install_skill_catalog: "Skills CLI",
    install_skill_file: "Skill dosyası", install_mcp: "MCP",
    story_pause: "Hikâyeyi duraklat", story_resume: "Hikâyeye devam et", story_prev: "Önceki slayt", story_next: "Sonraki slayt", story_position: "{n} / {total}", story_sound: "Hikâye sesi", sh_customize: "İsmi ve açıklamayı düzenle", sh_networks: "Bir uygulamada paylaş", sh_image_options: "Diğer görsel seçenekleri",
    match_title: "Claude uyumunuz", match_how: "Uyum nasıl hesaplanır?", match_explainer: "Puanı gün içindeki kullanım düzeniniz, kodlama tarzınız, sohbet ve Code dağılımınız, gece kullanımınız ve toplam etkinliğiniz belirler.", match_metrics: "Yılınız yan yana",
    match_empty: "Bu kartlarda karşılaştırılabilir kullanım toplamı yok.", dismiss_compare: "Karşılaştırmayı kapat",
    count: "Şimdiye kadar {n} wrapped yayınlandı",
    ph_hi: "Selam Product Hunter. Bugün yaparsan Launch Day rozeti senin.", ph_hi_after: "Selam Product Hunter. Uğradığın için teşekkürler.",
    demo: "Demoyu izle", copy: "Kopyala", copied: "Kopyalandı", go: "Wrapped'imi izle",
    snd_on: "Ses açık", snd_off: "Ses kapalı",
    preset_h: "{name}: {year}", preset_go: "İzle", preset_own: "Ya da aşağıdan kendininkini çıkar.", preset_site: "Seninkini {site} adresinde çıkar",
    path_cc_h: "Terminalde çalıştır",
    path_cc_s: "Saf yerel JavaScript (Node 18+), binary indirme yok. Yapıştır, Claude Code hikâyen hemen açılsın.", see_code: "Kodu incele", copy_agent: "Claude Code’a kopyala",
    open_cli: "Claude Code CLI’da aç", open_desk: "Claude Desktop’ı aç",
    open_note: "Uygulamada yerel bir Code oturumu seç. İsteği gönder ve çalıştırmaya izin ver.",
    paste_hint: "İsteği kopyala, bu bilgisayardaki Claude Code’a yapıştır ve sorulduğunda çalıştırmaya izin ver.",
    paste_ready: "Kopyalandı. Yerel Claude Code oturumuna yapıştır, Enter’a bas ve çalıştırmaya izin ver.",
    setup_options: "Diğer başlama yolları", manual_copy: "Bu isteği elle kopyala",
    setup_help: "Wrapped açılmadı mı?", report_issue: "GitHub’da sorun bildir",
    help_remote_title: "Claude’u tarayıcıda veya bulutta kullanıyorum",
    help_history_title: "Claude Code geçmişimi bulamadı",
    help_run_title: "Komut çalışmadı veya tarayıcı açılmadı",
    help_keep_title: "Token ve API değeri neden sadece son 30 günü kapsıyor?",
    help_browser: "Claude’u tarayıcıda veya bulutta mı kullanıyorsun? Genelde kod yazdığın bilgisayarda Claude Code’u aç veya terminal komutunu orada çalıştır.",
    help_history: "Yerel geçmiş bulunamadıysa kod yazdığın bilgisayarı veya kullanıcı hesabını dene. Normal Claude sohbetleri için aşağıdaki sohbet aktarımını kullan.",
    help_approval: "Komut engellendiyse veya tarayıcı açılmadıysa Terminal ve kurulum seçeneklerinden komutu kendin çalıştır. Hikâye bağlantısı için L tuşuna bas.",
    help_keep: "Claude Code oturum kayıtlarını varsayılan olarak 30 gün sonra siler. ~/.claude/settings.json içinde 365 gün tutmak için bunu bir kez çalıştır:",
    path_mob_p: "Bu sayfayı Claude Code kullandığın bilgisayarda aç.",
    embed_claude: "Claude Code içine /wrapped ekle (skill, slash komutu, MCP veya plugin)",
    alt_skill: "skills CLI ile (her projede /wrapped açar):",
    alt_skill_self: "Kişisel Claude Code skill’lerine /wrapped komutunu ekle.",
    alt_skill_curl: "Skill dosyasını curl ile indir.",
    alt_mcp: "Wrapped’ı Claude Code’a yerel MCP sunucusu olarak ekle.",
    other_ways: "Node yok mu? Homebrew, curl ve PowerShell",
    alt_brew: "macOS veya Linux’ta Homebrew (Homebrew 7’de bir kez brew trust --formula dogukank/tap/wrapped-for-claude çalıştır):",
    alt_sh: "macOS / Linux, Node gerekmez:", alt_ps: "Windows PowerShell, Node gerekmez:", alt_cc: "Claude Code’da plugin’i ekle, sonra /wrapped:wrapped yaz",
    send_pc: "Bilgisayarıma gönder", show_commands: "Komutları göster", send_subj: "Wrapped for Claude’u bilgisayarında çıkar", send_body: "Bu bağlantıyı Claude Code kullandığın bilgisayarda aç:",
    make_h: "Seninkini çıkar", make_p: "Claude’u nerede kullanıyorsun?",
    chat_only: "Claude sohbetlerinden Wrapped çıkar", chat_add: "Claude sohbetlerini ekle",
    chat_p: "Claude’dan verilerini dışa aktarmasını iste. E-posta geldiğinde konuşma ZIP veya JSON dosyanı burada ekle.", chat_btn: "Claude export ayarlarını aç",
    drop_h: "Claude export’unu buraya bırak", drop_p: "ZIP veya JSON", drop_h_mob: "ZIP veya JSON seç",
    keep_note: "Sadece bu tarayıcıda hatırlanıyor.", forget: "Verilerimi unut", forgot: "Unutuldu.",
    half_cc: "Claude Code hikâyen hazır. Sohbetlerini istediğin zaman ekleyebilirsin.", half_chat: "Sohbet hikâyen hazır. Claude Code’u istediğin zaman ekleyebilirsin.", add_btn: "Ekle",
    faq_h: "Sorular", faq_link: "Nasıl hesaplanıyor?",
    faq: [
      ["XP nasıl hesaplanıyor?", "Her aktif gün o günkü 40 + 15 × log₂(1 + sohbet) + 20 × log₂(1 + Claude Code oturumu) + 5 × log₂(1 + tool çağrısı) kadar XP kazandırır, en fazla 300; yani düzenli kullanım tek büyük günden iyidir. En uzun serinin her günü 20 ekler. Her rozet 100 ekler.\nYuvarlanmış toplamı XP'in."],
      ["Seviyeler nasıl işliyor?", "Seviyen: 1 artı √(XP ÷ 50) sayısının tam kısmı. Seviye 2 50 XP'de, seviye 5 800'de, seviye 10 4.050'de, seviye 20 18.050'de başlar.\nUnvanlar: {v0} (1-4), {v1} (5-9), {v2} (10-19), {v3} (20-34), {v4} (35 ve üstü)."],
      ["Sınıfım nasıl seçiliyor?", "İki ölçü seni 2×2'lik tablonun bir hücresine koyar.\nGece: saati bilinen ziyaretlerinin yarısından fazlası 20:00 ile 06:00 arasında.\nDevreden: Claude Code oturum kayıtlarında prompt başına 4 ya da daha fazla tool çağrısı, ya da on prompt başına en az bir olmak üzere 10 ya da daha fazla alt ajan.\n{c0}: gündüz, elle. {c1}: gündüz, devreden. {c2}: gece, elle. {c3}: gece, devreden.\nClaude Code yoksa gündüz ya da gece olmana göre {c4} ya da {c5} olursun."], ["Sınıfımdan sonraki + ne?", "Bir ek, uyan ilki:\n{m0}: 14 gün ya da daha uzun seri.\n{m1}: 4 saat ya da daha uzun bir Claude Code oturumu.\n{m2}: en az 10 ziyaret ve %40'ı ya da fazlası hafta sonu.\n{m3}: Claude Code oturumundan fazla sohbet."],
      ["Rozetler neler?", "{nb} rozet var:\n{badges}"],
      ["Ziyaret, aktif gün, seri ne demek?", "Ziyaret: bir sohbet ya da bir Claude Code oturumu. Başladığı ana göre, cihazının saat diliminde sayılır. Aktif gün: en az bir ziyaret olan gün. Seri: üst üste aktif günler. “Gece yarısından sonra”: 00:00 ile 05:00 arası."],
      ["Arkadaşımın kartıyla uyum nasıl hesaplanıyor?", "Yalnızca iki karttan, tarayıcında: 24 saatinin şekli (%45), aynı kişilik (%15), sohbet ve Claude Code dengen (%15), aktivitenin ne kadarı gece (%10) ve genel olarak ne kadar aktif olduğun (%15)."],
      ["Konular ve yılın kelimesi nereden geliyor?", "Konular, her sohbetin başlığındaki ve ilk mesajının başındaki anahtar kelimelerden tahmin edilir. Yılın kelimesi en çok yazdığın kelimedir; sık kullanılan kelimeler sayılmaz. İkisi de tarayıcında sayılır, yanılabilir."],
      ["API değeri nasıl hesaplanıyor?", "Claude Code kayıtlarındaki her yanıt, modelini ve token sayılarını yazar. Bunları o modelin Anthropic API liste fiyatıyla çarpıyoruz: girdi, çıktı, önbellekten okuma ve önbelleğe yazma (5 dakikalık için girdinin 1,25 katı, 1 saatlik için 2 katı). claude.ai sohbetleri sayılmaz. Bu, aynı token’ların API’de tutacağı bedel; senin ödediğin tutar değil."],
      ["Neden bazı kartlar sadece son ayı kapsıyor?", "Claude Code oturum kayıtlarını varsayılan olarak 30 gün sonra siler (cleanupPeriodDays ayarı). Token, model, API değeri, değişen satırlar, pull request, komut ve alt ajan sayıları sadece bu kayıtlarda tutulur. Bu yüzden o kartlar kapsadıkları tarihleri gösterir.\nPrompt geçmişin ve günlük toplamlar silinmez. Oturum, prompt, seri ve aktif gün sayıları yılın tamamını kapsar. Kaydı olmayan ayların saatleri, prompt gönderdiğin zamanlardan tahmin edilir.\nGelecek yıl her şey kalsın istersen ~/.claude/settings.json dosyasına \"cleanupPeriodDays\": 365 ekle. Sadece diskte hâlâ duran kayıtları korur."],
      ["Hangi yılı görüyorum?", "Bu yıl aktiviten varsa bu yılı, yoksa verisi olan en son yılı."],
      ["“%X kadarını geride bıraktın” neyi karşılaştırıyor?", "Yalnızca insanların yayınlamayı seçtiği kartları, sohbet artı oturum sayısına göre. 50 kart yayınlanınca görünür."]
    ],
    priv_h: "Cihazından ne çıkıyor",
    priv_p: "Komutla, küçük bir program verilerini bilgisayarında okur ve bu sayfayı toplamlar adresteki “#” işaretinin ardında olacak şekilde açar; tarayıcılar bu kısmı hiçbir sunucuya göndermez, hiçbir şey yüklenmez. (Sayfanın da bilgisayarından açılmasını istersen --offline ekle.) Bu sayfaya eklediğin dosyalar da bu tarayıcıda okunur, hiçbir yere yüklenmez. Eklediklerin, “Verilerimi unut”a basana kadar bu cihazda hatırlanır. Linkle paylaşmak standart kartını, görünen adını, rozetlerini ve toplamlarını yayınlar. Daha sonra silmek için özel yönetim linkini bu tarayıcıda aç.",
    made_by: "Yapan:", privacy: "Gizlilik", foot: "Bir hayran projesi. Anthropic ya da Spotify ile bağlantılı değildir, onlar tarafından desteklenmez. Claude, Anthropic'in markasıdır.",
    src_chat: "Sohbetler", src_code: "Claude Code", n_chats: "{n} sohbet", n_sessions: "{n} oturum", n_days: "{n} gün", n_msgs: "{n} mesaj", n_words: "{n} kelime",
    reading: "{f} okunuyor…", unzip: "Zip açılıyor… %{p}",
    export_manifest: "Sohbetlerini indir", export_parts: "Claude sohbetlerini bir ZIP’e koyuyor. Claude hesabın açıkken indir, sonra buraya ekle.", export_add: "ZIP’i ekle", export_no_parts: "Bu manifestte Claude sohbetlerini indirmek için bağlantı bulunamadı.",
    range_h: "Veri kapsamı", range_cc: "Claude Code aktivitesi", range_details: "Ayrıntılı Code oturumları", range_chat: "Claude sohbetleri", range_no_details: "Ayrıntılı oturum bulunamadı", range_keep: "Gelecek sefer 365 gün sakla:",
    e_zip: "Bu zip'te conversations.json yok.", e_json: "Bu dosya geçerli bir JSON değil.", e_unknown: "{f} tanınamadı.", e_empty: "Bu dosyalarda sohbet ya da oturum bulunamadı.",
    e_link: "Bu link bozuk. Komutu yeniden çalıştır.", e_old: "Bu tarayıcı o linki açamıyor. Tarayıcını güncelle ya da komutu --offline ile çalıştır.",
    seal: "Wrapped for Claude · {year}",
    s_intro_k: "{name}, hazır mısın?", s_intro_h: "Claude'la bir yıl: {year}.", s_intro_s: "Dokun: ileri · basılı tut: duraklat", hey: "Hey",
    s_total_k: "Bu yıl Claude'a geldin", times: "kez",
    s_cal_k: "Takvimin", s_cal_h: "Zirven {month}.", gap: "En uzun ara: {n} gün",
    s_busy_k: "En yoğun günün", busy_code: "O gün {n} oturum", busy_chat: "O gün {n} sohbet", busy_mix: "O gün {n} sohbet ve oturum", streak: "En uzun seri: {n} gün", session: "Claude Code oturumu", untitled: "İsimsiz sohbet",
    s_clock_k: "Saatlerin", s_clock_h: "{dow} günleri, {h}:00 civarı.", s_clock_peak: "zirve saatler", night: "Gece yarısından sonra ×{n}", latest: "En geç: {t}", nonight: "Gece yarısından sonra hiç",
    s_cat_k: "Ne konuştun",
    s_long_k: "En uzun sohbetin", msgs_u: "mesaj",
    s_words_k: "Yılın kelimesi",
    s_man_k: "Terbiyen", man_thanks: "teşekkür", man_please: "lütfen", man_fix: "“yanlış”", man_v1: "Kibarsın. Claude fark etti.", man_v2: "Zor müşteri.", man_v3: "Net ama adil.",
    s_cc_k: "Claude Code", s_cc_h: "Terminalde {n} oturum.", cc_prompts: "prompt", cc_tools: "tool çağrısı", cc_tok: "çıktı token'ı", cc_hours: "aktif saat", cc_lev: "prompt başına tool", cc_sub: "+{n} alt ajanlardan",
    s_wild_k: "En çılgın oturumun", wild_m: "{m} dakika", wild_s: "{s} saniyede bir",
    s_badges_k: "Rozetler", s_badges_h: "{n}/{total} rozet açık.", locked: "Henüz kilitli", no_badges: "Henüz rozet yok. Seneye.",
    s_persona_k: "Claude kişiliğin", lvl_line: "Seviye {n} · {title} · {xp} XP",
    st_chats: "Sohbet", st_sessions: "Oturum", st_days: "Aktif gün", st_streak: "En uzun seri", st_tools: "Tool çağrısı", st_level: "Seviye", level: "Seviye {n}", days_n: "{n} gün",
    deck_prev: "Önceki kart", deck_next: "Sonraki kart", cv_top: "İlk 5", cv_receipt: "Fiş", cv_term: "Terminal", cv_holo: "Holo", cv_grid: "Yıl ızgarası", deck_hint: "Kart seçmek için kaydır ya da okları kullan", deck_of: "{i} / {n}",
    cv_top_k: "En çok kullandığım tool'lar", cv_cmd_k: "En çok çalıştırdığım komutlar", cv_grid_k: "Yılım karelerde", cv_grid_s: "{n} aktif gün · en uzun seri {s}", cv_term_k: "terminalde bir yılım",
    rc_title: "CLAUDE İLE BİR YIL", rc_order: "Sipariş #{n}", rc_hours: "saat birlikte", rc_lines: "satır yazıldı", rc_tok: "token okundu", rc_prs: "pull request", rc_streak: "en uzun seri (gün)", rc_total: "SEVİYE", rc_thanks: "Claude ile ürettiğin için teşekkürler", rc_paid: "PROMPT İLE ÖDENDİ",
    holo_hp: "SVY", holo_moves: "İmza hamleleri", holo_r: ["Sıradan", "Az bulunur", "Nadir", "Epik", "Efsanevi"], holo_weak: "Zayıf noktası", holo_weak_v: "dolu bir context penceresi",
    x_top: "Claude'la {year} özetim: en çok kullandığım tool {tool}. Seninkini çıkar. Sohbetlerin cihazında kalır:", x_receipt: "Claude'la {year} özetim, kalem kalem. Seninkini çıkar. Sohbetlerin cihazında kalır:", x_receipt_cost: "Claude'la {year} özetim, kalem kalem: API hesabıyla {cost} değerinde token. Seninkini çıkar. Sohbetlerin cihazında kalır:", x_term: "$ claude --wrapped {year}. Seninkini çıkar. Sohbetlerin cihazında kalır:", x_term_cost: "$ claude --wrapped {year} (API hesabıyla {cost} token). Seninkini çıkar. Sohbetlerin cihazında kalır:",
    x_holo: "{r} kart çıktı: {persona}, seviye {n}. Seninkini çıkar. Sohbetlerin cihazında kalır:", x_grid: "Claude'la {year} özetim: {n} aktif gün. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    sh_open: "Paylaş", sh_title: "Kartını paylaş", fmt_post: "Gönderi · 4:5", fmt_story: "Hikâye · 9:16", sh_caption: "Açıklama", sh_copycap: "Açıklamayı kopyala", sh_img_h: "Görseli paylaş", sh_link_h: "Linkle paylaş",
    sh_link_note: "Link önizlemesinde standart kartın, görünen adın, toplamların ve rozetlerin yer alır.", sh_link_clip: "Tarayıcın izin verirse seçtiğin görsel de kopyalanır. Gönderiye yapıştırabilirsin.", sh_copyimg: "Görseli kopyala", sh_imgcopied: "Görsel kopyalandı. Gönderine yapıştır.", sh_image_fail: "Görsel hazırlanamadı veya kopyalanamadı.",
    sh_ig: "Instagram Hikâye", sh_ig_tip: "Hikâye görseli kaydedildi, açıklama kopyalandı. Instagram'ı aç, görseli hikâyene ekle ve açıklamayı yapıştır.", sh_saved: "İndirilenler'e kaydedildi.", sh_working: "Kartın yayınlanıyor…",
    sh_manage: "Bu linki daha sonra silebilmek için aç", sh_popup: "Tarayıcın yeni sekmeyi engelledi. Açılır pencerelere izin ver veya linki kopyala.", sh_open_net: "{net} aç", sh_live: "Kartın yayında", sh_readme: "GitHub README için kopyala", sh_readme_tip: "GitHub profil README'ne yapıştır, kartın orada görünsün.", sh_cmp_h: "Bir arkadaşınla karşılaştır", sh_more: "Görseli paylaş…", sh_link_native: "Bu telefonda görselin, açıklaman ve linkin birlikte gider.", sh_pick: "Kartını paylaşmak için menüden {net} seç.", sh_tap_again: "Linkin hazır. Paylaşmak için tekrar {net} düğmesine dokun.", sh_post_saved: "Görsel kaydedildi. Gönderine ekle.", sh_private: "Sadece görsel. Hiçbir şey yüklenmez.",
    st_story_k: "Claude'la {year}", st_story_cta: "Seninkini çıkar: {site}",
    s_apps_k: "Claude Code'u nerede çalıştırdın", s_apps_h: "{k} yer, {n} oturum.", s_apps_h1: "Hepsi {app} içinde.", app: { c: "Terminal", d: "Masaüstü uygulaması", w: "Cowork", i: "IDE", s: "SDK ve otomasyon" },
    launches: "{n} kez açtın", sides: "{n} yan oturum", app_turns: "Uygulamada {n} tur",
    s_work_k: "Sen beklerken", work_u: "saat Claude senin turların için çalıştı", think: "{n} saat düşündü", longest_turn: "En uzun tur: {n} dk", effort_top: "Çoğunlukla {e} effort", tok_read: "{n} token okudu",
    s_cost_k: "API’den ödeseydin", cost_u: "Claude Code token’larının liste fiyatıyla tutarı", cost_note: "Kayıtlarından yapılan bir tahmin. Aboneliğin çok daha ucuza gelmiş olabilir.", rc_cost: "API değeri",
    s_lines_k: "Kod satırları", lines_u: "satır Claude'la eklendi", lines_rm: "{n} silindi", files_new: "{n} yeni dosya", n_prs: "{n} pull request", n_images: "{n} ekran görüntüsü gösterdin", n_searches: "{n} web araması",
    s_kit_k: "Alet çantan", kit_skills: "farklı skill", kit_runs: "skill çalıştırma", kit_plugins: "eklenti kullandın", kit_routines: "zamanlanmış görev", kit_queued: "Claude çalışırken sıraya aldığın prompt", buddy: "Arkadaşın {name}, {d} günü yumurtadan çıktı",
    cv_class: "Sınıf", cv_clock: "Saat", cv_streak: "Seri", cv_pick: "Kart seç",
    cv_night: "Saatlerimin çoğu gece.", cv_day: "Saatlerimin çoğu gündüz.", cv_kicker: "Bu yılki sınıfım", cv_hours_k: "24 saatim", cv_streak_k: "En uzun serim", cv_streak_u: "gün üst üste", cv_days: "{n} aktif gün", cv_badges: "{n} rozet",
    c_peak: "zirve saat", c_made: "Seninkini çıkar", c_level: "Seviye {n} · {title}",
    l_chats: "sohbet", l_sess: "Claude Code oturumu", l_tools: "tool çağrısı", l_msgs: "mesaj", l_days: "aktif gün", l_prompts: "prompt",
    hl_wild: "{m} dakikalık tek oturumda {n} tool çağrısı", hl_night: "Gece yarısından sonra {n} kez", hl_streak: "{n} gün üst üste", hl_long: "Tek sohbette {n} mesaj", hl_lev: "Prompt başına {n} tool çağrısı", hl_words: "{n} kelime yazdı", hl_thanks: "{n} kez teşekkür etti", hl_busy: "Tek günde {n} ziyaret", hl_days: "{n} aktif gün", hl_peak: "En aktif saat {h}:00 civarı",
    card_alt: "{name}, {persona}: {a}, {b}, {c}.",
    sh_name: "Karttaki isim (isteğe bağlı)", sh_make: "Paylaşım linki oluştur", sh_note: "Bu kart, rozetlerin ve toplamların (sohbet, oturum, tool çağrısı, aktif gün, en uzun seri) yayınlanır. Başka hiçbir şey. İstediğin an silebilirsin.", sh_img: "Görseli kaydet", sh_native: "Paylaş…", sh_again: "Baştan izle", sh_x: "X'te paylaş", sh_reddit: "Reddit'te paylaş", sh_copy: "Linki kopyala", sh_del: "Linki sil", sh_deleted: "Link silindi.", sh_fail: "Link oluşturulamadı. Sonra tekrar dene.", sh_rate: "Bu ağdan çok fazla link oluşturuldu. Bir saat sonra tekrar dene.",
    img_hint: "Kaydetmek için görsele basılı tut.", close: "Kapat",
    pct: "Yayınlanan {n} wrapped içinde %{p} kadarını geride bıraktın.", cls_pct: "Yayınlanan kartların %{p} kadarı {c}.",
    cmp_ph: "Bir arkadaşının Wrapped linkini yapıştır", cmp_btn: "Karşılaştır", cmp_bad: "Bu bir Wrapped linkine benzemiyor.",
    x_text: "Claude'la {year} özetim: {a} · {b} · “{persona}”. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    x_text_cost: "Claude'la {year} özetim: API hesabıyla {cost} token · {a} · “{persona}”. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    x_clock_n: "Claude'la {year} özetim: en yoğun saatim {h}:00, çoğunlukla gece. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    x_clock_d: "Claude'la {year} özetim: en yoğun saatim {h}:00, çoğunlukla gündüz. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    x_streak: "Claude'la {year} özetim: üst üste {n} gün. Seninkini çıkar. Sohbetlerin cihazında kalır:",
    v_h: "{name}: Claude'la {year}", v_cta: "Kendininkini çıkar", v_cta_cmp: "Seninkini çıkar ve {name} ile karşılaştır", v_p: "Bilgisayarında çalışır. Sohbetlerin oradan çıkmaz.", v_404: "Bu wrapped artık yok.",
    tw_h: "Sen ve {name}", tw_pct: "%{p} uyum", tw: ["Claude ikizisiniz.", "Yakın akrabasınız.", "Uzak kuzensiniz.", "Zıt kutuplarsınız."],
    tw_none: "Aşağıdan kendininkini çıkar; hikâye biter bitmez uyum yüzdeniz ve yan yana VS kartınız otomatik hazır olacak.", tw_tip: "Linki açan arkadaşların seninle ne kadar benzediğini görür.", vs_you: "Sen",
    foe_banner: "{name} ile karşılaştırıyorsun: aşağıdan kendininkini çıkar, uyumunuz hikâye sonunda görünsün.", foe_btn: "Karşılaştır ve VS kartı al ↗",
    vs_save: "VS kartını kaydet", vs_copy: "VS kartını kopyala", vs_copied: "VS kartı kopyalandı. Yanıtına yapıştır.", vs_saved: "VS kartı indirilenlere kaydedildi.",
    anon: "Biri",
    hero_k_local: "Verilerin bu bilgisayarda işlenir.",
    welcome_k: "Tekrar hoş geldin", welcome_h_cc: "Claude Code bölümün bu tarayıcıda kayıtlı.", welcome_p_cc: "claude.ai’den export maili geldi mi? Sohbet ZIP’lerini veya manifest JSON dosyasını buraya ekle.",
    welcome_h_chat: "Sohbetlerin bu tarayıcıda kayıtlı.", welcome_p_chat: "Sohbet hikâyeni izle veya daha sonra Claude Code’u ekle.", welcome_h_all: "Wrapped'in bu tarayıcıda kayıtlı.", welcome_p_all: "İki bölüm de hazır. Yeniden izle ya da kartını paylaş.",
    welcome_play: "Wrapped'imi izle", welcome_add_chats: "Sohbetlerimi ekle", welcome_add_code: "Claude Code'u ekle",
    add_chats_btn: "claude.ai sohbetlerini ekle: 6 slayta kadar daha", add_code_btn: "Claude Code'u ekle: 8 slayta kadar daha",
    e_gone: "Bu linkin süresi dolmuş. Kısa linkler bir gün geçerli: yenisi için komutu tekrar çalıştır.", e_crypto: "Bu tarayıcı o linki açamıyor. Güncel bir tarayıcı dene.",
    lock_h: "Wrapped'ini terminalden aç",
    lock_p: "Verilerin bu bilgisayardan çıkmaz; bu yüzden bu sayfa yalnızca wrapped'in çalıştığı terminal penceresindeki linkle açılır. Link şöyle görünür:",
    lock_tab: "O linki bu bilgisayardaki herhangi bir tarayıcıda istediğin kadar açabilirsin. Ya da o pencerede Enter'a basıp yeni bir sekme aç.",
    lock_rerun: "O pencereyi kapattın mı? Komutu yeniden çalıştır:",
    cov_h: "Bu bilgisayarda bulunanlar", cov_wait: "sohbetler için export dosyanı ekle", cov_missing: "bulunamadı", cov_error: "okunamadı", cov_skipped: "henüz kapsanmıyor", cov_since: "ilk kullanım {d}", cov_old: "Claude Code oturum kayıtlarını varsayılan olarak 30 gün sonra siler. Bu yüzden token, model, değişen satırlar gibi detaylı sayılar {from} – {to} arasını kapsıyor. Önceki aylar prompt geçmişinden ve günlük toplamlardan geliyor. Gelecek yıl tamamı kalsın istersen ~/.claude/settings.json dosyasına \"cleanupPeriodDays\": 365 ekle.",
    cov: { stats: "Claude Code günlük toplamlar", history: "Claude Code prompt'ları", transcripts: "Claude Code oturum kayıtları", config: "Claude Code sayaçları", desktop: "Claude uygulaması: Code oturumları", cowork: "Claude uygulaması: Cowork görevleri", chats: "claude.ai sohbetleri", web: "Web'de Claude Code" },
    u_stats: "gün", u_history: "prompt", u_transcripts: "dosya", u_config: "açılış", u_desktop: "oturum", u_chats: "sohbet", u_cowork: "görev",
    s_hours_k: "Bu yıl Claude'la yaklaşık", hours_u: "saat geçirdin", est: "Aktif süreden tahmin edildi.", since: "{d} tarihinden beri Claude'la",
    lark: "Sabahçı: sabahlar senin", owl: "Gece kuşu: gece canlanıyorsun", wkday: "Hafta içi insanı", wkend: "Hafta sonu insanı",
    s_auto_k: "Otopilot rekorun", auto_u: "sen araya girmeden art arda tool çağrısı",
    s_cmd_k: "Terminalin", s_cmd_h: "{cmd} komutunu {n} kez çalıştırdın.",
    s_hab_k: "Alışkanlıkların", hab_sub: "alt ajan başlattın", hab_plan: "plan modu oturumu", hab_esc: "kez Claude'u durdurdun", hab_comp: "bağlam sıkıştırma",
    s_ends_k: "Yılın iki ucu", ends_first: "{year} yılının ilk sohbeti", ends_late: "En geç saatteki sohbet",
    s_ratio_k: "İkiniz arasında", s_ratio_h: "Claude senden {x} kat fazla yazdı.", ratio_you: "Senin kelimelerin: {n}", ratio_ai: "Claude'un kelimeleri: {n}", artifacts: "{n} artifact oluşturuldu",
    s_wait_k: "Sohbetlerin", s_wait_h: "Export'un bekleniyor.", s_wait_p: "claude.ai’de Ayarlar, Gizlilik, Verileri dışa aktar yolundan iste. E-postadaki bağlantıyı açıp export dosyanı Wrapped sayfasına ekle.", s_wait_ok: "Sohbetlerin geldi.", s_wait_go: "Sohbet bölümünü oynat",
    src_cc_p: "Claude Code", src_app: "Kaynak: Claude Code ve Claude uygulaması sayaçları, tüm zamanlar", src_year: "Kaynak: {s} · {year}", src_tr: "Kaynak: Claude Code oturum kayıtları · {from} – {to}", src_chats: "Kaynak: claude.ai export · {year}",
    s_class_k: "Geliştirici sınıfın", q_day: "Gündüz", q_night: "Gece", q_hands: "Elle", q_del: "Devreden",
    mods: { weekend_warrior: "Hafta Sonu Savaşçısı", streak_keeper: "Seri Bekçisi", marathoner: "Maratoncu", rubber_ducker: "Lastik Ördekçi" },
    lv: ["Çaylak", "Müdavim", "Güçlü Kullanıcı", "Operatör", "Efsane"],
    cats: { code: "Kod & projeler", sec: "Güvenlik", pc: "Donanım & kurulum", write: "Yazı", life: "Hayat & planlar", learn: "Öğrenme", data: "Veri & analiz", hello: "Sadece selam", other: "Geri kalan her şey" },
    personas: {
      pair_programmer: ["Eş Programcı", "Gündüz, eller klavyede, Claude yanında."],
      daylight_commander: ["Gündüz Komutanı", "Mesai saatleri, yazma işi Claude'da."],
      midnight_tinkerer: ["Gece Yarısı Tamircisi", "Geç saatler, küçük adımlar, her değişiklik kontrol edilmiş."],
      night_shift_architect: ["Gece Vardiyası Mimarı", "Herkes uyurken ajanların inşa ediyor."],
      day_conversationalist: ["Gündüz Sohbetçisi", "Claude'la gün ışığında sesli düşünüyorsun."],
      night_conversationalist: ["Gece Sohbetçisi", "En iyi sohbetlerin hava karardıktan sonra."],
      night_owl: ["Gece Kuşu", "En iyi fikirlerin gece yarısından sonra geliyor."],
      orchestrator: ["Orkestra Şefi", "Kodu yazmıyorsun. Yönetiyorsun."],
      marathoner: ["Maraton Koşucusu", "Bir konuya girince bitirmeden çıkmıyorsun."],
      sniper: ["Tek Cümle Sniper", "Kısa mesaj, net istek. Tek kelime israf yok."],
      streaker: ["Seri Makinesi", "Senin için araç değil. Alışkanlık."],
      polymath: ["Her Telden", "Onda kod, öğlen yemek tarifi, gece yarısı sözleşme hukuku."],
      weekend_warrior: ["Hafta Sonu Savaşçısı", "Cumartesi gelince yan projeler uyanıyor."],
      day_architect: ["Gündüz Mimarı", "Mesai saatleri, düzenli tempo, iyi bir iş arkadaşı gibi."]
    },
    badges: {
      three_am: ["3AM", "Gece 3 Kulübü", "Gece 3'te aktiftin"], night_owl: ["00H", "Gece Vardiyası", "Gece yarısından sonra 10+ ziyaret"], early_bird: ["6AM", "Erkenci", "Sabah 8'den önce 10+ ziyaret"],
      streak7: ["7D", "Haftalık Seri", "7 gün üst üste"], streak30: ["30D", "Aylık Seri", "30 gün üst üste"], centurion: ["100", "Yüzbaşı", "100+ sohbet"],
      k_club: ["1K", "1K Kulübü", "1.000+ mesaj"], novelist: ["50K", "Romancı", "50.000+ kelime yazdın"], marathon: ["∞", "Maraton", "100+ mesajlık tek sohbet"],
      weekender: ["S+S", "Hafta Sonucu", "%30+ hafta sonu"], all_year: ["12", "Tüm Yıl", "12 ayın hepsinde aktif"], terminal_native: [">_", "Terminal Yerlisi", "20+ Claude Code oturumu"],
      toolsmith: ["TOOL", "Alet Ustası", "1.000+ tool çağrısı"], bash_main: ["$", "Bash'çi", "En çok kullandığın araç Bash"], browser_pilot: ["WWW", "Tarayıcı Pilotu", "En çok kullandığın araç tarayıcı"],
      multi_model: ["×3", "Model Gezgini", "3+ modelle çalıştın"], million_tokens: ["1M", "Milyon Token", "1M+ çıktı token'ı"], full_stack: ["A+B", "Full Stack", "Hem sohbet hem Claude Code"],
      shipper: ["PR", "Gönderici", "Claude Code'dan 10+ pull request"], line_machine: ["10K", "Satır Makinesi", "10.000+ satır eklendi"], deep_thinker: ["10H", "Derin Düşünür", "Claude 10+ saat düşündü"],
      billion_club: ["1B", "Milyar Kulübü", "1 milyar+ token okundu"], everywhere: ["3×", "Her Yerde", "Claude Code'u 3+ yerde kullandın"], skill_collector: ["SK", "Skill Koleksiyoncusu", "10+ farklı skill"], automator: ["CRON", "Otomasyoncu", "3+ zamanlanmış görev"],
      launch_day: ["PH", "Lansman Günü", "Product Hunt lansman gününde, 12 Aralık'ta yapıldı"]
    },
    mon: ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"],
    monl: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
    dows: ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]
  }
};
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable or full */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } } };
let lang = (PRESET && PRESET.lang) || store.get("w4c-lang") || ((navigator.language || "en").toLowerCase().startsWith("tr") ? "tr" : "en");
let soundOn = store.get("w4c-sound") !== "off";
const L = () => T[lang];
const t = (k, v = {}) => String(L()[k] ?? T.en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? "");
const esc = W.esc;
const te = (k, v = {}) => esc(t(k, v)); // translated, then escaped as a whole
const pad = n => String(n).padStart(2, "0");
const fmt = n => Number(n).toLocaleString(lang === "tr" ? "tr-TR" : "en-US");
const short = n => n >= 1e9 ? (n / 1e9).toFixed(1) + "B" : n >= 1e6 ? (n / 1e6).toLocaleString(lang === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 1 }) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : fmt(n);
const $ = id => document.getElementById(id);
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateLabel = k => { const [, m, d] = k.split("-").map(Number); return lang === "tr" ? `${d} ${L().monl[m - 1]}` : `${L().monl[m - 1]} ${d}`; };
const hm = d => pad(d.getHours()) + ":" + pad(d.getMinutes());
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

// launch_day only exists on the cards made that day (Pacific time), so it is never listed as locked or counted in the total.
const LAUNCH_DAY = [Date.UTC(2026, 11, 12, 8), Date.UTC(2026, 11, 13, 8)];
const isLaunchDay = () => Date.now() >= LAUNCH_DAY[0] && Date.now() < LAUNCH_DAY[1];
const BADGE_IDS = Object.keys(T.en.badges).filter(b => b !== "launch_day");
const CAT_COLORS = { code: "#ff8fc8", sec: "#ff5a36", pc: "#2449ff", write: "#ffd23a", life: "#ff9f1c", learn: "#7ee0c3", data: "#d4ff3a", hello: "#9a9a9a", other: "#666" };
const LIGHT = new Set(["#ff8fc8", "#ffd23a", "#ff9f1c", "#7ee0c3", "#d4ff3a"]);


// ---------- Text analysis (token based, so it works for Turkish as well as English) ----------
const STOP = new Set(("ve ile bir bu şu da de mi mı mu mü ne için gibi daha çok ama ya yani ben sen biz siz onu bunu şunu bana sana var yok olan olarak olur olsun nasıl neden şey şimdi sonra önce kadar her hiç tüm bütün diye değil evet hayır tamam abi kanka the and for you that this with have are can not but what how was its from your will would could should about just like there they them then than which when where who why into out also some any all get got make need want please use using does did done here been were has had our more most other only very really one two yes okay hey can't don't i'm it's that's what's let's thanks thank").split(" "));
const tokens = s => String(s).replace(/İ/g, "i").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
// Each category: exact words, then stems matched as prefixes.
const CATS = [
  ["sec", "cve xss csrf ghsa oauth", "vuln zafiyet exploit security güvenlik pentest malware phishing encrypt şifrele saldırı attack"],
  ["code", "api git sql css html npm bug kod code regex", "golang python javascript typescript react rust java docker kubernetes deploy script function fonksiyon refactor compil backend frontend hata error debug"],
  ["data", "csv veri data", "excel spreadsheet tablo analiz analy chart grafik statisti istatisti pivot"],
  ["pc", "gpu ssd ram wifi mac", "windows macos macbook bios kurulum install driver sürücü laptop monitör monitor bluetooth router iphone android"],
  ["write", "cv mail", "email e-posta eposta mesaj message essay makale resume özgeçmiş çevir translat blog draft taslak linkedin tweet rewrite proofread"],
  ["life", "", "tatil seyahat travel trip yemek tarif recipe kira rent taşın budget bütçe sağlık health spor workout hediye gift movie film kitap book otel hotel flight uçuş"],
  ["learn", "", "nedir explain açıkla öğren learn difference history tarih"]
].map(([k, exact, stems]) => [k, new Set(exact.split(" ").filter(Boolean)), stems.split(" ")]);
function guessCat(text) {
  const toks = tokens(text);
  if (toks.length <= 2 && toks.every(w => /^(selam|slm|merhaba|hi|hello|hey|test|sa)$/.test(w))) return "hello";
  let best = "other", top = 0;
  for (const [k, exact, stems] of CATS) {
    let n = 0;
    for (const w of toks) if (exact.has(w) || stems.some(s => w.startsWith(s))) n++;
    if (n > top) { top = n; best = k; }
  }
  return best;
}
const THANKS = new Set("thanks thank thx ty tysm tşk saol sağol sagol eyvallah eyw".split(" "));
const PLEASE = new Set("please pls plz lütfen lutfen".split(" "));
const FIX = new Set("wrong incorrect nope hayır hayir olmadı olmadi hatalı".split(" "));
function manners(toks, raw) {
  const low = raw.toLowerCase();
  return {
    thanks: toks.some(w => THANKS.has(w) || w.startsWith("teşekkür") || w.startsWith("tesekkur")) || low.includes("sağ ol"),
    please: toks.some(w => PLEASE.has(w)),
    fix: toks.some(w => FIX.has(w) || w.startsWith("yanlış") || w.startsWith("yanlis")) || toks[0] === "no" || low.includes("not what i") || low.includes("bu değil")
  };
}
const msgText = m => typeof m.text === "string" && m.text ? m.text : Array.isArray(m.content) ? m.content.filter(c => c && c.type === "text").map(c => c.text || "").join(" ") : "";

function addChatExport(data, chat, seen) {
  if (!Array.isArray(data)) throw new Error("shape");
  const { items, wordsByYear } = chat;
  for (const c of data) {
    const when = c && (c.created_at || c.updated_at), d = when ? new Date(when) : null;
    if (!d || isNaN(d)) continue;
    if (typeof c.uuid === "string" && c.uuid) {
      if (seen.has(c.uuid)) continue;
      seen.add(c.uuid);
    }
    const cm = Array.isArray(c.chat_messages) ? c.chat_messages : [], wy = wordsByYear[d.getFullYear()] ||= new Map();
    let humans = 0, words = 0, first = "", thanks = 0, please = 0, fixes = 0, aw = 0, art = 0;
    for (const m of cm) {
      if (m.sender !== "human") {
        aw += tokens(msgText(m)).length;
        if (Array.isArray(m.content)) for (const c of m.content) if (c && c.type === "tool_use" && c.name === "artifacts" && (!c.input || !c.input.command || c.input.command === "create")) art++;
        continue;
      }
      humans++;
      const txt = msgText(m), toks = tokens(txt), man = manners(toks, txt);
      if (!first) first = txt;
      words += toks.length; thanks += man.thanks; please += man.please; fixes += man.fix;
      for (const k of toks) if (k.length >= 3 && k.length < 24 && !STOP.has(k) && /^\p{L}/u.test(k)) wy.set(k, (wy.get(k) || 0) + 1);
    }
    const title = (typeof c.name === "string" && c.name.trim()) || first.slice(0, 60);
    items.push({ d, title, cat: guessCat(`${c.name || ""} ${first.slice(0, 400)}`), n: cm.length, hm: humans, words, thanks, please, fixes, aw, art });
  }
}

// ---------- Claude Code summary ----------
// API list prices, $ per million tokens: input, output, cache read, first match wins. Cache writes cost 1.25× input
// for 5 minutes and 2× for an hour. The FAQ (faq_cost) states this; change them together.
// shortcut: Haiku 5.5's higher rate above 100K-token prompts is ignored, the scanner does not keep prompt sizes.
const PRICES = [
  [/(fable|mythos)-5-2/, 8, 40, 0.2], [/(fable|mythos)-5-1/, 10, 50, 0.25], [/fable|mythos/, 10, 50, 1],
  [/opus-5-5/, 4, 20, 0.2], [/opus-4(-[01])?(-20|$)|3-opus/, 15, 75, 1.5], [/opus/, 5, 25, 0.5],
  [/sonnet-5-5/, 2, 10, 0.1], [/sonnet-5/, 2, 10, 0.2], [/sonnet/, 3, 15, 0.3],
  [/haiku-5-5/, 0.1, 0.5, 0.01], [/3-5-haiku/, 0.8, 4, 0.08], [/3-haiku/, 0.25, 1.25, 0.03], [/haiku/, 1, 5, 0.1]
];
// What the tokens would have cost on the API, per model, biggest first.
function apiCost(usage) {
  const out = [];
  for (const [m, [inp, w5, w1h, read, outp]] of usage) {
    const p = PRICES.find(r => r[0].test(m));
    if (p) out.push([m, (inp * p[1] + w5 * p[1] * 1.25 + w1h * p[1] * 2 + read * p[3] + outp * p[2]) / 1e6]);
  }
  return out.filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]);
}
const usd = n => "$" + Number(n).toLocaleString(lang === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 });
const localStamp = d => `${dayKey(d)}T${hm(d)}`;
const stampDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(s)); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
// Validates a Claude Code summary (totals at the top level, or per year in older saved ones) and turns it into
// what analyze() reads.
function normalizeCode(j) {
  if (!j || j.kind !== "claude-code-wrapped" || !Array.isArray(j.sessions)) throw new Error("shape");
  const num = v => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0), sessions = [];
  for (const s of j.sessions) { const d = stampDate(s && s.start); if (d) sessions.push({ d, prompts: num(s.prompts), tools: num(s.tools), mins: num(s.mins), src: s.src === "h" || s.src === "d" ? s.src : "t", app: /^[cdwis]$/.test(s.app || "") ? s.app : "" }); }
  const pairs = o => Object.entries(o && typeof o === "object" ? o : {}).map(([k, v]) => [String(k).slice(0, 32), num(v)]).filter(p => p[1]).sort((a, b) => b[1] - a[1]);
  const totals = o => ({ tools: pairs(o.tools), models: pairs(o.models), outTok: num(o.outTok), projects: num(o.projects) });
  const byYear = {};
  if (j.years && typeof j.years === "object") for (const [y, o] of Object.entries(j.years)) if (/^\d{4}$/.test(y) && o && typeof o === "object") byYear[y] = totals(o);
  const isDay = k => /^\d{4}-\d{2}-\d{2}$/.test(k), daily = {};
  for (const [k, v] of Object.entries(j.daily && typeof j.daily === "object" ? j.daily : {})) if (isDay(k) && v) daily[k] = { msgs: num(v.msgs), sessions: num(v.sessions), tools: num(v.tools) };
  const D = j.detail && typeof j.detail === "object" && isDay(j.detail.from) && isDay(j.detail.to) ? j.detail : null;
  const detail = D && { from: D.from, to: D.to, autopilot: num(D.autopilot), subagents: num(D.subagents), subTools: num(D.subTools), planMode: num(D.planMode), interrupts: num(D.interrupts), compactions: num(D.compactions), commands: pairs(D.commands),
    workMins: num(D.workMins), longestTurn: num(D.longestTurn), thinkMins: num(D.thinkMins), inTok: num(D.inTok), added: num(D.added), removed: num(D.removed), files: num(D.files), prs: num(D.prs), images: num(D.images), searches: num(D.searches), effort: pairs(D.effort),
    cost: apiCost(Object.entries(D.usage && typeof D.usage === "object" ? D.usage : {}).filter(([, v]) => Array.isArray(v) && v.length === 5).map(([k, v]) => [String(k).slice(0, 48), v.map(num)])) };
  const X = j.extras && typeof j.extras === "object" ? j.extras : {}, buddy = /^\p{L}{1,16}$/u.test(X.buddy || "") ? X.buddy : "";
  const extras = { startups: num(X.startups), queued: num(X.queued), skills: num(X.skills), skillRuns: num(X.skillRuns), plugins: num(X.plugins), routines: num(X.routines), desktop: num(X.desktop), turns: num(X.turns), sides: num(X.sides), cowork: num(X.cowork), buddy, buddyDay: buddy && isDay(X.buddyDay) ? X.buddyDay : "" };
  return { sessions, byYear, all: totals(j), daily, detail, extras, first: isDay(j.first) ? j.first : "" };
}
const b64bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), ch => ch.charCodeAt(0));
const inflate = bytes => {
  if (!window.DecompressionStream) throw new Error("old");
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).text();
};
// Turns the summary the wrapped program packs into the format normalizeCode() reads: sessions arrive as
// [minutes since Jan 1 of y0, prompts, tools, mins, src, app].
function unpackSummary(c) {
  if (!c || c.v !== 3 || !Array.isArray(c.s) || !Number.isInteger(c.y0) || c.y0 < 2015 || c.y0 > 2100) throw new Error("bad");
  const { s, y0, v, ...rest } = c;
  const sessions = s.slice(0, 100000).filter(Array.isArray).map(a => ({ start: localStamp(new Date(y0, 0, 1, 0, Math.max(0, +a[0] || 0))), prompts: a[1], tools: a[2], mins: a[3], src: a[4], app: a[5] }));
  return { ...rest, kind: "claude-code-wrapped", v: 2, sessions };
}
// Unpacks the summary the command puts after "#cc=" in the address.
async function fromHash(payload) {
  const kind = payload[0], bytes = b64bytes(payload.slice(1));
  let text;
  if (kind === "j") text = new TextDecoder().decode(bytes);
  else if (kind === "z") text = await inflate(bytes);
  else throw new Error("bad");
  return unpackSummary(JSON.parse(text));
}
// A short link (/o/<id>#k=<key>): the server holds the summary encrypted with a key only the link carries.
async function fromBlob(id, key) {
  if (!window.crypto || !crypto.subtle) throw new Error("old");
  const r = await fetch("/api/blob/" + id, { cache: "no-store" });
  if (r.status === 404) throw new Error("gone");
  if (!r.ok) throw new Error("bad");
  const buf = new Uint8Array(await r.arrayBuffer()), k = await crypto.subtle.importKey("raw", b64bytes(key), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, k, buf.slice(12));
  return unpackSummary(JSON.parse(await inflate(new Uint8Array(plain))));
}

// ---------- Analysis ----------
function dateRange(days) {
  if (!days.length) return null;
  let from = days[0], to = from;
  for (const d of days) {
    if (d < from) from = d;
    if (d > to) to = d;
  }
  return { from, to };
}
function analyze(chat, code, demo) {
  const years = {}, daily = (code && code.daily) || {};
  for (const c of chat ? chat.items : []) years[c.d.getFullYear()] = 1;
  for (const s of code ? code.sessions : []) years[s.d.getFullYear()] = 1;
  for (const k of Object.keys(daily)) years[+k.slice(0, 4)] = 1;
  const ys = Object.keys(years).map(Number);
  if (!ys.length) return null;
  const now = new Date().getFullYear(), year = years[now] ? now : Math.max(...ys);
  const chats = (chat ? chat.items : []).filter(c => c.d.getFullYear() === year), sess = (code ? code.sessions : []).filter(s => s.d.getFullYear() === year);
  const ev = [...chats.map(c => ({ d: c.d, kind: "chat", title: c.title, cat: c.cat })), ...sess.map(s => ({ d: s.d, kind: "code", tools: s.tools }))];
  // Days known only from the daily totals file: they count for the calendar, streak and XP, not for the clock.
  const sessDays = new Set(sess.map(s => dayKey(s.d)));
  const dailyActive = Object.entries(daily).filter(([k, v]) => +k.slice(0, 4) === year && (v.sessions || v.msgs || v.tools));
  for (const [k, v] of dailyActive) if (!sessDays.has(k)) ev.push({ d: stampDate(k + "T12:00"), kind: "code", tools: v.tools, noHour: true });
  const byMonth = Array(12).fill(0), byHour = Array(24).fill(0), byDow = Array(7).fill(0), byDay = {}, cats = {};
  for (const e of ev) {
    e.key = dayKey(e.d);
    byMonth[e.d.getMonth()]++; byDow[e.d.getDay()]++;
    if (!e.noHour) byHour[e.d.getHours()]++;
    (byDay[e.key] ||= []).push(e);
    if (e.kind === "chat") cats[e.cat] = (cats[e.cat] || 0) + 1;
  }
  const keys = Object.keys(byDay).sort(), utc = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  let streak = { len: 0 }, cur = null, gap = 0;
  keys.forEach((k, i) => {
    const ts = utc(k);
    if (i) gap = Math.max(gap, Math.round((ts - utc(keys[i - 1])) / 864e5) - 1);
    if (cur && ts - cur.end === 864e5) { cur.end = ts; cur.len++; cur.to = k; } else cur = { end: ts, len: 1, from: k, to: k };
    if (cur.len > streak.len) streak = { ...cur };
  });
  let peak = 0, pv = -1;
  for (let h = 0; h < 24; h++) { const v = byHour[h] + byHour[(h + 1) % 24] + byHour[(h + 2) % 24]; if (v > pv) { pv = v; peak = h; } }
  const timed = ev.filter(e => !e.noHour), night = timed.filter(e => e.d.getHours() < 5);
  const lateMin = d => ((d.getHours() + 19) % 24) * 60 + d.getMinutes(); // 05:00 sorts first, 04:59 last
  const latest = night.slice().sort((a, b) => lateMin(b.d) - lateMin(a.d))[0];
  const total = ev.length, sum = k => chats.reduce((a, c) => a + (c[k] || 0), 0), msgs = sum("hm"), words = sum("words");
  const longest = chats.slice().sort((a, b) => b.n - a.n)[0];
  const topWords = chat && chat.wordsByYear && chat.wordsByYear[year] ? [...chat.wordsByYear[year]].sort((a, b) => b[1] - a[1]).slice(0, 9) : [];
  const tr = sess.filter(s => s.src === "t"), trPrompts = tr.reduce((a, s) => a + s.prompts, 0), trTools = tr.reduce((a, s) => a + s.tools, 0);
  const agg = code ? code.byYear[year] || code.all : null; // totals for this year when the summary has them
  const cc = sess.length ? {
    sessions: sess.length, prompts: sess.reduce((a, s) => a + s.prompts, 0), tools: sess.reduce((a, s) => a + s.tools, 0),
    mins: sess.reduce((a, s) => a + s.mins, 0), topTools: agg.tools.slice(0, 6), models: agg.models.slice(0, 6), outTok: agg.outTok,
    detail: code.detail, perPrompt: trPrompts ? trTools / trPrompts : 0, maxMins: Math.max(0, ...sess.map(s => s.mins)),
    wild: sess.filter(s => s.mins >= 3).sort((a, b) => b.tools - a.tools)[0],
    apps: Object.entries(sess.reduce((m, s) => { const k = s.app; if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]),
    x: code.extras || {}
  } : null;
  const coverage = {
    code: dateRange([...sessDays, ...dailyActive.map(([k]) => k)]),
    details: code?.detail || dateRange(tr.map(s => dayKey(s.d))),
    chat: dateRange(chats.map(c => dayKey(c.d)))
  };
  const R = {
    coverage, year, demo: !!demo, name: (chat && chat.name) || "", total, chats: chats.length, msgs, words, days: keys.length, streak, gap, byMonth, byHour, byDow, byDay, cats,
    thanks: sum("thanks"), please: sum("please"), fixes: sum("fixes"), aiWords: sum("aw"), artifacts: sum("art"),
    topMonth: byMonth.indexOf(Math.max(...byMonth)), topDow: byDow.indexOf(Math.max(...byDow)), peak, night, latest,
    busiest: keys.slice().sort((a, b) => byDay[b].length - byDay[a].length || (a < b ? 1 : -1))[0], longest, topWords, cc,
    first: code && code.first && +code.first.slice(0, 4) <= year ? code.first : "",
    firstChat: chats.slice().sort((a, b) => a.d - b.d)[0], lateChat: chats.filter(c => c.d.getHours() < 5).sort((a, b) => lateMin(b.d) - lateMin(a.d))[0],
    // Estimated: active minutes in Claude Code plus two minutes per chat message you sent.
    hours: Math.max(1, Math.round(((cc ? cc.mins : 0) + msgs * 2) / 60))
  };
  const B = new Set(), weekend = total ? (byDow[0] + byDow[6]) / total : 0, topTool = cc && cc.topTools[0] ? cc.topTools[0][0] : "";
  if (byHour[3]) B.add("three_am");
  if (night.length >= 10) B.add("night_owl");
  if (byHour[5] + byHour[6] + byHour[7] >= 10) B.add("early_bird");
  if (streak.len >= 7) B.add("streak7");
  if (streak.len >= 30) B.add("streak30");
  if (R.chats >= 100) B.add("centurion");
  if (msgs >= 1000) B.add("k_club");
  if (words >= 50000) B.add("novelist");
  if (longest && longest.n >= 100) B.add("marathon");
  if (total >= 10 && weekend >= 0.3) B.add("weekender");
  if (byMonth.every(v => v > 0)) B.add("all_year");
  if (cc && cc.sessions >= 20) B.add("terminal_native");
  if (cc && cc.tools >= 1000) B.add("toolsmith");
  if (topTool === "Bash") B.add("bash_main");
  if (topTool === "Browser") B.add("browser_pilot");
  if (cc && cc.models.length >= 3) B.add("multi_model");
  if (cc && cc.outTok >= 1e6) B.add("million_tokens");
  if (R.chats && cc) B.add("full_stack");
  const DD = cc && cc.detail;
  if (DD && DD.prs >= 10) B.add("shipper");
  if (DD && DD.added >= 10000) B.add("line_machine");
  if (DD && DD.thinkMins >= 600) B.add("deep_thinker");
  if (DD && DD.inTok >= 1e9) B.add("billion_club");
  if (cc && cc.apps.length >= 3) B.add("everywhere");
  if (cc && cc.x.skills >= 10) B.add("skill_collector");
  if (cc && cc.x.routines >= 3) B.add("automator");
  if (!demo && isLaunchDay()) B.add("launch_day");
  R.badges = [...BADGE_IDS, "launch_day"].filter(b => B.has(b));
  // The FAQ (faq in both languages) states these rules, the level formula and the class rules below; change them together.
  // XP per active day, capped, so steady use beats one huge session.
  let xp = 0;
  for (const k of keys) {
    const d = byDay[k], c = d.filter(e => e.kind === "chat").length, s = d.filter(e => e.kind === "code").length, tl = d.reduce((a, e) => a + (e.tools || 0), 0);
    xp += Math.min(300, 40 + 15 * Math.log2(1 + c) + 20 * Math.log2(1 + s) + 5 * Math.log2(1 + tl));
  }
  R.xp = Math.round(xp) + streak.len * 20 + R.badges.length * 100;
  R.level = Math.floor(Math.sqrt(R.xp / 50)) + 1;
  R.nextXp = 50 * R.level * R.level; R.prevXp = 50 * (R.level - 1) * (R.level - 1);
  const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
  R.topCat = topCat ? topCat[0] : "";
  // Class: two measures, so everyone lands in exactly one cell of the 2x2.
  const nightAct = byHour.reduce((a, v, h) => a + (h >= 20 || h < 6 ? v : 0), 0), isNight = timed.length > 0 && nightAct / timed.length > 0.5;
  const D = cc && cc.detail, deleg = !!cc && (cc.perPrompt >= 4 || (!!D && D.subagents >= 10 && D.subagents / Math.max(1, trPrompts) >= 0.1));
  R.quad = { night: isNight, deleg, code: !!cc };
  R.persona = !cc ? (isNight ? "night_conversationalist" : "day_conversationalist") : isNight ? (deleg ? "night_shift_architect" : "midnight_tinkerer") : (deleg ? "daylight_commander" : "pair_programmer");
  R.mod = streak.len >= 14 ? "streak_keeper" : cc && cc.maxMins >= 240 ? "marathoner" : total >= 10 && weekend >= 0.4 ? "weekend_warrior" : cc && R.chats > cc.sessions ? "rubber_ducker" : "";
  const morning = byHour.slice(5, 12).reduce((a, v) => a + v, 0), late = byHour.slice(20).concat(byHour.slice(0, 5)).reduce((a, v) => a + v, 0);
  R.owl = late > morning; R.weekendPerson = weekend > 2 / 7;
  R.nightPct = Math.round((total ? night.length / total : 0) * 100);
  return R;
}
const PERSONA_ORDER = ["night_owl", "orchestrator", "marathoner", "streaker", "sniper", "weekend_warrior", "polymath", "day_architect"]; // the order analyze() tests them in; the FAQ lists them the same way
const CLASS_ORDER = ["pair_programmer", "daylight_commander", "midnight_tinkerer", "night_shift_architect", "day_conversationalist", "night_conversationalist"]; // the FAQ lists them in this order
const MOD_ORDER = ["streak_keeper", "marathoner", "weekend_warrior", "rubber_ducker"]; // the order analyze() tests them in
const levelTitle = n => L().lv[n >= 35 ? 4 : n >= 20 ? 3 : n >= 10 ? 2 : n >= 5 ? 1 : 0];
const personaOf = S => (S.personaText ? S.personaText : L().personas[S.persona] || L().personas.day_architect);

const modOf = S => (S.mod && L().mods[S.mod]) || "";
// ---------- The card: what gets shown, saved and (only if asked) published ----------
// toShare is the complete list of what a published card stores. Hours are a 0-9 shape, not counts.
// The card as data. Everything here is drawn on the card or on its page; nothing else is ever published.
const toShare = (R, name) => {
  const maxHour = Math.max(1, ...R.byHour), wild = R.cc && R.cc.wild;
  return shown({
    v: 2, year: R.year, name: name || "", lang, chats: R.chats, msgs: R.msgs, words: R.words, days: R.days, streak: R.streak.len, peakHour: R.peak,
    nights: R.night.length, sessions: R.cc ? R.cc.sessions : 0, prompts: R.cc ? R.cc.prompts : 0, tools: R.cc ? R.cc.tools : 0,
    wildTools: wild ? wild.tools : 0, wildMins: wild ? wild.mins : 0, longest: R.longest ? R.longest.n : 0, thanks: R.thanks, busy: R.byDay[R.busiest].length,
    level: R.level, persona: R.persona, mod: R.mod || "", badges: R.badges,
    hours: R.byHour.map(v => (v ? Math.max(1, Math.round(v / maxHour * 9)) : 0)).join("")
  });
};
// Each persona owns a colour field, so cards look different from each other in a feed.
const INK = "#121212", THEMES = {
  night_owl: { bg: "#2449ff", fg: "#fff", dim: "rgba(255,255,255,.72)", a: "#d4ff3a", at: INK, b: "#ff8fc8", bt: INK },
  orchestrator: { bg: "#ff5a36", fg: INK, dim: "rgba(18,18,18,.72)", a: "#d4ff3a", at: INK, b: "#fff", bt: INK },
  marathoner: { bg: INK, fg: "#fff", dim: "rgba(255,255,255,.68)", a: "#d4ff3a", at: INK, b: "#ff5a36", bt: INK },
  sniper: { bg: "#ff8fc8", fg: INK, dim: "rgba(18,18,18,.72)", a: "#d4ff3a", at: INK, b: "#fff", bt: INK },
  streaker: { bg: "#d4ff3a", fg: INK, dim: "rgba(18,18,18,.72)", a: "#ff5a36", at: INK, b: "#2449ff", bt: "#fff" },
  polymath: { bg: "#f4f1ea", fg: INK, dim: "rgba(18,18,18,.68)", a: "#2449ff", at: "#fff", b: "#ff5a36", bt: INK },
  weekend_warrior: { bg: "#ff5a36", fg: INK, dim: "rgba(18,18,18,.72)", a: "#fff", at: INK, b: "#d4ff3a", bt: INK },
  day_architect: { bg: "#f4f1ea", fg: INK, dim: "rgba(18,18,18,.68)", a: "#ff5a36", at: INK, b: "#d4ff3a", bt: INK },
  // Developer classes; the personas above stay for cards already published.
  night_shift_architect: { bg: "#2449ff", fg: "#fff", dim: "rgba(255,255,255,.72)", a: "#d4ff3a", at: INK, b: "#ff8fc8", bt: INK },
  midnight_tinkerer: { bg: INK, fg: "#fff", dim: "rgba(255,255,255,.68)", a: "#d4ff3a", at: INK, b: "#ff5a36", bt: INK },
  daylight_commander: { bg: "#ff5a36", fg: INK, dim: "rgba(18,18,18,.72)", a: "#d4ff3a", at: INK, b: "#fff", bt: INK },
  pair_programmer: { bg: "#f4f1ea", fg: INK, dim: "rgba(18,18,18,.68)", a: "#ff5a36", at: INK, b: "#d4ff3a", bt: INK },
  day_conversationalist: { bg: "#f4f1ea", fg: INK, dim: "rgba(18,18,18,.68)", a: "#2449ff", at: "#fff", b: "#ff5a36", bt: INK },
  night_conversationalist: { bg: "#ff8fc8", fg: INK, dim: "rgba(18,18,18,.72)", a: "#d4ff3a", at: INK, b: "#fff", bt: INK }
};
// The three headline numbers, each with a label that needs no explanation.
function cardNums(S) {
  if (S.chats && S.sessions) return [[fmt(S.chats), t("l_chats")], [fmt(S.sessions), t("l_sess")], [short(S.tools), t("l_tools")]];
  if (S.chats) return [[fmt(S.chats), t("l_chats")], [short(S.msgs), t("l_msgs")], [fmt(S.days), t("l_days")]];
  return [[fmt(S.sessions), t("l_sess")], [short(S.tools), t("l_tools")], [short(S.prompts), t("l_prompts")]];
}
// Up to three facts, most surprising first, as [key, values]. The server repeats this order in main.go (trimToShown).
function facts(S) {
  const out = [], add = (ok, k, v) => { if (ok && out.length < 3) out.push([k, v]); }, lev = S.prompts ? Math.round(S.tools / S.prompts) : 0;
  add(S.wildTools >= 100 && S.wildMins > 0, "hl_wild", { n: fmt(S.wildTools), m: fmt(S.wildMins) });
  add(S.nights >= 5, "hl_night", { n: fmt(S.nights) });
  add(S.streak >= 5, "hl_streak", { n: S.streak });
  add(S.longest >= 60, "hl_long", { n: fmt(S.longest) });
  add(lev >= 5, "hl_lev", { n: lev });
  add(S.words >= 20000, "hl_words", { n: short(S.words) });
  add(S.thanks >= 50, "hl_thanks", { n: fmt(S.thanks) });
  add(S.busy >= 5, "hl_busy", { n: S.busy });
  add(S.days >= 30 && S.sessions > 0, "hl_days", { n: S.days });
  add(true, "hl_peak", { h: pad(S.peakHour) });
  return out;
}
const highlights = S => facts(S).map(([k, v]) => t(k, v));
// Zero every figure that did not make it onto the card, so a published card holds what it shows and no more.
function shown(S) {
  const picked = new Set(facts(S).map(f => f[0])), keep = (ok, v) => (ok ? v : 0);
  return {
    ...S,
    msgs: keep(S.chats && !S.sessions, S.msgs), prompts: keep(!S.chats || picked.has("hl_lev"), S.prompts),
    wildTools: keep(picked.has("hl_wild"), S.wildTools), wildMins: keep(picked.has("hl_wild"), S.wildMins), nights: keep(picked.has("hl_night"), S.nights),
    longest: keep(picked.has("hl_long"), S.longest), words: keep(picked.has("hl_words"), S.words), thanks: keep(picked.has("hl_thanks"), S.thanks), busy: keep(picked.has("hl_busy"), S.busy)
  };
}
const cleanMine = o => {
  if (!o || typeof o !== "object") return null;
  const r = {};
  for (const k of ["chats", "sessions", "tools", "days", "streak", "level"]) r[k] = Math.max(0, Math.min(1e9, Math.floor(Number(o[k]) || 0)));
  r.hours = /^[0-9]{24}$/.test(o.hours || "") ? o.hours : "";
  r.persona = /^[a-z_]{1,32}$/.test(o.persona || "") ? o.persona : "";
  return r;
};
const clsLine = (k, p) => (p && L().personas[k] ? `<p class="small">${te("cls_pct", { p, c: L().personas[k][0] })}</p>` : "");
// How alike two cards are, 0-100. Uses only what both cards already show; nothing is sent anywhere.
function twin(a, b) {
  const shape = s => (/^[0-9]{24}$/.test(s.hours || "") ? [...s.hours].map(Number) : null), ha = shape(a), hb = shape(b);
  let rhythm = 0.5;
  if (ha && hb) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < 24; i++) { dot += ha[i] * hb[i]; na += ha[i] ** 2; nb += hb[i] ** 2; }
    if (na && nb) rhythm = Math.max(0, Math.min(1, (dot / Math.sqrt(na * nb) - 0.3) / 0.6)); // unrelated days still overlap a bit
  }
  const mix = s => { const n = (s.chats || 0) + (s.sessions || 0); return n ? (s.sessions || 0) / n : 0; };
  const late = h => { const all = h ? h.reduce((x, y) => x + y, 0) : 0; return all ? h.slice(0, 5).reduce((x, y) => x + y, 0) / all * 100 : 0; }; // share of activity between 00:00 and 05:00
  const size = s => Math.log(1 + (s.chats || 0) + (s.sessions || 0));
  const near = (x, y, span) => 1 - Math.min(1, Math.abs(x - y) / span);
  return Math.round(100 * (0.45 * rhythm + 0.15 * (a.persona === b.persona ? 1 : 0) + 0.15 * near(mix(a), mix(b), 1) + 0.1 * near(late(ha), late(hb), 50) + 0.15 * near(size(a), size(b), 3)));
}

// ---------- Slide pieces ----------
const stk = (text, d, cls = "") => `<span class="stk ${cls}" style="--d:${d}">${esc(text)}</span>`;

function calGrid(R) {
  const jan1 = new Date(Date.UTC(R.year, 0, 1)), lead = jan1.getUTCDay(), n = (R.year % 4 === 0 && R.year % 100 !== 0) || R.year % 400 === 0 ? 366 : 365;
  const max = Math.max(1, ...Object.values(R.byDay).map(a => a.length));
  let h = "<i style=\"visibility:hidden\"></i>".repeat(lead);
  for (let d = 0; d < n; d++) {
    const x = new Date(jan1.getTime() + d * 864e5), k = `${R.year}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`, c = R.byDay[k] ? R.byDay[k].length : 0;
    h += c ? `<i class="l${c / max > 0.66 ? 3 : c / max > 0.33 ? 2 : 1} pop" style="--t:${(0.5 + d / n * 1.2).toFixed(2)}s"></i>` : "<i></i>";
  }
  return `<div class="cal in" style="--d:.2">${h}</div>`;
}
function monthBars(R) {
  const max = Math.max(1, ...R.byMonth);
  return `<div class="months in" style="--d:.35">${R.byMonth.map((v, i) => `<div class="${i === R.topMonth ? "hot" : ""}"><small>${v || ""}</small><b data-h="${(v / max * 100).toFixed(1)}"></b><span>${L().mon[i]}</span></div>`).join("")}</div>`;
}
function clock(R) {
  const max = Math.max(1, ...R.byHour);
  let p = "";
  for (let h = 0; h < 24; h++) {
    const a = h / 24 * Math.PI * 2 - Math.PI / 2, r0 = 62, r1 = r0 + 6 + 64 * (R.byHour[h] / max), hot = (h - R.peak + 24) % 24 < 3;
    p += `<line pathLength="1" style="--i:${h}" x1="${(150 + r0 * Math.cos(a)).toFixed(1)}" y1="${(150 + r0 * Math.sin(a)).toFixed(1)}" x2="${(150 + r1 * Math.cos(a)).toFixed(1)}" y2="${(150 + r1 * Math.sin(a)).toFixed(1)}" stroke="${hot ? "#d4ff3a" : "currentColor"}" stroke-width="10" stroke-linecap="round" opacity="${R.byHour[h] ? 1 : 0.2}"/>`;
  }
  for (const h of [0, 6, 12, 18]) { const a = h / 24 * Math.PI * 2 - Math.PI / 2; p += `<text x="${150 + 148 * Math.cos(a)}" y="${150 + 148 * Math.sin(a) + 5}" text-anchor="middle" font-size="14" fill="currentColor" opacity=".7">${pad(h)}:00</text>`; }
  p += `<text x="150" y="146" text-anchor="middle" font-size="30" font-family="Archivo Black" fill="currentColor">${pad(R.peak)}–${pad((R.peak + 3) % 24)}</text><text x="150" y="170" text-anchor="middle" font-size="13" fill="currentColor" opacity=".7">${te("s_clock_peak")}</text>`;
  return `<div class="clock in"><svg viewBox="0 0 300 300" role="img">${p}</svg></div>`;
}
function bubbles(R) {
  const arr = Object.entries(R.cats).sort((a, b) => b[1] - a[1]).slice(0, 7), max = arr[0][1], small = innerWidth < 600;
  return `<div class="bubbles">${arr.map(([k, v], i) => {
    const sz = Math.round((small ? 58 : 80) + (small ? 84 : 110) * Math.sqrt(v / max)), c = CAT_COLORS[k] || CAT_COLORS.other;
    return `<div class="bub in" style="--d:${(0.2 + i * 0.12).toFixed(2)};width:${sz}px;height:${sz}px;background:${c};color:${LIGHT.has(c) ? "#121212" : "#fff"}"><div><span>${fmt(v)}</span>${esc(L().cats[k] || k)}</div></div>`;
  }).join("")}</div>`;
}
// Badges are listed with their meaning spelled out; the short codes alone say nothing to a newcomer.
function badgeWall(owned) {
  const locked = BADGE_IDS.filter(b => !owned.includes(b));
  if (!owned.length) return `<p class="lead in">${te("no_badges")}</p>`;
  return `<div class="badges">${owned.map((b, i) => { const [g, n, d] = L().badges[b]; return `<div class="badge in" style="--d:${(0.15 + i * 0.05).toFixed(2)}"><i>${esc(g)}</i><div><b>${esc(n)}</b><small>${esc(d)}</small></div></div>`; }).join("")}</div>
    ${locked.length ? `<p class="small in" style="--d:1.1">${te("locked")}: ${esc(locked.map(b => L().badges[b][1]).join(", "))}</p>` : ""}`;
}
// The deck at the end: one card per variant. Every variant draws from the card data plus S.x, extra numbers that
// only ever go into images made on this device. Publishing sends toShare() and nothing from S.x.
let CARD = 0, FMT = "post", NICK = "", CAP = null, LINK = null, publishing = null;
const CARDS = [
  { k: "class", ok: () => true },
  { k: "clock", ok: () => true },
  { k: "streak", ok: S => S.streak >= 2 },
  { k: "top", ok: S => !!S.x && (S.x.tools.length >= 3 || S.x.cmds.length >= 3) },
  { k: "receipt", ok: S => !!S.x },
  { k: "term", ok: S => !!S.x && S.sessions > 0 },
  { k: "holo", ok: S => !!S.x },
  { k: "grid", ok: S => !!S.x && S.days >= 7 }
];
const deckOf = S => CARDS.map((c, i) => (c.ok(S) ? i : -1)).filter(i => i >= 0);
const cardSlot = (cls = "") => `<div class="cardwrap ${cls}"><div class="tilt"><img class="cardimg" data-card alt="" draggable="false"><i class="glare" aria-hidden="true"></i></div></div>`;
function deckHTML(S) {
  const ids = deckOf(S);
  if (!ids.includes(CARD)) CARD = ids[0];
  return `<div class="deck in" style="--d:.1">
    <div class="deck-track" tabindex="0" role="listbox" aria-label="${te("cv_pick")}">${ids.map((i, n) => `<div class="deck-card${i === CARD ? " cur" : ""}" role="option" aria-selected="${i === CARD}" data-i="${i}" style="--k:${n}" aria-label="${te("cv_" + CARDS[i].k)}"><div class="cf"><div class="cardwrap"><div class="tilt"><img class="cardimg" data-card="${i}" alt="" draggable="false"><i class="glare" aria-hidden="true"></i></div></div></div></div>`).join("")}</div>
    <div class="deck-bar"><button class="deck-arrow" type="button" data-act="deck" data-v="-1" aria-label="${te("deck_prev")}">‹</button>
      <div class="deck-label" aria-live="polite"><b id="deckname">${te("cv_" + CARDS[CARD].k)}</b><span class="deck-dots" aria-hidden="true">${ids.map(i => `<i data-i="${i}" class="${i === CARD ? "on" : ""}"></i>`).join("")}</span></div>
      <button class="deck-arrow" type="button" data-act="deck" data-v="1" aria-label="${te("deck_next")}">›</button></div>
  </div>`;
}
// Numbers the variants show that the published card does not carry.
function cardExtras(R) {
  const c = R.cc, D = c && c.detail, max = Math.max(1, ...Object.values(R.byDay).map(a => a.length));
  return {
    tools: c ? c.topTools.slice(0, 5) : [], cmds: D ? D.commands.filter(([k]) => k !== "other").slice(0, 5) : [],
    hours: R.hours, prompts: c ? c.prompts : 0, msgs: R.msgs, added: D ? D.added : 0, removed: D ? D.removed : 0, inTok: D ? D.inTok : 0,
    cost: D && D.cost ? D.cost.reduce((a, r) => a + r[1], 0) : 0, prs: D ? D.prs : 0, work: D ? Math.round(D.workMins / 60) : 0, apps: c ? c.apps.length : 0,
    grid: Object.fromEntries(Object.entries(R.byDay).map(([k, a]) => [k, Math.max(1, Math.ceil(a.length / max * 4))])), sFrom: R.streak.from || "", sTo: R.streak.to || ""
  };
}

function resultCoverage(R) {
  if (R.preset) return "";
  const { code, details, chat } = R.coverage;
  const full = k => dateLabel(k) + " " + k.slice(0, 4);
  const range = r => r.from === r.to ? full(r.from) : full(r.from) + " – " + full(r.to);
  const row = (label, value) => `<div><dt>${te(label)}</dt><dd>${esc(value)}</dd></div>`;
  const swept = !R.demo && code && details && Date.parse(details.from) - Date.parse(code.from) > 7 * 864e5;
  return `<aside class="result-coverage in" aria-labelledby="result-coverage-heading"><h3 id="result-coverage-heading">${te("range_h")}</h3><dl>
    ${code ? row("range_cc", range(code)) + row("range_details", details ? range(details) : t("range_no_details")) : ""}
    ${chat ? row("range_chat", range(chat)) : ""}
  </dl>${swept ? `<div class="cov-keep"><span>${te("range_keep")}</span><code>npx --yes wrapped-for-claude --keep-year</code><button class="ghost" type="button" data-act="copycmd">${te("copy")}</button></div>` : ""}</aside>`;
}
function foeMatchHTML(R) {
  if (R.demo || R.preset || !SERVER) return "";
  const foe = loadFoe();
  if (!foe) return "";
  const mine = cleanMine(toShare(R, R.name));
  if (!mine || JSON.stringify(mine) === JSON.stringify(foe.share)) return "";
  const p = twin(mine, foe.share), kin = L().tw[p >= 85 ? 0 : p >= 70 ? 1 : p >= 50 ? 2 : 3], who = foe.name || t("anon");
  return `<div class="foe-match in" style="--d:1.0"><div><b>${te("tw_h", { name: who })} · ${te("tw_pct", { p })}</b><small>${esc(kin)}</small></div><button class="btn" type="button" data-act="openfoe">${te("foe_btn")}</button></div>`;
}
function buildSlides(R) {
  const s = [], name = R.name || t("hey");
  let ch = 1, src = "";
  const add = (key, cls, fx, mood, html, extra) => s.push({ key, cls, fx, mood, ch, html: html + (src ? `<p class="srcl in" style="--d:1.2">${esc(src)}</p>` : ""), ...extra });
  const pieces = [R.coverage.code && t("src_cc_p"), R.chats && t("src_chat")].filter(Boolean).join(" + ");

  // 1. Your year
  add("intro", "c-ink", ["blobs", "marq:" + R.year], 0, `${W.seal(t("seal", { year: R.year }), "’" + String(R.year).slice(2))}<p class="k in">${te("s_intro_k", { name })}</p><h1 class="big kin">${te("s_intro_h", { year: R.year })}</h1>
    <p class="small in" style="--d:.9">${te("s_intro_s")}</p>`);
  src = t("src_year", { s: pieces, year: R.year });
  const tot = [];
  if (R.chats) tot.push(t("n_chats", { n: fmt(R.chats) }));
  if (R.cc) tot.push(t("n_sessions", { n: fmt(R.cc.sessions) }));
  tot.push(t("n_days", { n: fmt(R.days) }));
  if (R.msgs) tot.push(t("n_msgs", { n: short(R.msgs) }));
  add("total", "c-tomato", "rays", 2, `<p class="k in">${te("s_hours_k")}</p><div class="big huge"><span data-count="${R.hours}">0</span></div><div class="unit in" style="--d:.2">${te("hours_u")}</div>
    <div class="stks">${tot.map((x, i) => stk(x, (0.9 + i * 0.12).toFixed(2))).join("")}</div><p class="small in" style="--d:1.1">${te("est")}</p>`);
  add("cal", "c-ink", "dots", 1, `<p class="k in">${te("s_cal_k")}</p><h2 class="kin">${te("s_cal_h", { month: L().monl[R.topMonth] })}</h2>${calGrid(R)}${monthBars(R)}
    <div class="stks">${R.streak.len > 1 ? stk(t("streak", { n: R.streak.len }), 1.1) : ""}${R.gap >= 3 ? stk(t("gap", { n: R.gap }), 1.2) : ""}${R.first ? stk(t("since", { d: dateLabel(R.first) + (+R.first.slice(0, 4) < R.year ? " " + R.first.slice(0, 4) : "") }), 1.3, "dark") : ""}</div>`);
  const bd = R.byDay[R.busiest], bdTop = [...bd.filter(e => e.kind === "chat"), ...bd.filter(e => e.kind !== "chat" && !e.noHour)].slice(0, 4).sort((a, b) => a.d - b.d), bdChats = bd.filter(e => e.kind === "chat").length;
  add("busy", "c-lime", "stripes", 2, `<p class="k in">${te("s_busy_k")}</p><h2 class="kin">${esc(dateLabel(R.busiest))}</h2>
    <ul class="list">${bdTop.map((e, i) => `<li class="in" style="--d:${(0.3 + i * 0.1).toFixed(2)}"><time>${hm(e.d)}</time><span>${esc(e.kind === "code" ? t("session") + (e.tools ? ` · ${fmt(e.tools)} ${t("l_tools")}` : "") : e.title || t("untitled"))}</span></li>`).join("")}</ul>
    ${bd.length > 1 ? `<div class="stks">${stk(t(bdChats === bd.length ? "busy_chat" : bdChats ? "busy_mix" : "busy_code", { n: fmt(bd.length) }), 0.8, "dark")}</div>` : ""}`);
  add("clock", "c-cobalt", "orbit", 1, `<p class="k in">${te("s_clock_k")}</p><h2 class="kin">${te("s_clock_h", { dow: L().dows[R.topDow], h: pad(R.peak) })}</h2>${clock(R)}
    <div class="stks">${stk(t(R.owl ? "owl" : "lark"), 1.1, "dark")}${stk(t(R.weekendPerson ? "wkend" : "wkday"), 1.2)}${R.night.length ? stk(t("night", { n: R.night.length }), 1.3) + stk(t("latest", { t: hm(R.latest.d) }), 1.4) : ""}</div>`);

  // 3. How you work with Claude
  ch = 3;
  if (R.cc) {
    const c = R.cc, D = c.detail, max = c.topTools[0] ? c.topTools[0][1] : 1, lev = c.perPrompt >= 2 ? Math.round(c.perPrompt) : 0;
    src = D ? t("src_tr", { from: dateLabel(D.from), to: dateLabel(D.to) }) : t("src_year", { s: t("src_cc_p"), year: R.year });
    add("cc", "c-ink", ["dots", "blobs"], 2, `<p class="k in">${te("s_cc_k")}</p><h2 class="kin">${te("s_cc_h", { n: fmt(c.sessions) })}</h2>
      <div class="grid3"><div class="fig in" style="--d:.2"><b>${short(c.prompts)}</b>${te("cc_prompts")}</div><div class="fig in" style="--d:.3"><b>${short(c.tools)}</b>${te("cc_tools")}</div><div class="fig in" style="--d:.4"><b>${c.outTok ? short(c.outTok) : Math.round(c.mins / 60)}</b>${te(c.outTok ? "cc_tok" : "cc_hours")}</div></div>
      ${c.topTools.length ? `<div class="bars in" style="--d:.5">${c.topTools.slice(0, 5).map(([n, v]) => `<div><span>${esc(n)}</span><i data-w="${(v / max * 100).toFixed(1)}"></i><b>${fmt(v)}</b></div>`).join("")}</div>` : ""}
      ${lev || D?.subTools ? `<div class="stks">${lev ? stk(`×${lev} ${t("cc_lev")}`, 1.3) : ""}${D?.subTools ? stk(t("cc_sub", { n: short(D.subTools) }), 1.4) : ""}</div>` : ""}`);
    if (D && D.autopilot >= 10) add("auto", "c-lime", "rays", 3, `<p class="k in">${te("s_auto_k")}</p><div class="big huge"><span data-count="${D.autopilot}">0</span></div><div class="unit in" style="--d:.2">${te("auto_u")}</div>
      ${c.models.length ? `<div class="chips">${c.models.map(([m], i) => `<span class="chip in" style="--d:${(1 + i * 0.07).toFixed(2)};font-size:15px">${esc(m.replace(/^claude-/, ""))}</span>`).join("")}</div>` : ""}`);
    const cmds = D ? D.commands.filter(([k]) => k !== "other").slice(0, 5) : [];
    if (cmds.length >= 3) add("cmds", "c-paper", "stripes", 2, `<p class="k in">${te("s_cmd_k")}</p><h2 class="kin">${te("s_cmd_h", { cmd: cmds[0][0], n: fmt(cmds[0][1]) })}</h2>
      <div class="bars in" style="--d:.5">${cmds.map(([n, v]) => `<div><span><code>${esc(n)}</code></span><i data-w="${(v / cmds[0][1] * 100).toFixed(1)}"></i><b>${fmt(v)}</b></div>`).join("")}</div>`);
    if (D && D.subagents + D.planMode + D.interrupts + D.compactions > 0) add("habits", "c-cobalt", "orbit", 1, `<p class="k in">${te("s_hab_k")}</p>
      <div class="grid2">${[["subagents", "hab_sub"], ["planMode", "hab_plan"], ["interrupts", "hab_esc"], ["compactions", "hab_comp"]].map(([k, l], i) => `<div class="fig in" style="--d:${(0.15 + i * 0.12).toFixed(2)}"><b><span data-count="${D[k]}">0</span></b>${te(l)}</div>`).join("")}</div>`);
    if (D && D.workMins >= 30) {
      const eff = D.effort[0] ? D.effort[0][0] : "";
      add("work", "c-tomato", ["rays", "dots"], 2, `<p class="k in">${te("s_work_k")}</p><div class="big huge"><span data-count="${Math.round(D.workMins / 60)}">0</span></div><div class="unit in" style="--d:.2">${te("work_u")}</div>
        <div class="stks">${[D.thinkMins >= 60 ? t("think", { n: fmt(Math.round(D.thinkMins / 60)) }) : "", D.longestTurn >= 2 ? t("longest_turn", { n: fmt(D.longestTurn) }) : "", eff ? t("effort_top", { e: eff }) : "", D.inTok >= 1e6 ? t("tok_read", { n: short(D.inTok) }) : ""].filter(Boolean).map((x, i) => stk(x, (0.8 + i * 0.12).toFixed(2), i === 3 ? "dark" : "")).join("")}</div>`);
    }
    const cost = D && D.cost ? D.cost.reduce((a, r) => a + r[1], 0) : 0;
    if (cost >= 1) add("cost", "c-lime", ["dots", "marq:$"], 2, `<p class="k in">${te("s_cost_k")}</p><div class="big huge money" style="--len:${usd(Math.round(cost)).length}">$<span data-count="${Math.round(cost)}">0</span></div><div class="unit in" style="--d:.2">${te("cost_u")}</div>
      <div class="stks">${D.cost.slice(0, 3).map(([m, v], i) => stk(`${m.replace(/^claude-/, "").replace(/-\d{8}$/, "")} · ${usd(v)}`, (0.8 + i * 0.12).toFixed(2), i ? "" : "dark")).join("")}</div>
      <p class="small in" style="--d:1.1">${te("cost_note")}</p>`);
    if (D && D.added >= 50) add("lines", "c-ink", ["stripes", "marq:+" + fmt(D.added)], 3, `<p class="k in">${te("s_lines_k")}</p><div class="big huge diff"><span class="plus">+</span><span data-count="${D.added}">0</span></div><div class="unit in" style="--d:.2">${te("lines_u")}</div>
      <div class="stks">${[D.removed ? "−" + t("lines_rm", { n: fmt(D.removed) }) : "", D.files ? t("files_new", { n: fmt(D.files) }) : "", D.prs ? t("n_prs", { n: fmt(D.prs) }) : "", D.images ? t("n_images", { n: fmt(D.images) }) : "", D.searches ? t("n_searches", { n: fmt(D.searches) }) : ""].filter(Boolean).map((x, i) => stk(x, (0.8 + i * 0.12).toFixed(2))).join("")}</div>`, { burst: D.added >= 10000 });
    const X = c.x, apps = c.apps;
    if (apps.length >= 2 || (apps.length && (X.desktop || X.cowork))) {
      const amax = apps[0][1], appName = k => L().app[k] || k;
      src = t("src_year", { s: t("src_cc_p"), year: R.year });
      add("apps", "c-lime", "orbit", 1, `<p class="k in">${te("s_apps_k")}</p><h2 class="kin">${apps.length > 1 ? te("s_apps_h", { k: apps.length, n: fmt(apps.reduce((a, x) => a + x[1], 0)) }) : te("s_apps_h1", { app: appName(apps[0][0]) })}</h2>
        <div class="bars in" style="--d:.5">${apps.map(([k, v]) => `<div><span>${esc(appName(k))}</span><i data-w="${(v / amax * 100).toFixed(1)}"></i><b>${fmt(v)}</b></div>`).join("")}</div>
        <div class="stks">${[X.startups ? t("launches", { n: fmt(X.startups) }) : "", X.turns ? t("app_turns", { n: fmt(X.turns) }) : "", X.sides ? t("sides", { n: fmt(X.sides) }) : ""].filter(Boolean).map((x, i) => stk(x, (1 + i * 0.12).toFixed(2), i === 1 ? "dark" : "")).join("")}</div>`);
    }
    const kit = [["skills", "kit_skills"], ["skillRuns", "kit_runs"], ["plugins", "kit_plugins"], ["routines", "kit_routines"], ["queued", "kit_queued"]].filter(([k]) => X[k] > 0).slice(0, 4);
    if (kit.length >= 2 || X.buddy) {
      src = t("src_app");
      add("kit", "c-pink", ["blobs", "dots"], 2, `<p class="k in">${te("s_kit_k")}</p>
        <div class="grid2">${kit.map(([k, l], i) => `<div class="fig in" style="--d:${(0.15 + i * 0.12).toFixed(2)}"><b><span data-count="${X[k]}">0</span></b>${te(l)}</div>`).join("")}</div>
        ${X.buddy ? `<div class="stks">${stk(t("buddy", { name: X.buddy, d: X.buddyDay ? dateLabel(X.buddyDay) + " " + X.buddyDay.slice(0, 4) : "" }).replace(/\s+$/, ""), 1.1, "dark")}</div>` : ""}`);
    }
  }

  // 4. Chats
  ch = 4;
  src = t("src_chats", { year: R.year });
  if (R.chats) {
    add("cats", "c-paper", "blobs", 2, `<p class="k in">${te("s_cat_k")}</p><h2 class="kin">${esc(L().cats[R.topCat] || "")}</h2>${bubbles(R)}`);
    if (R.longest && R.longest.n >= 10) add("long", "c-ink", "rings", 1, `<p class="k in">${te("s_long_k")}</p><h2 class="in" style="--d:.1;font-size:clamp(24px,5.4vw,40px)">“${esc((R.longest.title || t("untitled")).slice(0, 70))}”</h2>
      <div class="big huge"><span data-count="${R.longest.n}">0</span></div><div class="unit in" style="--d:.2">${te("msgs_u")}</div>`);
    if (R.firstChat) add("ends", "c-tomato", "waves", 1, `<p class="k in">${te("s_ends_k")}</p>
      <ul class="list"><li class="in" style="--d:.3"><time>${esc(dateLabel(dayKey(R.firstChat.d)))}</time><span>${te("ends_first", { year: R.year })}: “${esc((R.firstChat.title || t("untitled")).slice(0, 60))}”</span></li>
      ${R.lateChat ? `<li class="in" style="--d:.45"><time>${hm(R.lateChat.d)}</time><span>${te("ends_late")}: “${esc((R.lateChat.title || t("untitled")).slice(0, 60))}”</span></li>` : ""}</ul>`);
    if (R.topWords.length >= 5) add("words", "c-pink", "marq:" + R.topWords[0][0], 2, `<p class="k in">${te("s_words_k")}</p><h1 class="big kin">“${esc(R.topWords[0][0])}”</h1>
      <div class="chips">${R.topWords.slice(1).map(([w, n], i) => `<span class="chip in" style="--d:${(0.5 + i * 0.07).toFixed(2)}">${esc(w)}<small>${fmt(n)}</small></span>`).join("")}</div>`);
    if (R.words >= 100 && R.aiWords > R.words) add("ratio", "c-ink", "rays", 2, `<p class="k in">${te("s_ratio_k")}</p><h2 class="kin">${te("s_ratio_h", { x: (R.aiWords / R.words).toFixed(1) })}</h2>
      <div class="stks">${stk(t("ratio_you", { n: short(R.words) }), 0.8)}${stk(t("ratio_ai", { n: short(R.aiWords) }), 0.95)}${R.artifacts ? stk(t("artifacts", { n: fmt(R.artifacts) }), 1.1) : ""}</div>`);
    if (R.thanks + R.please + R.fixes >= 5) add("manners", "c-lime", "waves", 1, `<p class="k in">${te("s_man_k")}</p>
      <div class="grid3">${[["thanks", "man_thanks"], ["please", "man_please"], ["fixes", "man_fix"]].map(([k, l], i) => `<div class="fig in" style="--d:${0.1 + i * 0.15}"><b>×<span data-count="${R[k]}">0</span></b>${te(l)}</div>`).join("")}</div>
      <div class="stks">${stk(t(R.thanks + R.please >= R.fixes * 2 ? "man_v1" : R.fixes > R.thanks + R.please ? "man_v2" : "man_v3"), 1.1)}</div>`);
  } else if (LOCAL && !R.demo) {
    src = "";
    add("chatwait", "c-paper", "dots", 0, `<div id="chatwait"><p class="k in">${te("s_wait_k")}</p><h2 class="kin">${te("s_wait_h")}</h2><p class="lead in" style="--d:.4">${te("s_wait_p")}</p></div>`);
  }
  if (PRESET && PRESET.slides && !R.demo && R.preset) {
    for (const x of PRESET.slides(R, { W, esc, stk, fmt })) { const i = s.findIndex(y => y.key === x.after); s.splice(i < 0 ? s.length : i + 1, 0, x); }
  }

  // 6. You
  ch = 6;
  src = "";
  add("badges", "c-cobalt", "dots", 2, `<p class="k in">${te("s_badges_k")}</p><h2 class="kin">${te("s_badges_h", { n: R.badges.length, total: BADGE_IDS.length })}</h2>${badgeWall(R.badges)}`, { burst: R.badges.length > 0 });
  const P = personaOf(R), q = R.quad, cell = k => `<i class="${R.persona === k ? "on" : ""}">${esc(L().personas[k][0])}</i>`;
  const grid = q.code ? `<div class="quad in" style="--d:.6"><span></span><b>${te("q_hands")}</b><b>${te("q_del")}</b><b>${te("q_day")}</b>${cell("pair_programmer")}${cell("daylight_commander")}<b>${te("q_night")}</b>${cell("midnight_tinkerer")}${cell("night_shift_architect")}</div>` : "";
  add("persona", "c-paper", "rays", 3, `${W.seal(P[0], String(R.level))}<p class="k in">${te("s_class_k")}</p><h1 class="big kin" style="font-size:clamp(34px,9vw,76px)">${esc(P[0])}</h1><p class="lead in" style="--d:.5">${esc(P[1])}</p>
    ${R.mod ? `<div class="stks">${stk("+ " + L().mods[R.mod], 0.6, "dark")}</div>` : ""}${grid}
    <div class="xp in" style="--d:.8"><i data-w="${Math.round((R.xp - R.prevXp) / (R.nextXp - R.prevXp) * 100)}"></i></div><p class="small in" style="--d:.9">${te("lvl_line", { n: R.level, title: levelTitle(R.level), xp: fmt(R.xp) })}</p>`, { burst: true });
  const half = R.demo || R.preset ? "" : !R.chats ? "half_cc" : !R.coverage.code ? "half_chat" : "";
  add("final", "c-ink", "blobs", 2, `${deckHTML(cardData(R, R.name))}
    <div class="share in" style="--d:.9">
      <button class="btn lime sharebtn" type="button" data-act="sheet">${te("sh_open")} <span aria-hidden="true">↗</span></button>
      <div class="row"><button class="btn" type="button" data-act="img">${te("sh_img")}</button><button class="btn alt" type="button" data-act="again">${te("sh_again")}</button></div>
      ${R.demo && SERVER && !LOCAL ? `<button class="btn" type="button" data-act="add">${te("v_cta")}</button>` : half ? `<button class="btn addhalf" type="button" data-act="add" data-v="${half === "half_cc" ? "chat" : "cc"}">${te(half === "half_cc" ? "add_chats_btn" : "add_code_btn")}</button>` : ""}
    </div>${foeMatchHTML(R)}${resultCoverage(R)}`, { last: true });
  return s;
}

// ---------- Playing ----------
let CUR = null, SLIDES = [];
function play(R, sound = soundOn) {
  CUR = R;
  publishing = null;
  CARD = 0; FMT = "post"; NICK = R.name || ""; CAP = null; LINK = null;
  SLIDES = buildSlides(R);
  if (!R.demo && !R.preset) store.set("w4c-mine", JSON.stringify(toShare(R, R.name)));
  const kind = R.demo ? "demo" : "personal";
  const source = R.demo ? "demo" : R.coverage.code ? (R.chats ? "combined" : "code") : "chats";
  phase = kind + "_story";
  storyProgress = { story_kind: kind, story_source: source, slide_seen: 0, slide_count: SLIDES.length };
  track("wrapped_story_started", { kind, source });
  let completed = false;
  const returnFocus = document.activeElement;
  $("home").hidden = true;
  W.play(SLIDES, {
    labels: {
      pause: t("story_pause"), resume: t("story_resume"), sound: t("story_sound"),
      close: t("close"), previous: t("story_prev"), next: t("story_next"),
      position: (n, total) => t("story_position", { n, total }),
    },
    title: `Wrapped ${R.year}${R.name ? " · " + R.name : ""}`, sound, fmt,
    onSlide(slide) {
      storyProgress.slide_seen = W.index + 1;
      storyProgress.furthest_slide = Math.max(storyProgress.furthest_slide || 0, storyProgress.slide_seen);
      if (slide.last && !completed) {
        completed = true;
        phase = kind + "_card";
        track("wrapped_story_completed", { kind, source });
      }
    },
    onClose() {
      phase = kind + "_closed";
      $("home").hidden = false;
      if ($("sheet") && $("sheet").open) $("sheet").close();
      refreshSources();
      if (returnFocus instanceof HTMLElement && returnFocus.closest("#home")) returnFocus.focus({ preventScroll: true });
    },
  });
  initDeck();
  paintDeck();
}
const cardData = (R, name) => ({ ...toShare(R, name), personaText: R.personaText, x: cardExtras(R) });
const currentShare = () => cardData(CUR, NICK.trim());

// ---------- Drawing the card ----------
// Faces are split by character range, so the text itself has to be named for the right files to load before drawing.
const loadFonts = text => (document.fonts ? Promise.all(['400 40px "Archivo Black"', "800 30px Inter", "600 30px Inter", "400 30px Inter"].map(f => document.fonts.load(f, text))).catch(() => {}) : Promise.resolve());
// Every card is 1080x1350 (4:5, the size X and Instagram show whole) and is built from one kit: a coloured
// backdrop with two soft shapes and a dot screen, a header, stickers, a seal and a footer.
const up = s => String(s).toLocaleUpperCase(lang === "tr" ? "tr-TR" : "en-US");
function cardKit(S) {
  const T0 = THEMES[S.persona] || THEMES.day_architect, WD = 1080, HT = 1350, X0 = 72, INNER = WD - 2 * X0;
  const c = document.createElement("canvas");
  c.width = WD; c.height = HT;
  const x = c.getContext("2d");
  const track = px => { if ("letterSpacing" in x) x.letterSpacing = px + "px"; };
  const fit = (txt, font, size, max, min) => { for (;;) { x.font = font.replace("%", size); if (size <= min || x.measureText(txt).width <= max) return size; size -= 2; } };
  const wrap = (txt, max) => { const lines = []; let line = ""; for (const w of String(txt).split(/\s+/)) { const next = line ? line + " " + w : w; if (line && x.measureText(next).width > max) { lines.push(line); line = w; } else line = next; } if (line) lines.push(line); return lines; };
  const rr = (x0, y0, w, h, r) => { x.beginPath(); x.moveTo(x0 + r, y0); x.arcTo(x0 + w, y0, x0 + w, y0 + h, r); x.arcTo(x0 + w, y0 + h, x0, y0 + h, r); x.arcTo(x0, y0 + h, x0, y0, r); x.arcTo(x0, y0, x0 + w, y0, r); x.closePath(); };
  const blob = (cx, cy, r, color, alpha = 1) => { x.save(); x.globalAlpha = alpha; x.fillStyle = color; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.restore(); };
  const dots = (x0, y0, w, h, alpha = 0.11, gap = 30) => { x.save(); x.globalAlpha = alpha; x.fillStyle = T0.fg; for (let yy = y0 + gap / 2; yy < y0 + h; yy += gap) for (let xx = x0 + gap / 2; xx < x0 + w; xx += gap) { x.beginPath(); x.arc(xx, yy, 2.4, 0, Math.PI * 2); x.fill(); } x.restore(); };
  // A pill with a drop shadow, tilted a little like a sticker. Returns its width.
  const sticker = (text, px, py, bg, fg, deg, size = 30, maxW = INNER, h = 64) => {
    x.font = `800 ${size}px Inter`; track(0);
    const w = Math.min(maxW, x.measureText(text).width + 52);
    x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(deg * Math.PI / 180);
    x.fillStyle = "rgba(0,0,0,.22)"; rr(-w / 2 + 5, -h / 2 + 7, w, h, h / 2); x.fill();
    x.fillStyle = bg; rr(-w / 2, -h / 2, w, h, h / 2); x.fill();
    x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 0, 2, w - 40);
    x.restore(); x.textBaseline = "alphabetic";
    return w;
  };
  // Stickers laid out left to right, wrapping, at most `rows` rows. Returns the y below the last row.
  // With draw false it only counts the rows the list needs.
  const stickers = (list, y, rows = 2, size = 30, draw = true) => {
    const skins = [[T0.a, T0.at], [T0.b, T0.bt], [T0.fg, T0.bg]], tilt = [-2.2, 1.6, -1.1];
    let px = X0, row = 0;
    list.forEach((text, i) => {
      x.font = `800 ${size}px Inter`;
      const w = Math.min(INNER, x.measureText(text).width + 52);
      if (px > X0 && px + w > WD - X0) { px = X0; y += 78; row++; }
      if (row >= rows) return;
      if (draw) sticker(text, px, y, skins[i % 3][0], skins[i % 3][1], tilt[i % 3], size);
      px += w + 16;
    });
    return list.length ? Math.min(rows, row + 1) : 0;
  };
  // A round seal with its text running around the edge and a number in the middle.
  const seal = (cx, cy, r, num, around, bg, fg, deg = -12) => {
    x.save(); x.translate(cx, cy); x.rotate(deg * Math.PI / 180);
    x.fillStyle = "rgba(0,0,0,.22)"; x.beginPath(); x.arc(6, 9, r, 0, Math.PI * 2); x.fill();
    x.fillStyle = bg; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill();
    x.strokeStyle = fg; x.globalAlpha = 0.35; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, r - 46, 0, Math.PI * 2); x.stroke(); x.globalAlpha = 1;
    x.fillStyle = fg; x.font = "800 23px Inter"; track(0); x.textAlign = "center"; x.textBaseline = "middle";
    const rad = r - 24, unit = up(around) + "  ·  ";
    let s = unit;
    while (x.measureText(s + unit).width < Math.PI * 2 * rad) s += unit;
    const scale = Math.PI * 2 * rad / x.measureText(s).width;
    let a = 0;
    for (const ch of s) {
      const cw = x.measureText(ch).width * scale / rad;
      x.save(); x.rotate(a + cw / 2); x.translate(0, -rad); x.fillText(ch, 0, 0); x.restore();
      a += cw;
    }
    fit(num, '400 %px "Archivo Black"', Math.round(r * 0.8), (r - 54) * 2, 30); x.fillText(num, 0, 6);
    x.restore(); x.textBaseline = "alphabetic"; x.textAlign = "left";
  };
  const header = () => {
    x.textBaseline = "alphabetic"; x.textAlign = "left"; x.fillStyle = T0.fg; x.font = "800 26px Inter"; track(5);
    x.fillText("WRAPPED FOR CLAUDE", X0, 104); track(0);
    const year = String(S.year);
    x.font = '400 30px "Archivo Black"';
    const yw = x.measureText(year).width + 44;
    x.fillStyle = T0.fg; rr(WD - X0 - yw, 66, yw, 52, 26); x.fill();
    x.fillStyle = T0.bg; x.textAlign = "center"; x.fillText(year, WD - X0 - yw / 2, 103); x.textAlign = "left";
  };
  const kicker = (text, y) => { x.fillStyle = T0.fg; x.globalAlpha = 0.78; x.font = "800 26px Inter"; track(4); x.fillText(up(text), X0, y); track(0); x.globalAlpha = 1; };
  // Whose card it is on the left, where to make one on the right.
  const footer = () => {
    const who = [S.name, t("c_level", { n: S.level, title: levelTitle(S.level) })].filter(Boolean).join(" · "), made = `${t("c_made")} → ${SITE}`;
    x.fillStyle = T0.fg; x.globalAlpha = 0.25; x.fillRect(X0, HT - 104, INNER, 2); x.globalAlpha = 1;
    x.textAlign = "right"; const mw = (fit(made, "800 %px Inter", 26, INNER * 0.56, 18), x.measureText(made).width); x.fillText(made, WD - X0, HT - 52);
    x.textAlign = "left"; fit(who, "600 %px Inter", 26, INNER - mw - 24, 16); x.fillText(who, X0, HT - 52);
  };
  return { T0, WD, HT, X0, INNER, c, x, track, fit, wrap, rr, blob, dots, sticker, stickers, seal, header, kicker, footer };
}
const cardText = S => [S.name, t("c_level", { n: S.level, title: levelTitle(S.level) }), t("c_made"), SITE, t("cv_kicker"), t("cv_hours_k"), t("cv_streak_k"), "WRAPPED FOR CLAUDE LEVEL 0123456789:·→+×"].join(" ");

// The class card: the class as a poster, three numbers on a panel, the facts as stickers.
async function drawMain(S) {
  const P = personaOf(S), nums = cardNums(S), facts = highlights(S), mod = modOf(S) ? "+ " + modOf(S) : "";
  await loadFonts([cardText(S), P[0], P[1], mod, nums.flat().join(" "), facts.join(" "), levelTitle(S.level)].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  const panelH = 176, panelTop = HT - 104 - 36 - panelH;
  let top = 380;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(WD - 30, 140, 300, T0.a);
  K.blob(X0 + 60, panelTop + 30, 230, T0.b, 0.3);
  K.dots(0, 150, 640, 200);
  K.header();
  K.seal(WD - 196, 262, 104, String(S.level), t("c_level", { n: S.level, title: levelTitle(S.level) }), T0.b, T0.bt);

  // The class name, one word to a line, as large as the space below allows.
  const words = P[0].split(/\s+/).slice(0, 3), rows = K.stickers(facts, 0, 2, 27, false);
  const gapAfter = s => Math.max(64, Math.round(s * 0.3 + 44)), below = s => gapAfter(s) + 30 + (mod ? 92 : 20) + rows * 78 + 12;
  const nameEnd = s => top + 14 + s * 0.98 + (words.length - 1) * s * 0.92;
  let size = 150;
  for (const w of words) size = Math.min(size, K.fit(w, '400 %px "Archivo Black"', 150, INNER, 60));
  while (size > 60 && nameEnd(size) + below(size) > panelTop) size -= 4;
  top += Math.min(120, Math.max(0, panelTop - nameEnd(size) - below(size)) * 0.5); // share any spare room above and below
  K.kicker(t("cv_kicker"), top);
  x.fillStyle = T0.fg; x.font = `400 ${size}px "Archivo Black"`;
  let y = top + 14 + size * 0.98;
  words.forEach((w, i) => { if (i) y += size * 0.92; x.fillText(w, X0 - 4, y); });
  y += gapAfter(size);
  x.globalAlpha = 0.8; K.fit(P[1], "400 %px Inter", 34, INNER, 22); x.fillText(P[1], X0, y); x.globalAlpha = 1;
  y += 30;
  if (mod) { K.sticker(mod, X0, y, T0.fg, T0.bg, -1.5, 30); y += 92; } else y += 20;
  K.stickers(facts, y, 2, 27);

  // The three numbers.
  x.fillStyle = T0.fg; K.rr(X0, panelTop, INNER, panelH, 40); x.fill();
  const colW = INNER / 3;
  nums.forEach(([value, label], i) => {
    const cx = X0 + 36 + i * colW;
    x.fillStyle = T0.bg; K.fit(value, '400 %px "Archivo Black"', 72, colW - 48, 36); x.fillText(value, cx, panelTop + 96);
    x.globalAlpha = 0.72; K.fit(label, "600 %px Inter", 24, colW - 48, 15); x.fillText(label, cx, panelTop + 136); x.globalAlpha = 1;
  });
  K.footer();
  return K.c;
}

// The clock card: the 24 hours as a sunburst, peak hour in the middle.
async function drawClock(S) {
  const hours = /^[0-9]{24}$/.test(S.hours || "") ? S.hours : "0".repeat(24), digits = [...hours].map(Number), all = digits.reduce((a, b) => a + b, 0);
  const late = digits.reduce((a, v, h) => a + (h >= 20 || h < 6 ? v : 0), 0), night = all && late / all > 0.5, head = t(night ? "cv_night" : "cv_day");
  const chips = [S.nights > 0 ? t("night", { n: fmt(S.nights) }) : "", personaOf(S)[0]].filter(Boolean);
  await loadFonts([cardText(S), head, t("c_peak"), chips.join(" ")].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  const cx = WD / 2, cy = 768, r0 = 116, reach = 160, ang = h => h / 24 * Math.PI * 2 - Math.PI / 2;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(cx, cy, r0 + reach + 26, T0.fg, 0.07);
  K.dots(0, HT - 330, WD, 230, 0.1);
  K.header();
  K.kicker(t("cv_hours_k"), 196);
  x.fillStyle = T0.fg;
  const hs = K.fit(head, '400 %px "Archivo Black"', 82, INNER * 2, 40);
  K.wrap(head, INNER).slice(0, 2).forEach((line, i) => { K.fit(line, `400 %px "Archivo Black"`, hs, INNER, 40); x.fillText(line, X0, 196 + 92 + i * hs * 0.98); });

  // Faint guide rings, then one bar per hour.
  x.strokeStyle = T0.fg; x.lineWidth = 2;
  for (const r of [r0 - 26, r0 + reach + 26]) { x.globalAlpha = 0.18; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); }
  x.globalAlpha = 1; x.lineCap = "round"; x.lineWidth = 30;
  for (let h = 0; h < 24; h++) {
    const v = digits[h] / 9, a = ang(h), r1 = r0 + 16 + reach * v, peak = v && (h - S.peakHour + 24) % 24 < 3;
    x.globalAlpha = v ? 1 : 0.2; x.strokeStyle = peak ? T0.b : T0.fg;
    x.beginPath(); x.moveTo(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); x.lineTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); x.stroke();
  }
  x.globalAlpha = 1; x.textAlign = "center"; x.fillStyle = T0.fg; x.font = "800 26px Inter";
  for (const h of [0, 6, 12, 18]) { x.globalAlpha = 0.7; x.fillText(pad(h), cx + (r0 + reach + 56) * Math.cos(ang(h)), cy + (r0 + reach + 56) * Math.sin(ang(h)) + 9); }
  x.globalAlpha = 1; x.font = '400 62px "Archivo Black"'; x.fillText(pad(S.peakHour) + ":00", cx, cy + 16);
  x.globalAlpha = 0.72; x.font = "800 22px Inter"; K.track(4); x.fillText(up(t("c_peak")), cx, cy + 50); K.track(0); x.globalAlpha = 1;
  x.textAlign = "left";
  K.stickers(chips, HT - 104 - 44 - 78, 1, 28);
  K.footer();
  return K.c;
}

// The streak card: one big number with an echo, and the run of days as a grid.
async function drawStreak(S) {
  const P = personaOf(S), n = String(S.streak || 0), unit = t("cv_streak_u");
  const chips = [t("cv_days", { n: fmt(S.days) }), t("cv_badges", { n: fmt(S.badges.length) }), P[0]];
  await loadFonts([cardText(S), n, unit, chips.join(" ")].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(WD + 60, 1000, 300, T0.b, 0.35);
  K.dots(0, 140, WD, 520, 0.1);
  K.header();
  K.kicker(t("cv_streak_k"), 196);

  // The number three times over, offset, in both accents and the ink colour.
  const size = K.fit(n, '400 %px "Archivo Black"', 600, INNER - 40, 180), base = 196 + 40 + size * 0.74;
  for (const [dx, col] of [[22, T0.a], [11, T0.b], [0, T0.fg]]) { x.fillStyle = col; x.fillText(n, X0 - 8 + dx, base + dx); }
  let y = base + 22 + 104;
  x.fillStyle = T0.fg; K.fit(unit, '400 %px "Archivo Black"', 92, INNER, 40); x.fillText(unit, X0, y);

  // One square per day of the streak, seven to a row, up to five rows.
  y += 56;
  const sq = 46, gap = 12, cols = 7, shown = Math.min(+n, 35);
  for (let i = 0; i < shown; i++) {
    const gx = X0 + (i % cols) * (sq + gap), gy = y + Math.floor(i / cols) * (sq + gap);
    x.fillStyle = i === shown - 1 ? T0.b : T0.a; K.rr(gx, gy, sq, sq, 12); x.fill();
  }
  if (+n > 35) { x.fillStyle = T0.fg; x.font = '400 40px "Archivo Black"'; x.fillText("+" + (+n - 35), X0 + cols * (sq + gap) + 10, y + 4 * (sq + gap) + sq - 6); }

  // Chips stacked on the right of the grid.
  const gridW = cols * (sq + gap) + 120;
  const skins = [[T0.fg, T0.bg], [T0.a, T0.at], [T0.b, T0.bt]], tilt = [-2, 1.6, -1.2];
  chips.forEach((text, i) => {
    x.font = "800 28px Inter";
    const w = Math.min(INNER - gridW, x.measureText(text).width + 52);
    K.sticker(text, Math.max(X0 + gridW, WD - X0 - w), y + i * 82, skins[i][0], skins[i][1], tilt[i], 28, INNER - gridW);
  });
  K.footer();
  return K.c;
}
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const rarityOf = lv => (lv >= 35 ? 4 : lv >= 20 ? 3 : lv >= 10 ? 2 : lv >= 5 ? 1 : 0);
// A small seeded random, so the same card always draws the same sparkles and barcode.
const seeded = n => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

// Top 5: the tools (or commands) you leaned on most, numbered like a chart.
async function drawTop(S) {
  const cmd = S.x.tools.length < 3, list = (cmd ? S.x.cmds : S.x.tools).slice(0, 5), head = t(cmd ? "cv_cmd_k" : "cv_top_k");
  await loadFonts([cardText(S), head, list.map(([n]) => n).join(" ")].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(WD + 60, HT * 0.46, 360, T0.a, 0.85);
  K.dots(0, 140, WD, 160, 0.1);
  K.header();
  K.kicker(head, 196);
  const top = 236, bottom = HT - 104 - 36, rowH = (bottom - top) / 5, max = list[0][1];
  list.forEach(([name, v], i) => {
    const y = top + i * rowH, mid = y + rowH / 2, first = i === 0, ink = first ? T0.bg : T0.fg, nx = X0 + 150, nw = INNER - 170;
    if (first) { x.fillStyle = T0.fg; K.rr(X0 - 24, y + 8, INNER + 48, rowH - 16, 40); x.fill(); }
    x.fillStyle = ink; x.globalAlpha = first ? 1 : 0.4; x.font = '400 118px "Archivo Black"'; x.fillText(String(i + 1), X0 + 4, mid + 42); x.globalAlpha = 1;
    K.fit(name, '400 %px "Archivo Black"', first ? 70 : 58, nw, 28); x.fillText(name, nx, mid + 6);
    const bw = Math.max(18, (nw - 150) * v / max);
    x.fillStyle = first ? T0.a : T0.fg; x.globalAlpha = first ? 1 : 0.85; K.rr(nx, mid + 24, bw, 18, 9); x.fill();
    x.fillStyle = ink; x.globalAlpha = 0.78; x.font = "800 26px Inter"; x.fillText(short(v), nx + bw + 16, mid + 42); x.globalAlpha = 1;
  });
  K.footer();
  return K.c;
}

// The receipt: the year itemised on till paper, with a barcode and a stamp.
async function drawReceipt(S) {
  const X = S.x, P = personaOf(S), rows = [
    [t("rc_hours"), fmt(X.hours)], S.chats ? [t("l_chats"), fmt(S.chats)] : null, S.sessions ? [t("l_sess"), fmt(S.sessions)] : null, X.prompts ? [t("l_prompts"), short(X.prompts)] : null,
    S.tools ? [t("l_tools"), short(S.tools)] : null, X.added ? [t("rc_lines"), "+" + short(X.added)] : null, X.inTok ? [t("rc_tok"), short(X.inTok)] : null,
    X.cost >= 1 ? [t("rc_cost"), usd(X.cost)] : null, X.prs ? [t("rc_prs"), fmt(X.prs)] : null, [t("l_days"), fmt(S.days)], S.streak >= 2 ? [t("rc_streak"), fmt(S.streak)] : null
  ].filter(Boolean).slice(0, 10);
  const order = t("rc_order", { n: `${S.year}-${String(S.level).padStart(3, "0")}` }), paid = t("rc_paid");
  await loadFonts([cardText(S), t("rc_title"), order, rows.flat().join(" "), P[0], t("rc_total"), t("rc_thanks"), paid].join(" "));
  const K = cardKit(S), { T0, WD, HT, x } = K, PAPER = "#fbf8f1", INKP = "#1b1b1b";
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.dots(0, 0, WD, HT, 0.09, 36);
  K.blob(-40, 300, 260, T0.a, 0.9);
  K.blob(WD + 20, HT - 300, 240, T0.b, 0.7);
  const pw = 760, px = (WD - pw) / 2, py = 140, ph = HT - 104 - 44 - py, tooth = 22;
  x.save(); x.translate(WD / 2, py + ph / 2); x.rotate(-1.6 * Math.PI / 180); x.translate(-WD / 2, -(py + ph / 2));
  const paper = () => {
    x.beginPath(); x.moveTo(px, py + 10);
    for (let xx = px; xx < px + pw; xx += tooth) { x.lineTo(xx + tooth / 2, py); x.lineTo(Math.min(px + pw, xx + tooth), py + 10); }
    x.lineTo(px + pw, py + ph - 10);
    for (let xx = px + pw; xx > px; xx -= tooth) { x.lineTo(xx - tooth / 2, py + ph); x.lineTo(Math.max(px, xx - tooth), py + ph - 10); }
    x.closePath();
  };
  x.save(); x.shadowColor = "rgba(0,0,0,.32)"; x.shadowBlur = 50; x.shadowOffsetY = 24; x.fillStyle = PAPER; paper(); x.fill(); x.restore();
  const L0 = px + 56, R0 = px + pw - 56, cx = WD / 2, dash = y => { x.save(); x.strokeStyle = INKP; x.globalAlpha = 0.5; x.setLineDash([10, 9]); x.lineWidth = 3; x.beginPath(); x.moveTo(L0, y); x.lineTo(R0, y); x.stroke(); x.restore(); };
  x.fillStyle = INKP; x.textAlign = "center";
  let y = py + 96;
  K.fit("WRAPPED FOR CLAUDE", '400 %px "Archivo Black"', 50, R0 - L0, 30); x.fillText("WRAPPED FOR CLAUDE", cx, y);
  y += 46; x.font = "800 24px Inter"; K.track(5); x.fillText(t("rc_title") + " · " + S.year, cx, y); K.track(0);
  y += 40; x.globalAlpha = 0.65; x.font = `500 24px ${MONO}`; x.fillText(`${order} · ${S.name || t("anon")}`.slice(0, 44), cx, y); x.globalAlpha = 1;
  y += 34; dash(y); y += 58;
  x.font = `600 30px ${MONO}`;
  for (const [label, value] of rows) {
    x.textAlign = "left"; x.fillText(label.slice(0, 26), L0, y);
    x.textAlign = "right"; x.fillText(value, R0, y);
    const lw = x.measureText(label.slice(0, 26)).width, vw = x.measureText(value).width;
    x.globalAlpha = 0.35; x.textAlign = "left"; let dots = ""; while (x.measureText(dots + ".").width < R0 - L0 - lw - vw - 28) dots += "."; x.fillText(dots, L0 + lw + 14, y); x.globalAlpha = 1;
    y += 52;
  }
  y -= 14; dash(y); y += 70;
  x.textAlign = "left"; x.font = '400 46px "Archivo Black"'; x.fillText(t("rc_total"), L0, y);
  x.textAlign = "right"; x.font = '400 64px "Archivo Black"'; x.fillText(String(S.level), R0, y + 4);
  y += 44; x.textAlign = "left"; x.globalAlpha = 0.8; K.fit(`${P[0]} · ${levelTitle(S.level)}`, "800 %px Inter", 28, R0 - L0, 18); x.fillText(`${P[0]} · ${levelTitle(S.level)}`, L0, y); x.globalAlpha = 1;
  // Barcode from the card's own numbers.
  y += 40;
  const rnd = seeded(S.tools + S.days * 7 + S.level * 131 + S.year), bw = 520;
  for (let bx = cx - bw / 2; bx < cx + bw / 2;) { const w = 2 + Math.floor(rnd() * 7); if (rnd() > 0.38) x.fillRect(bx, y, w, 88); bx += w + 2 + Math.floor(rnd() * 4); }
  y += 128; x.textAlign = "center"; x.globalAlpha = 0.7; K.fit(t("rc_thanks"), "600 %px Inter", 24, R0 - L0, 16); x.fillText(t("rc_thanks"), cx, y); x.globalAlpha = 1;
  // The stamp.
  const stamp = T0.bg === "#ff5a36" ? "#2449ff" : "#ff5a36";
  x.save(); x.translate(R0 - 96, py + ph - 150); x.rotate(-14 * Math.PI / 180); x.globalAlpha = 0.85; x.strokeStyle = stamp; x.fillStyle = stamp; x.lineWidth = 6;
  x.font = '400 40px "Archivo Black"'; const sw = x.measureText(paid).width + 48; K.rr(-sw / 2, -42, sw, 84, 14); x.stroke(); x.textAlign = "center"; x.fillText(paid, 0, 15); x.restore();
  x.restore();
  x.textAlign = "left";
  K.footer();
  return K.c;
}

// The terminal: the year as the output of a command, with ASCII bars.
async function drawTerm(S) {
  const X = S.x, P = personaOf(S), G = "#d4ff3a", DIM = "#8b8b8b", TXT = "#ececec", PINK = "#ff8fc8", RED = "#ff6b5a";
  await loadFonts([cardText(S), P[0], t("cv_term_k")].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(WD - 80, 220, 300, T0.a, 0.9);
  K.blob(80, HT - 240, 220, T0.b, 0.5);
  K.header();
  const wx = X0 - 16, wy = 160, ww = INNER + 32, wh = HT - 104 - 36 - wy;
  x.save(); x.shadowColor = "rgba(0,0,0,.4)"; x.shadowBlur = 60; x.shadowOffsetY = 26; x.fillStyle = "#101012"; K.rr(wx, wy, ww, wh, 30); x.fill(); x.restore();
  x.fillStyle = "#1d1d21"; K.rr(wx, wy, ww, 66, 30); x.fill(); x.fillRect(wx, wy + 36, ww, 30);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => K.blob(wx + 40 + i * 36, wy + 33, 11, c));
  x.fillStyle = DIM; x.font = "600 22px Inter"; x.textAlign = "center"; x.fillText(`claude — wrapped — ${S.year}`, wx + ww / 2, wy + 41); x.textAlign = "left";
  const lx = wx + 44, lh = 55, kw = 15;
  let y = wy + 66 + 70;
  x.font = `600 31px ${MONO}`;
  const seg = (parts, yy) => { let px = lx; for (const [txt, col] of parts) { x.fillStyle = col; x.fillText(txt, px, yy); px += x.measureText(txt).width; } };
  const kv = (k, v, col = G) => { seg([[(k + " ").padEnd(kw, "."), DIM], [" " + v, col]], y); y += lh; };
  seg([["$ ", G], [`claude --wrapped ${S.year}`, TXT]], y); y += lh;
  seg([["✻ ", PINK], [t("cv_term_k") + "…", DIM]], y); y += lh * 1.35;
  kv("sessions", fmt(S.sessions));
  if (X.prompts) kv("prompts", fmt(X.prompts));
  kv("tool calls", fmt(S.tools));
  if (X.added) { seg([[("lines ").padEnd(kw, "."), DIM], [" +" + fmt(X.added), G], [X.removed ? "  −" + fmt(X.removed) : "", RED]], y); y += lh; }
  if (X.inTok) kv("tokens read", short(X.inTok));
  if (X.cost >= 1) kv("api value", usd(X.cost), PINK);
  kv("peak hour", pad(S.peakHour) + ":00");
  if (S.streak >= 2) kv("best streak", t("days_n", { n: S.streak }));
  kv("class", P[0].slice(0, 24), PINK);
  y += lh * 0.45;
  const bars = X.tools.slice(0, 4), bmax = bars[0] ? bars[0][1] : 1;
  for (const [n, v] of bars) {
    const name = n.length > 11 ? n.slice(0, 10) + "…" : n;
    seg([[name.padEnd(12), TXT], ["█".repeat(Math.max(1, Math.round(v / bmax * 14))), G], [" " + short(v), DIM]], y); y += lh;
  }
  y = Math.min(y + lh * 0.3, wy + wh - 40);
  seg([["$ ", G]], y); x.fillStyle = G; x.fillRect(lx + x.measureText("$ ").width, y - 26, 17, 32);
  K.footer();
  return K.c;
}

// The holo card: a collectible, with the level as its power, top tools as moves and a rarity from the level.
async function drawHolo(S) {
  const X = S.x, P = personaOf(S), r = rarityOf(S.level), rname = L().holo_r[r];
  const moves = (X.tools.length ? X.tools.slice(0, 3) : [[t("l_chats"), S.chats], [t("l_msgs"), X.msgs], [t("l_days"), S.days]].filter(m => m[1])).slice(0, 3);
  await loadFonts([cardText(S), P[0], rname, t("holo_moves"), t("holo_weak"), t("holo_weak_v"), moves.map(m => m[0]).join(" "), "LVL ★☆"].join(" "));
  const K = cardKit(S), { T0, WD, HT, x } = K;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.dots(0, 0, WD, HT, 0.1, 34);
  K.header();
  const fx0 = 84, fy = 150, fw = WD - 2 * fx0, fh = HT - 104 - 34 - fy, holo = x.createLinearGradient(fx0, fy, fx0 + fw, fy + fh);
  ["#ff8fc8", "#d4ff3a", "#7ee0c3", "#2449ff", "#ff8fc8", "#ffd23a"].forEach((c, i, a) => holo.addColorStop(i / (a.length - 1), c));
  x.save(); x.shadowColor = "rgba(0,0,0,.4)"; x.shadowBlur = 60; x.shadowOffsetY = 26; x.fillStyle = holo; K.rr(fx0, fy, fw, fh, 46); x.fill(); x.restore();
  const ix = fx0 + 22, iy = fy + 22, iw = fw - 44, ih = fh - 44, pd = 40;
  x.fillStyle = "#141414"; K.rr(ix, iy, iw, ih, 30); x.fill();
  // Name and level.
  x.fillStyle = "#fff"; K.fit(P[0], '400 %px "Archivo Black"', 54, iw - 2 * pd - 190, 26); x.fillText(P[0], ix + pd, iy + 82);
  x.textAlign = "right"; x.font = '400 66px "Archivo Black"'; x.fillStyle = T0.a === "#fff" ? "#d4ff3a" : T0.a; x.fillText(String(S.level), ix + iw - pd, iy + 86);
  const lvw = x.measureText(String(S.level)).width; x.font = "800 24px Inter"; x.fillStyle = "#fff"; x.globalAlpha = 0.7; x.fillText(t("holo_hp"), ix + iw - pd - lvw - 12, iy + 84); x.globalAlpha = 1; x.textAlign = "left";
  // The art window: your 24 hours as a burst, under a rainbow sheen and a few sparkles.
  const ax = ix + pd, ay = iy + 116, aw = iw - 2 * pd, ah = 396;
  x.save(); K.rr(ax, ay, aw, ah, 20); x.clip();
  const bg = x.createRadialGradient(ax + aw / 2, ay + ah / 2, 20, ax + aw / 2, ay + ah / 2, aw * 0.7); bg.addColorStop(0, T0.bg); bg.addColorStop(1, "#050505");
  x.fillStyle = bg; x.fillRect(ax, ay, aw, ah);
  const digits = /^[0-9]{24}$/.test(S.hours || "") ? [...S.hours].map(Number) : Array(24).fill(0), cx = ax + aw / 2, cy = ay + ah / 2;
  x.lineCap = "round"; x.lineWidth = 16;
  for (let h = 0; h < 24; h++) {
    const v = digits[h] / 9, a = h / 24 * Math.PI * 2 - Math.PI / 2, r0 = 58, r1 = r0 + 10 + 120 * v;
    x.strokeStyle = (h - S.peakHour + 24) % 24 < 3 && v ? "#ff8fc8" : "#d4ff3a"; x.globalAlpha = v ? 1 : 0.18;
    x.beginPath(); x.moveTo(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); x.lineTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); x.stroke();
  }
  x.globalAlpha = 1; x.fillStyle = "#fff"; x.textAlign = "center"; x.font = '400 34px "Archivo Black"'; x.fillText(pad(S.peakHour), cx, cy + 12); x.textAlign = "left";
  const rnd = seeded(S.level * 977 + S.days * 13 + S.year), star = (sx, sy, sr) => { x.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? sr * 0.28 : sr, a = i * Math.PI / 4; x.lineTo(sx + rr * Math.cos(a), sy + rr * Math.sin(a)); } x.closePath(); x.fill(); };
  x.fillStyle = "#fff";
  for (let i = 0; i < 10 + r * 6; i++) { x.globalAlpha = 0.4 + rnd() * 0.6; star(ax + rnd() * aw, ay + rnd() * ah, 4 + rnd() * 10); }
  const sheen = x.createLinearGradient(ax, ay, ax + aw, ay + ah);
  [["rgba(255,143,200,0)", 0], ["rgba(255,143,200,.35)", 0.35], ["rgba(212,255,58,.3)", 0.5], ["rgba(36,73,255,.3)", 0.65], ["rgba(36,73,255,0)", 1]].forEach(([c, o]) => sheen.addColorStop(o, c));
  x.globalAlpha = 1; x.globalCompositeOperation = "screen"; x.fillStyle = sheen; x.fillRect(ax, ay, aw, ah); x.globalCompositeOperation = "source-over";
  x.restore();
  x.strokeStyle = "rgba(255,255,255,.5)"; x.lineWidth = 3; K.rr(ax, ay, aw, ah, 20); x.stroke();
  // Rarity strip.
  let y = ay + ah + 30;
  const strip = `${"★".repeat(r + 1)}${"☆".repeat(4 - r)}  ${up(rname)} · ${S.year}`;
  x.font = "800 24px Inter"; const sw = x.measureText(strip).width + 48;
  x.fillStyle = holo; K.rr(ax + (aw - sw) / 2, y, sw, 52, 26); x.fill();
  x.fillStyle = INK; x.textAlign = "center"; x.fillText(strip, ax + aw / 2, y + 35); x.textAlign = "left";
  // Moves.
  y += 104; x.fillStyle = "#fff"; x.globalAlpha = 0.6; x.font = "800 22px Inter"; K.track(4); x.fillText(up(t("holo_moves")), ax, y); K.track(0); x.globalAlpha = 1;
  y += 16;
  const mh = Math.min(92, (iy + ih - 92 - y) / Math.max(1, moves.length));
  moves.forEach(([name, v], i) => {
    const my = y + i * mh + mh / 2 + 14;
    for (let e = 0; e <= Math.min(2, moves.length - 1 - i); e++) K.blob(ax + 18 + e * 34, my - 14, 14, e % 2 ? "#ff8fc8" : "#d4ff3a");
    x.fillStyle = "#fff"; K.fit(name, '400 %px "Archivo Black"', 42, aw - 330, 22); x.fillText(name, ax + 130, my);
    x.textAlign = "right"; x.font = '400 46px "Archivo Black"'; x.fillText(short(v), ax + aw, my + 2); x.textAlign = "left";
    if (i < moves.length - 1) { x.globalAlpha = 0.18; x.fillRect(ax, y + (i + 1) * mh + 4, aw, 2); x.globalAlpha = 1; }
  });
  // Weakness and serial number.
  x.font = "600 22px Inter"; x.fillStyle = "#fff"; x.globalAlpha = 0.65;
  x.fillText(`${t("holo_weak")}: ${t("holo_weak_v")}`, ax, iy + ih - 34);
  x.textAlign = "right"; x.fillText(`${String(S.level).padStart(3, "0")}/999`, ax + aw, iy + ih - 34); x.textAlign = "left"; x.globalAlpha = 1;
  K.footer();
  return K.c;
}

// The year grid: every day as a square, a month to a block, the best streak picked out.
async function drawGrid(S) {
  const X = S.x, head = t("cv_grid_k"), sub = t("cv_grid_s", { n: fmt(S.days), s: fmt(S.streak) });
  await loadFonts([cardText(S), head, sub, L().mon.join(" ")].join(" "));
  const K = cardKit(S), { T0, WD, HT, X0, INNER, x } = K;
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  K.blob(WD - 70, 250, 230, T0.a, 0.9);
  K.header();
  K.kicker(head, 196);
  x.fillStyle = T0.fg; x.font = '400 150px "Archivo Black"'; x.fillText(fmt(S.days), X0 - 6, 340);
  x.globalAlpha = 0.8; K.fit(sub, "600 %px Inter", 30, INNER, 18); x.fillText(sub, X0, 392); x.globalAlpha = 1;
  const cols = 4, gapB = 28, bw = (INNER - (cols - 1) * gapB) / cols, gap = 5, cell = Math.floor((bw - 6 * gap) / 7), top = 450, blockH = 36 + 6 * (cell + gap) + 24;
  for (let m = 0; m < 12; m++) {
    const bx = X0 + (m % cols) * (bw + gapB), by = top + Math.floor(m / cols) * blockH, lead = new Date(Date.UTC(S.year, m, 1)).getUTCDay(), n = new Date(Date.UTC(S.year, m + 1, 0)).getUTCDate();
    x.fillStyle = T0.fg; x.globalAlpha = 0.75; x.font = "800 22px Inter"; x.fillText(up(L().mon[m]), bx, by + 22); x.globalAlpha = 1;
    for (let d = 1; d <= n; d++) {
      const k = `${S.year}-${pad(m + 1)}-${pad(d)}`, lv = X.grid[k] || 0, slot = lead + d - 1, cxp = bx + (slot % 7) * (cell + gap), cyp = by + 36 + Math.floor(slot / 7) * (cell + gap);
      const inStreak = X.sFrom && k >= X.sFrom && k <= X.sTo && S.streak >= 2;
      x.fillStyle = inStreak ? T0.a : T0.fg; x.globalAlpha = inStreak ? 1 : lv ? [0, 0.38, 0.58, 0.8, 1][lv] : 0.12;
      K.rr(cxp, cyp, cell, cell, 6); x.fill();
      if (inStreak) { x.globalAlpha = 1; x.strokeStyle = T0.fg; x.lineWidth = 2; x.stroke(); }
    }
    x.globalAlpha = 1;
  }
  K.footer();
  return K.c;
}

const DRAW = { class: drawMain, clock: drawClock, streak: drawStreak, top: drawTop, receipt: drawReceipt, term: drawTerm, holo: drawHolo, grid: drawGrid };
const drawCard = (S, v = CARD) => { const c = CARDS[v]; return (c && c.ok(S) ? DRAW[c.k] : drawMain)(S); };
// The 9:16 story frame: the card, tilted a little, on its own colour field with a line above and a call below.
async function storyCanvas(card, S) {
  const T0 = THEMES[S.persona] || THEMES.day_architect, WD = 1080, HT = 1920, head = t("st_story_k", { year: S.year }), cta = t("st_story_cta", { site: SITE });
  await loadFonts([head, cta, "WRAPPED FOR CLAUDE"].join(" "));
  const c = document.createElement("canvas"); c.width = WD; c.height = HT;
  const x = c.getContext("2d"), blob = (cx, cy, r, col, a = 1) => { x.globalAlpha = a; x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1; };
  x.fillStyle = T0.bg; x.fillRect(0, 0, WD, HT);
  blob(WD - 20, 230, 340, T0.a); blob(60, HT - 230, 320, T0.b, 0.45);
  x.fillStyle = T0.fg; x.globalAlpha = 0.1; for (let yy = 18; yy < HT; yy += 36) for (let xx = 18; xx < WD; xx += 36) { x.beginPath(); x.arc(xx, yy, 2.6, 0, Math.PI * 2); x.fill(); } x.globalAlpha = 1;
  x.fillStyle = T0.fg; x.font = "800 28px Inter"; if ("letterSpacing" in x) x.letterSpacing = "6px"; x.fillText("WRAPPED FOR CLAUDE", 90, 170); if ("letterSpacing" in x) x.letterSpacing = "0px";
  let size = 96; do { x.font = `400 ${size}px "Archivo Black"`; size -= 4; } while (x.measureText(head).width > WD - 180 && size > 40);
  x.fillText(head, 86, 290);
  const cw = 880, ch = 1100, cx0 = (WD - cw) / 2, cy0 = 380;
  x.save(); x.translate(WD / 2, cy0 + ch / 2); x.rotate(-2.2 * Math.PI / 180); x.translate(-WD / 2, -(cy0 + ch / 2));
  const round = () => { x.beginPath(); x.roundRect ? x.roundRect(cx0, cy0, cw, ch, 44) : x.rect(cx0, cy0, cw, ch); };
  x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = 80; x.shadowOffsetY = 36; x.fillStyle = T0.bg; round(); x.fill(); x.shadowColor = "transparent";
  round(); x.clip(); x.drawImage(card, cx0, cy0, cw, ch); x.restore();
  x.font = "800 34px Inter"; const pw = x.measureText(cta).width + 80;
  x.fillStyle = T0.fg; x.beginPath(); x.roundRect ? x.roundRect((WD - pw) / 2, 1640, pw, 84, 42) : x.rect((WD - pw) / 2, 1640, pw, 84); x.fill();
  x.fillStyle = T0.bg; x.textAlign = "center"; x.fillText(cta, WD / 2, 1694);
  return c;
}
const exportCanvas = async (S, v = CARD, f = FMT) => { const c = await drawCard(S, v); return f === "story" ? storyCanvas(c, S) : c; };
const toBlob = c => new Promise(res => c.toBlob(res, "image/png"));
const cardBlob = async (S, f = FMT) => toBlob(await exportCanvas(S, CARD, f));
const cardAlt = S => { const n = cardNums(S).map(([v, l]) => `${v} ${l}`); return t("card_alt", { name: S.name || t("anon"), persona: personaOf(S)[0], a: n[0], b: n[1], c: n[2] }); };
const setImg = (img, blob) => { if (img.dataset.url) URL.revokeObjectURL(img.dataset.url); img.dataset.url = URL.createObjectURL(blob); img.src = img.dataset.url; };
async function paintCard(img, S, v = 0) {
  if (!img) return;
  setImg(img, await toBlob(await drawCard(S, v)));
  img.alt = cardAlt(S);
  tiltCard(img.closest(".cardwrap"));
}
// Paints every card in the deck, the one in front first. A newer call (a name typed meanwhile) stops an older one.
let paintSeq = 0;
async function paintDeck() {
  const seq = ++paintSeq, S = currentShare(), imgs = [...document.querySelectorAll(".wst img[data-card]")];
  imgs.sort((a, b) => (+b.dataset.card === CARD) - (+a.dataset.card === CARD));
  for (const img of imgs) { if (seq !== paintSeq) return; await paintCard(img, S, +img.dataset.card); }
}
// The card leans toward the pointer or finger and sways on its own when left alone; a reflection slides across as it turns.
function tiltCard(wrap) {
  const tilt = wrap && wrap.querySelector(".tilt");
  if (!tilt || wrap.dataset.live || still()) return;
  wrap.dataset.live = "1";
  const slide = wrap.closest(".slide"), deckCard = wrap.closest(".deck-card"), MAX_Y = 16, MAX_X = 9, clamp = v => Math.max(-1, Math.min(1, v));
  let ry = 0, rx = 0, wantY = 0, wantX = 0, steered = -1e9;
  const lean = e => {
    const r = tilt.getBoundingClientRect();
    wantY = clamp(((e.clientX - r.left) / r.width - 0.5) * 2) * MAX_Y;
    wantX = -clamp(((e.clientY - r.top) / r.height - 0.5) * 2) * MAX_X;
    steered = performance.now();
  };
  tilt.addEventListener("pointermove", lean);
  tilt.addEventListener("pointerdown", lean);
  // In the deck only the card in front moves; the others settle flat.
  const showing = () => (slide ? slide.classList.contains("on") && !W.root.hidden && (!deckCard || deckCard.classList.contains("cur")) : !document.hidden);
  const frame = now => {
    if (!wrap.isConnected) return; // the story was rebuilt; this card is gone
    if (!showing()) { if (deckCard && (ry || rx)) { ry = rx = 0; tilt.style.setProperty("--ry", "0deg"); tilt.style.setProperty("--rx", "0deg"); } setTimeout(() => requestAnimationFrame(frame), 400); return; }
    if (now - steered > 1400) { wantY = Math.sin(now / 1100) * 13; wantX = Math.sin(now / 1700 + 1) * 4; } // nobody is steering: sway
    ry += (wantY - ry) * 0.09; rx += (wantX - rx) * 0.09;
    const st = tilt.style;
    st.setProperty("--ry", ry.toFixed(2) + "deg"); st.setProperty("--rx", rx.toFixed(2) + "deg");
    st.setProperty("--gx", (50 - ry / MAX_Y * 60).toFixed(1) + "%"); st.setProperty("--gy", (30 - rx / MAX_X * 40).toFixed(1) + "%");
    st.setProperty("--sx", (50 + ry / MAX_Y * 50).toFixed(1) + "%");
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---------- The deck ----------
// Cards sit in a horizontal scroller that snaps; each frame the ones off centre turn away and shrink, like a coverflow.
function initDeck() {
  const track = document.querySelector(".wst .deck-track");
  if (!track) return;
  const cards = [...track.children], flat = still();
  let raf = 0;
  const layout = () => {
    raf = 0;
    if (!track.isConnected) return;
    const mid = track.scrollLeft + track.clientWidth / 2;
    let best = null, bd = Infinity;
    for (const c of cards) {
      const d = (c.offsetLeft + c.offsetWidth / 2 - mid) / c.offsetWidth, a = Math.max(-2, Math.min(2, d)), m = Math.min(1, Math.abs(a)), f = c.firstElementChild;
      f.style.transform = flat ? "" : `perspective(1100px) translateX(${(-a * 16).toFixed(1)}%) rotateY(${(-a * 36).toFixed(1)}deg) scale(${(1 - m * 0.17).toFixed(3)})`;
      f.style.opacity = (1 - Math.min(1.4, Math.abs(a)) * 0.4).toFixed(2);
      c.style.zIndex = String(50 - Math.round(Math.abs(a) * 10));
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = c; }
    }
    if (best && +best.dataset.i !== CARD) selectCard(+best.dataset.i);
  };
  const queue = () => { raf ||= requestAnimationFrame(layout); };
  track.addEventListener("scroll", queue, { passive: true });
  // A new width moves every card, so bring the chosen one back to the middle before measuring.
  new ResizeObserver(() => { const c = track.querySelector(".deck-card.cur"); if (c) track.scrollLeft = c.offsetLeft + c.offsetWidth / 2 - track.clientWidth / 2; queue(); }).observe(track);
  track.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); stepCard(e.key === "ArrowRight" ? 1 : -1); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); openSheet(); }
  });
  // A card off to the side comes to the front; the one in front opens the share sheet.
  track.addEventListener("click", e => {
    const c = e.target.closest(".deck-card");
    if (c) { if (+c.dataset.i === CARD) openSheet(); else centerCard(c, true); }
  });
  // Mouse users can drag the deck like a phone user swipes it.
  let drag = null;
  track.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") drag = { x: e.clientX, left: track.scrollLeft, moved: false }; });
  track.addEventListener("pointermove", e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) { drag.moved = true; track.classList.add("dragging"); track.scrollLeft = drag.left - dx; } });
  const drop = () => { if (!drag) return; const moved = drag.moved; drag = null; track.classList.remove("dragging"); if (moved) { const c = track.querySelector(".deck-card.cur"); centerCard(c, true); track.addEventListener("click", e => e.stopPropagation(), { capture: true, once: true }); } };
  addEventListener("pointerup", drop); track.addEventListener("pointerleave", drop);
  requestAnimationFrame(() => { centerCard(track.querySelector(".deck-card.cur") || cards[0], false); layout(); });
}
const centerCard = (c, smooth) => { const tr = c && c.parentElement; if (tr) tr.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - tr.clientWidth / 2, behavior: smooth && !still() ? "smooth" : "auto" }); };
function stepCard(dir) {
  const cards = [...document.querySelectorAll(".wst .deck-card")], i = cards.findIndex(c => +c.dataset.i === CARD);
  centerCard(cards[Math.max(0, Math.min(cards.length - 1, i + dir))], true);
}
function selectCard(i) {
  CARD = i;
  document.querySelectorAll(".wst .deck-card").forEach(c => { const on = +c.dataset.i === i; c.classList.toggle("cur", on); c.setAttribute("aria-selected", String(on)); });
  document.querySelectorAll(".wst .deck-dots i").forEach(d => d.classList.toggle("on", +d.dataset.i === i));
  if ($("deckname")) $("deckname").textContent = t("cv_" + CARDS[i].k);
  if (W.sound && W.sound.fx) W.sound.fx("pop");
}

// ---------- Share ----------
function shareText(S, v = CARD) {
  const k = CARDS[v] && CARDS[v].ok(S) ? CARDS[v].k : "class", X = S.x || {}, hasCost = X.cost >= 10;
  if (k === "clock") {
    const d = /^[0-9]{24}$/.test(S.hours || "") ? [...S.hours].map(Number) : [], all = d.reduce((a, x) => a + x, 0), late = d.reduce((a, x, h) => a + (h >= 20 || h < 6 ? x : 0), 0);
    return t(all && late / all > 0.5 ? "x_clock_n" : "x_clock_d", { year: S.year, h: pad(S.peakHour) });
  }
  if (k === "streak") return t("x_streak", { year: S.year, n: fmt(S.streak) });
  if (k === "top") return t("x_top", { year: S.year, tool: ((X.tools.length >= 3 ? X.tools : X.cmds)[0] || [""])[0] });
  if (k === "receipt") return hasCost ? t("x_receipt_cost", { year: S.year, cost: usd(X.cost) }) : t("x_receipt", { year: S.year });
  if (k === "term") return hasCost ? t("x_term_cost", { year: S.year, cost: usd(X.cost) }) : t("x_term", { year: S.year });
  if (k === "holo") return t("x_holo", { r: L().holo_r[rarityOf(S.level)], persona: personaOf(S)[0], n: S.level });
  if (k === "grid") return t("x_grid", { year: S.year, n: fmt(S.days) });
  const n = cardNums(S).map(([val, l]) => `${val} ${l}`);
  return hasCost ? t("x_text_cost", { year: S.year, cost: usd(X.cost), a: n[0], persona: personaOf(S)[0] }) : t("x_text", { year: S.year, a: n[0], b: n[1], persona: personaOf(S)[0] });
}
const DELETE_TOKEN = /^[a-z0-9]{24}$/;
const HOME = () => (LOCAL ? "https://" + PUBLIC_HOST : SERVER ? location.origin : "");
const defaultCaption = S => shareText(S).replace(/:\s*$/, ".") + " #ClaudeWrapped";
const caption = () => ($("cap") ? $("cap").value : CAP ?? defaultCaption(currentShare())).trim();
const imageCaption = () => [caption(), LINK ? LINK.url : HOME()].filter(Boolean).join(" ");
// Where each network takes a link and text. Networks that only take a link get the caption pasted by the person.
const shareHref = (k, url, tx) => {
  const u = encodeURIComponent(url), q = encodeURIComponent(tx), both = encodeURIComponent(tx + " " + url);
  return {
    x: `https://x.com/intent/post?text=${q}&url=${u}`, reddit: `https://www.reddit.com/submit?url=${u}&title=${encodeURIComponent(tx.replace(/:$/, ""))}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, threads: `https://www.threads.com/intent/post?text=${both}`,
    bluesky: `https://bsky.app/intent/compose?text=${both}`, whatsapp: `https://wa.me/?text=${both}`, telegram: `https://t.me/share/url?url=${u}&text=${q}`
  }[k];
};
const NETS = [["x", "X", "#000"], ["linkedin", "LinkedIn", "#0a66c2"], ["reddit", "Reddit", "#c63200"], ["threads", "Threads", "#1c1c1c"], ["bluesky", "Bluesky", "#0064c9"], ["whatsapp", "WhatsApp", "#137844"], ["telegram", "Telegram", "#087da9"]];
const platformIcon = k => `<img class="net-icon" alt="" src="/social/${k}.png" width="24" height="24">`;
const imageClipboard = () => !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
const nativeImageShare = () => !!(navigator.share && navigator.canShare);
// Phones attach the card itself through the system share menu; web intents can only carry text and a link.
const touchShare = () => nativeImageShare() && matchMedia("(pointer: coarse)").matches;
function linkPanel(url, S, id) {
  const tx = shareText(S, 0);
  return `<div class="linkbox"><code>${esc(url)}</code><button class="ghost" type="button" data-act="copylink" data-url="${esc(url)}">${te("sh_copy")}</button></div>
    <div class="row"><a class="btn" target="_blank" rel="noopener" data-sh="x" data-url="${esc(url)}" href="${esc(shareHref("x", url, tx))}">${platformIcon("x")}${te("sh_x")}</a>
    <a class="btn" target="_blank" rel="noopener" data-sh="reddit" data-url="${esc(url)}" href="${esc(shareHref("reddit", url, tx))}">${platformIcon("reddit")}${te("sh_reddit")}</a>
    <button class="btn alt" type="button" data-act="del" data-id="${esc(id)}">${te("sh_del")}</button></div>
    <p class="small">${te("tw_tip")}</p>`;
}
// The share sheet: preview and format on one side; name, caption and where to post on the other.
// Image destinations never upload anything; link destinations publish the card first, once.
function sheetHTML() {
  const S = currentShare(), linkOK = SERVER && !CUR.demo && !CUR.preset, native = nativeImageShare();
  const dest = (act, label, mark, bg, extra = "", logo = "") => `<button class="dest" type="button" data-act="${act}" ${extra}><i style="--c:${bg}" aria-hidden="true">${logo ? platformIcon(logo) : esc(mark)}</i><span>${esc(label)}</span></button>`;
  return `<div class="sh-head"><h2 id="share-title">${te("sh_title")}</h2><button class="sh-x" type="button" data-act="sheetclose" aria-label="${te("close")}">✕</button></div>
  <div class="sh-grid">
    <div class="sh-prev"><div class="sh-frame ${FMT}"><img id="shimg" alt="${esc(cardAlt(S))}"></div>
      <div class="seg" role="group">${["post", "story"].map(f => `<button type="button" data-act="fmt" data-v="${f}" aria-pressed="${FMT === f}">${te("fmt_" + f)}</button>`).join("")}</div></div>
    <div class="sh-main">
      <div class="row sh-primary-actions">
        ${native ? `<button class="btn sh-primary" type="button" data-act="native" disabled>${te("sh_more")}</button>` : ""}
        <button class="btn ${native ? "alt" : "sh-primary"}" type="button" data-act="img">${te("sh_img")}</button>
        ${linkOK ? `<button class="btn alt" type="button" data-act="copylink" id="share-link-button" aria-describedby="share-link-note">${te(LINK ? "sh_copy" : "sh_make")}</button>` : ""}
      </div>
      ${linkOK ? `<p class="small" id="share-link-note"${LINK ? " hidden" : ""}>${te("sh_link_summary")}</p>` : ""}
      <p class="small" id="shmsg" aria-live="polite"></p>
      ${linkOK ? `<div id="pub"></div>` : ""}
      <details class="sh-disclosure"><summary>${te("sh_customize")}</summary><div class="sh-edit">
        <label class="fld"><span>${te("sh_name")}</span><input id="nick" maxlength="24" autocomplete="nickname" value="${esc(NICK)}"${LINK || publishing ? " readonly" : ""}></label>
        <label class="fld"><span>${te("sh_caption")}</span><textarea id="cap" rows="3" maxlength="280">${esc(CAP ?? defaultCaption(S))}</textarea></label>
        <button class="textbtn" type="button" data-act="copycap">${te("sh_copycap")}</button>
      </div></details>
      <details class="sh-disclosure"><summary>${te("sh_image_options")}</summary><div class="dests">
        ${imageClipboard() ? dest("copyimg", t("sh_copyimg"), "⧉", "#2449ff") : ""}
        ${dest("ig", t("sh_ig"), "", "linear-gradient(45deg,#b84607,#a01d6e,#4f5bd5)", native ? "disabled" : "", "instagram")}
      </div></details>
      ${linkOK ? `<details class="sh-disclosure"><summary>${te("sh_networks")}</summary>
        <p class="small">${touchShare() ? te("sh_link_native") : te("sh_link_note") + (imageClipboard() ? " " + te("sh_link_clip") : "")}</p>
        <div class="dests">${NETS.map(([k, n, c]) => dest("post", n, "", c, `data-net="${k}"`, k)).join("")}</div>
      </details>
      <details class="cmp sh-disclosure"${loadFoe() ? " open" : ""}><summary>${te("sh_cmp_h")}</summary><div class="cmpbox"><input id="cmpurl" type="url" inputmode="url" autocomplete="off" value="${esc(loadFoe() ? `${HOME()}/w/${loadFoe().id}` : "")}" placeholder="${te("cmp_ph")}" aria-label="${te("cmp_ph")}"><button class="btn" type="button" data-act="cmp">${te("cmp_btn")}</button></div></details>` : ""}
    </div>
  </div>`;
}
function openSheet() {
  if (!CUR) return;
  track("wrapped_share_opened", { kind: CUR.demo ? "demo" : "personal" });
  let d = $("sheet");
  if (!d) {
    d = document.createElement("dialog"); d.id = "sheet"; d.className = "sheet";
    d.setAttribute("aria-labelledby", "share-title");
    document.body.append(d);
    d.addEventListener("keydown", e => e.stopPropagation()); // the story's arrow keys and Escape stay out of the sheet
    d.addEventListener("click", e => { if (e.target === d) d.close(); });
    d.addEventListener("input", e => { if (e.target.id === "cap") CAP = e.target.value; });
  }
  d.innerHTML = sheetHTML();
  renderLink();
  if (!d.open) d.showModal();
  paintSheet();
}
// Keep the actual image ready so native sharing can start within the click's user activation.
let sheetFiles;
function fileForCard(format) {
  if (!sheetFiles || sheetFiles.story !== CUR || sheetFiles.card !== CARD || sheetFiles.name !== NICK || sheetFiles.lang !== lang) {
    sheetFiles = { story: CUR, card: CARD, name: NICK, lang, files: {} };
  }
  if (!sheetFiles.files[format]) {
    const entry = { file: null }, name = fileName(format);
    entry.ready = cardBlob(currentShare(), format).then(blob => (entry.file = new File([blob], name, { type: "image/png" })));
    sheetFiles.files[format] = entry;
  }
  return sheetFiles.files[format];
}
async function paintSheet() {
  const img = $("shimg");
  if (!img || !$("sheet").open) return;
  const format = FMT, entry = fileForCard(format);
  const native = $("sheet").querySelector('[data-act="native"]');
  const instagram = $("sheet").querySelector('[data-act="ig"]');
  if (native) native.disabled = instagram.disabled = true;
  const story = native ? fileForCard("story") : null;
  const outgoing = [entry.ready, ...(story ? [story.ready] : [])];
  try {
    const [file] = await Promise.all(outgoing);
    if (img !== $("shimg") || format !== FMT || sheetFiles.files[format] !== entry) return;
    setImg(img, file);
    img.closest(".sh-frame").className = "sh-frame " + format;
    if (native) native.disabled = instagram.disabled = false;
  } catch {
    if (img === $("shimg")) note(t("sh_image_fail"), true);
  }
}
async function copyCardImage() {
  if (!imageClipboard()) return false;
  try {
    const entry = fileForCard(FMT);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": entry.file || entry.ready })]);
    return true;
  } catch {
    return false;
  }
}
const note = (m, err) => { const o = $("shmsg"); if (o) { o.textContent = m; o.classList.toggle("err", !!err); } };
function ensureLink() {
  if (LINK) return Promise.resolve(LINK);
  if (publishing) return publishing;
  const S = toShare(CUR, NICK.trim());
  note(t("sh_working"));
  const request = (async () => {
    const r = await api("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(S) });
    if (r.status === 429) throw new Error("rate");
    if (!r.ok) throw new Error("fail");
    const j = await r.json();
    store.set("w4c-del-" + j.id, j.token);
    track("wrapped_share_result", { method: "link", result: "created" });
    const result = { url: j.url, id: j.id, total: j.total, pct: j.pct, cls: j.cls, persona: S.persona };
    if (publishing === request) { LINK = result; note(""); }
    return result;
  })().catch(err => {
    track("wrapped_issue", { stage: "share", reason: err.message === "rate" ? "rate_limit" : "publish_failed" });
    throw err;
  }).finally(() => {
    if (publishing === request) { publishing = null; renderLink(); }
  });
  publishing = request;
  renderLink();
  return request;
}
function managementLink(link) {
  if (!LOCAL) return "";
  const token = store.get("w4c-del-" + link.id);
  if (!DELETE_TOKEN.test(token || "")) return "";
  let url;
  try { url = new URL(link.url); } catch { return ""; }
  if (!["https:", "http:"].includes(url.protocol) || url.host !== PUBLIC_HOST || url.pathname !== "/w/" + link.id) return "";
  // This private browser-to-browser handoff is never part of the public share URL.
  url.hash = "manage=" + token;
  return `<a class="textbtn" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${te("sh_manage")}</a>`;
}
function renderLink() {
  const p = $("pub"), nick = $("nick");
  if (nick) nick.readOnly = !!(LINK || publishing); // keep the name matched to the published card
  const linkButton = $("share-link-button");
  if (linkButton) {
    linkButton.disabled = !!publishing;
    linkButton.textContent = t(LINK ? "sh_copy" : "sh_make");
    $("share-link-note").hidden = !!LINK;
  }
  if (!p) return;
  p.innerHTML = LINK ? `<p class="live"><i></i>${te("sh_live")}</p><div class="linkbox"><code>${esc(LINK.url)}</code><button class="ghost" type="button" data-act="copylink" data-url="${esc(LINK.url)}">${te("sh_copy")}</button><button class="ghost" type="button" data-act="del" data-id="${esc(LINK.id)}">${te("sh_del")}</button></div>
    <div class="row"><button class="ghost" type="button" data-act="copyreadme" data-url="${esc(LINK.url)}">${te("sh_readme")}</button></div><p class="small">${te("sh_readme_tip")}</p>
    ${managementLink(LINK)}
    ${LINK.total >= 50 ? `<p class="small">${te("pct", { p: LINK.pct, n: fmt(LINK.total) })}</p>${clsLine(LINK.persona, LINK.cls)}` : ""}<p class="small">${te("tw_tip")}</p>` : "";
}
const download = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const fileName = f => `wrapped-for-claude-${CARDS[CARD].k}${f === "story" ? "-story" : ""}.png`;
async function copyText(txt) { try { await navigator.clipboard.writeText(txt); return true; } catch { return false; } }
function showImage(canvas) {
  const box = document.createElement("div"), img = new Image();
  box.className = "shot"; img.src = canvas.toDataURL("image/png"); img.alt = "";
  box.innerHTML = `<p>${te("img_hint")}</p><button class="btn lime" type="button">${te("close")}</button>`;
  box.prepend(img);
  box.querySelector("button").addEventListener("click", () => box.remove());
  ($("sheet") && $("sheet").open ? $("sheet") : document.body).append(box);
}
let nickTimer = null;
document.addEventListener("input", e => {
  if (e.target.id !== "nick" || !CUR) return;
  NICK = e.target.value;
  clearTimeout(nickTimer);
  nickTimer = setTimeout(() => { paintSheet(); paintDeck(); }, 250);
});
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const out = $("shmsg"), act = b.dataset.act, flash = (txt, ms = 1600) => { const old = b.innerHTML; b.querySelector("span") ? (b.querySelector("span").textContent = txt) : (b.textContent = txt); setTimeout(() => { b.innerHTML = old; }, ms); };
  if (["img", "native", "ig", "copyimg", "copylink", "post", "copyreadme"].includes(act)) {
    phase = "share";
    track("wrapped_share_selected", { method: act, kind: CUR?.demo ? "demo" : "personal" });
  }
  if (act === "setup") {
    e.preventDefault();
    setup("get_started", "hero");
    if (location.hash !== "#paths") history.pushState(null, "", "#paths");
    $("setup-title").focus({ preventScroll: true });
    $("paths").scrollIntoView();
  }
  if (act === "choose-source") {
    selectSetup(b.dataset.source);
    setup(b.dataset.source === "chat" ? "chat_setup" : "code_setup");
    $(b.dataset.source === "chat" ? "chat-import-label" : "setup-code-title").focus({ preventScroll: true });
  }
  if (act === "open-options") {
    setup("install_options");
    $("install-dialog").showModal();
  }
  if (act === "demo") play(demoResult());
  if (act === "desktop" || act === "cli") setup(act);
  if (act === "setuphelp") {
    e.preventDefault();
    $("setup-help").hidden = false;
    if (location.hash !== "#setup-help") history.pushState(null, "", "#setup-help");
    track("wrapped_help_opened");
    $("setup-help-title").focus({ preventScroll: true });
    $("setup-help").scrollIntoView();
  }
  if (act === "help-topic" && !b.parentElement.open) track("wrapped_help_topic_opened", { reason: b.dataset.reason });
  if (act === "support") track("wrapped_support_clicked");
  if (act === "again") W.go(0);
  if (act === "deck") stepCard(+b.dataset.v || 1);
  if (act === "sheet") openSheet();
  if (act === "sheetclose") $("sheet").close();
  if (act === "fmt") {
    FMT = b.dataset.v === "story" ? "story" : "post";
    document.querySelectorAll("#sheet .seg button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    paintSheet();
  }
  if (act === "copycap") { if (await copyText(imageCaption())) flash(t("copied")); }
  if (act === "copyagent") {
    e.preventDefault();
    const request = agentRequest(), place = b.dataset.place;
    if (await copyText(request)) {
      setup("claude_code_paste", place);
      const hint = $("setup-copy-hint");
      hint.hidden = false;
      hint.dataset.t = "paste_ready";
      hint.textContent = t("paste_ready");
    } else {
      setup("claude_code_manual_copy", place);
      track("wrapped_issue", { stage: "setup", reason: "clipboard_unavailable" });
      $("manual-copy-wrap").hidden = false;
      const field = $("manual-copy");
      field.value = request;
      field.focus();
      field.select();
    }
  }
  if (act === "sendpc") {
    e.preventDefault();
    setup("send_to_computer", b.closest("#hero-actions") ? "hero" : "setup");
    const link = new URL(location.href);
    link.hash = "";
    link.searchParams.delete("demo");
    link.searchParams.set("handoff", "phone");
    const body = t("send_body") + "\n\n" + link.href;
    if (navigator.share) { try { await navigator.share({ title: t("send_subj"), text: t("send_body"), url: link.href }); return; } catch (err) { if (err && err.name === "AbortError") return; } }
    location.href = `mailto:?subject=${encodeURIComponent(t("send_subj"))}&body=${encodeURIComponent(body)}`;
  }
  if (act === "cmp") {
    const m = /\/w\/([a-z0-9]{10})(?![a-z0-9])/.exec($("cmpurl").value || "");
    if (!m) { note(t("cmp_bad"), true); return; }
    note("");
    const home = LOCAL ? "https://" + PUBLIC_HOST : location.origin;
    window.open(`${home}/w/${m[1]}#vs=${encodeURIComponent(JSON.stringify(cleanMine(currentShare())))}`, "_blank", "noopener");
  }
  if (act === "openfoe") {
    const foe = loadFoe();
    if (!foe || !CUR) return;
    const home = LOCAL ? "https://" + PUBLIC_HOST : location.origin;
    track("wrapped_share_selected", { method: "foe_compare", kind: "personal" });
    window.open(`${home}/w/${foe.id}#vs=${encodeURIComponent(JSON.stringify(cleanMine(currentShare())))}`, "_blank", "noopener");
  }
  if (act === "clearfoe") {
    store.del(KEEP.foe);
    renderFoeBanner();
  }
  if (act === "vsimg" || act === "vscopy") {
    if (!SHARED_VS) return;
    const msgEl = $("vsmsg"), sayVS = (m, err) => { if (msgEl) { msgEl.textContent = m; msgEl.classList.toggle("err", !!err); } };
    try {
      const { mine, S, id } = SHARED_VS;
      const blob = drawVersusCard(mine, S).then(toBlob);
      track("wrapped_share_selected", { method: act, kind: "versus" });
      if (act === "vscopy" && imageClipboard()) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        flash(t("copied"), 1500);
        sayVS(t("vs_copied"));
        track("wrapped_share_result", { method: act, result: "copied" });
      } else {
        download(await blob, `wrapped-for-claude-vs-${id}.png`);
        sayVS(t("vs_saved"));
        track("wrapped_share_result", { method: act, result: "download_started" });
      }
    } catch {
      sayVS(t("sh_image_fail"), true);
    }
  }
  if (act === "chats") { b.remove(); play(analyze(SRC.chat, SRC.code, false)); const i = SLIDES.findIndex(x => x.ch === 4); if (i > 0) W.go(i); }
  if (act === "add") {
    if (storyOpen()) W.close();
    const want = b.dataset.v || (SRC.code && !SRC.chat ? "chat" : SRC.chat && !SRC.code ? "cc" : "");
    if (want) selectSetup(want === "chat" ? "chat" : "code");
    const card = want === "chat" ? $("chat-import") : want === "cc" && !LOCAL ? document.querySelector(".src-cc") : $("paths");
    card.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "center" });
    card.classList.remove("glow"); void card.offsetWidth; card.classList.add("glow");
  }
  if (act === "replay") autoPlay();
  if (act === "forget") { for (const k of Object.values(KEEP)) store.del(k); SRC.chat = SRC.code = null; say(t("forgot")); refreshSources(); }
  if (act === "img" || act === "native" || act === "ig") {
    const f = act === "ig" ? "story" : FMT, S = currentShare();
    if (!SERVER) { showImage(await exportCanvas(S, CARD, f)); return; } // a private copy runs where downloads may be blocked
    const entry = fileForCard(f);
    let file;
    try { file = entry.file || await entry.ready; } catch {
      track("wrapped_issue", { stage: "share", reason: "image_failed" });
      note(t("sh_image_fail"), true);
      return;
    }
    // Instagram drops the image when text comes along, so only the general share carries the caption.
    const data = act === "native" ? { files: [file], text: imageCaption() } : { files: [file] };
    if ((act === "native" || act === "ig") && nativeImageShare() && navigator.canShare(data)) {
      try {
        await navigator.share(data);
        track("wrapped_share_result", { method: act, result: "handed_off" });
        return;
      } catch (err) {
        if (err.name === "AbortError") return;
      }
    }
    if (act === "ig") await copyText(imageCaption());
    download(file, file.name);
    track("wrapped_share_result", { method: act, result: "download_started" });
    if (out) note(t(act === "ig" ? "sh_ig_tip" : "sh_saved"));
  }
  if (act === "copyimg") {
    const copied = await copyCardImage();
    track("wrapped_share_result", { method: act, result: copied ? "copied" : "failed" });
    note(t(copied ? "sh_imgcopied" : "sh_image_fail"), !copied);
  }
  if (act === "post" && touchShare()) {
    const net = b.dataset.net, label = NETS.find(n => n[0] === net)[1];
    b.disabled = true;
    try {
      const entry = fileForCard(FMT), file = entry.file || await entry.ready;
      const data = { files: [file], text: [caption(), (await ensureLink()).url].filter(Boolean).join(" ") };
      if (navigator.canShare(data)) {
        note(t("sh_pick", { net: label }));
        try { await navigator.share(data); note(""); return; } catch (err) {
          if (err.name === "AbortError") { note(""); return; }
          // Publishing took long enough for the tap to expire; the link is cached now, so a second tap shares at once.
          if (err.name === "NotAllowedError") { note(t("sh_tap_again", { net: label })); return; }
        }
      }
    } catch (err) {
      note(t(err.message === "rate" ? "sh_rate" : "sh_fail"), true);
      return;
    } finally {
      b.disabled = false;
    }
  }
  if (act === "post") {
    const net = b.dataset.net, text = caption(), copied = copyCardImage();
    const tab = window.open("about:blank", "_blank");
    if (!tab) { track("wrapped_issue", { stage: "share", reason: "popup_blocked" }); note(t("sh_popup")); return; }
    tab.opener = null;
    b.disabled = true;
    try {
      tab.location.href = shareHref(net, (await ensureLink()).url, text);
      // Intents carry only text and a link, so the card goes along on the clipboard, or as a download to attach.
      if (await copied) note(t("sh_imgcopied"));
      else { const entry = fileForCard(FMT), file = entry.file || await entry.ready; download(file, file.name); note(t("sh_post_saved")); }
    } catch (err) {
      tab.close();
      note(t(err.message === "rate" ? "sh_rate" : "sh_fail"), true);
    } finally {
      b.disabled = false;
    }
  }
  if (act === "copylink" || act === "copycmd") {
    let txt;
    try { txt = act === "copylink" ? b.dataset.url || (await ensureLink()).url : b.previousElementSibling.textContent; } catch (err) { note(t(err.message === "rate" ? "sh_rate" : "sh_fail"), true); return; }
    const copied = await copyText(txt);
    if (copied) {
      flash(t("copied"), 1500);
      if (act === "copycmd") setup(b.previousElementSibling.dataset.cmd || "terminal");
    } else if (act === "copycmd") {
      const command = b.previousElementSibling;
      const range = document.createRange();
      range.selectNodeContents(command);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      track("wrapped_issue", { stage: "setup", reason: "clipboard_unavailable" });
    }
    if (act === "copylink") track("wrapped_share_result", { method: act, result: copied ? "copied" : "failed" });
  }
  if (act === "copyreadme") {
    const u = b.dataset.url; // origin/w/<id>; the card image lives at origin/og/<id>.png
    if (await copyText(`[![My year with Claude](${u.replace("/w/", "/og/")}.png)](${u})`)) flash(t("copied"), 1500);
  }
  if (act === "del") {
    const id = b.dataset.id, r = await api("/api/share/" + encodeURIComponent(id), { method: "DELETE", headers: { "X-Delete-Token": store.get("w4c-del-" + id) || "" } });
    if (r.ok) {
      store.del("w4c-del-" + id);
      if (LINK && LINK.id === id) { LINK = null; renderLink(); note(t("sh_deleted")); } else if ($("pub")) $("pub").innerHTML = `<p class="small">${te("sh_deleted")}</p>`;
    }
  }
});

// ---------- Your data: loaded here, remembered here ----------
const SRC = { chat: null, code: null };
const KEEP = { code: "w4c-code", chat: "w4c-chat", mine: "w4c-mine", foe: "w4c-foe" };
function saveFoe(id, S) {
  if (!/^[a-z0-9]{10}$/.test(id || "")) return;
  const share = cleanMine(S);
  if (!share) return;
  store.set(KEEP.foe, JSON.stringify({ id, year: S.year || new Date().getFullYear(), name: String(S.name || "").slice(0, 24), share }));
}
function loadFoe() {
  try {
    const j = JSON.parse(store.get(KEEP.foe) || "null");
    if (!j || !/^[a-z0-9]{10}$/.test(j.id || "")) return null;
    const share = cleanMine(j.share);
    if (!share) return null;
    return { id: j.id, year: +j.year || new Date().getFullYear(), name: String(j.name || "").slice(0, 24), share };
  } catch { return null; }
}
function renderFoeBanner() {
  const el = $("foe-banner"), tx = $("foe-banner-text");
  if (!el || !tx) return;
  const foe = SERVER && !LOCAL && !PRESET && !LOCKED ? loadFoe() : null;
  el.hidden = !foe;
  if (foe) tx.textContent = t("foe_banner", { name: foe.name || t("anon") });
}
const say = (txt, err) => { const m = $("msg"); m.textContent = txt; m.className = "msg" + (err ? " err" : ""); $("status").hidden = !txt && !$("srcs").children.length; };
function refreshSources() {
  const rows = [];
  if (SRC.chat) rows.push(`<li><span>✓ ${te("src_chat")}</span><b>${te("n_chats", { n: fmt(SRC.chat.items.length) })}</b></li>`);
  if (SRC.code) rows.push(`<li><span>✓ ${te("src_code")}</span><b>${te("n_sessions", { n: fmt(SRC.code.sessions.length) })}</b></li>`);
  $("srcs").innerHTML = rows.join("");
  $("go").hidden = $("kept").hidden = !rows.length;
  $("half").textContent = rows.length === 1 ? t(SRC.code ? "half_cc" : "half_chat") : "";
  $("status").hidden = !rows.length && !$("msg").textContent;
  renderFoeBanner();
  renderWelcome();
}
// Someone who came back: what this browser remembers, and the one thing left to do.
function renderWelcome() {
  $("chat-import-label").textContent = t(SRC.code || LOCAL ? "chat_add" : "chat_only");
  const w = $("welcome"), show = SERVER && !LOCAL && !PRESET && !LOCKED && !!(SRC.code || SRC.chat);
  w.hidden = !show;
  if (!show) return;
  const k = SRC.code && SRC.chat ? "all" : SRC.code ? "cc" : "chat";
  $("welcome_h").textContent = t("welcome_h_" + k);
  $("welcome_p").textContent = t("welcome_p_" + k);
  const add = $("welcome_add");
  add.hidden = k === "all";
  add.dataset.v = k === "cc" ? "chat" : "cc";
  add.textContent = t(k === "cc" ? "welcome_add_chats" : "welcome_add_code");
  if (!$("msg").textContent) $("status").hidden = true; // the welcome box already lists what is here
}
// Kept in localStorage so a visitor can add Claude Code now and the chat export when the email arrives.
function keepCode(raw) { store.set(KEEP.code, JSON.stringify(raw)); }
function keepChat(chat) {
  const items = chat.items.map(c => [localStamp(c.d), String(c.title || "").slice(0, 60), c.cat, c.n, c.hm, c.words, c.thanks || 0, c.please || 0, c.fixes || 0]), words = {};
  for (const [y, m] of Object.entries(chat.wordsByYear || {})) words[y] = [...m].sort((a, b) => b[1] - a[1]).slice(0, 12);
  store.set(KEEP.chat, JSON.stringify({ name: chat.name || "", items, words }));
}
function loadKept() {
  try { const raw = JSON.parse(store.get(KEEP.code) || "null"); if (raw) SRC.code = normalizeCode(raw); } catch { store.del(KEEP.code); }
  try {
    const j = JSON.parse(store.get(KEEP.chat) || "null");
    if (j) SRC.chat = {
      name: String(j.name || "").slice(0, 24),
      items: j.items.map(a => ({ d: stampDate(a[0]), title: String(a[1] || ""), cat: String(a[2] || "other"), n: +a[3] || 0, hm: +a[4] || 0, words: +a[5] || 0, thanks: +a[6] || 0, please: +a[7] || 0, fixes: +a[8] || 0 })).filter(c => c.d),
      wordsByYear: Object.fromEntries(Object.entries(j.words || {}).map(([y, w]) => [y, new Map(w)]))
    };
  } catch { store.del(KEEP.chat); }
}
function autoPlay() {
  const R = analyze(SRC.chat, SRC.code, false);
  if (R) play(R);
  else {
    track("wrapped_issue", { stage: "story", reason: "empty_history" });
    say(t("e_empty"), true);
  }
}
async function readEntries(entry, out) {
  if (entry.isFile) { if (/\.(json|zip)$/i.test(entry.name)) out.push(await new Promise((res, rej) => entry.file(res, rej))); return; }
  const rd = entry.createReader();
  for (;;) { const batch = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!batch.length) break; for (const e of batch) await readEntries(e, out); }
}
// A Claude export manifest is an index. Open only official conversation links on request.
function conversationLinks(data) {
  const links = [];
  for (const part of data.data_files) {
    if (part?.category !== "conversations") continue;
    let url;
    try { url = new URL(part.export_url); } catch { continue; }
    if (url.origin !== "https://claude.ai" || url.username || url.password || url.search || url.hash ||
        !/^\/export\/[a-f0-9-]{36}\/download\/[a-zA-Z0-9_-]{16,128}$/.test(url.pathname)) continue;
    const name = /^conversations[-_][0-9]+\.zip$/i.test(part.filename) ? part.filename : "";
    links.push({ url: url.href, name });
  }
  return links;
}
function showExportLinks(links) {
  const box = $("export-parts"), list = $("export-part-links");
  const add = $("export-add");
  add.className = "btn alt";
  list.replaceChildren(...links.map(({ url, name }, i) => {
    const link = document.createElement("a");
    link.className = "btn lime";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "↓ " + (name || `conversations-${i + 1}.zip`);
    // Once a download starts, adding the file becomes the next thing to press.
    link.addEventListener("click", () => { link.className = "btn alt"; add.className = "btn lime"; });
    return link;
  }));
  box.hidden = !links.length;
  if (links.length) box.focus();
}
let jszipPromise = null;
function loadJSZip() {
  if (typeof JSZip !== "undefined") return Promise.resolve(JSZip);
  if (!jszipPromise) {
    jszipPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/jszip.min.js";
      s.onload = () => typeof JSZip !== "undefined" ? resolve(JSZip) : reject(new Error("JSZip unavailable"));
      s.onerror = () => { jszipPromise = null; reject(new Error("Could not load ZIP reader")); };
      document.head.appendChild(s);
    });
  }
  return jszipPromise;
}
async function ingest(files) {
  if (!files.length) return;
  setup("chat_import");
  say("");
  selectSetup("chat");
  const tell = (message, error = false) => {
    const status = $("chat-import-status");
    status.textContent = message;
    status.classList.toggle("err", error);
  };
  const chat = { name: SRC.chat?.name || "", items: [], wordsByYear: {} }, seen = new Set();
  const isConversations = name => /(^|\/)conversations(?:[-_]\d+)?\.json$/i.test(name);
  let manifest = null, unmatchedZip = false;
  try {
    for (const f of files) {
      tell(t("reading", { f: f.name }));
      if (/\.zip$/i.test(f.name)) {
        const Zip = await loadJSZip(), zip = await Zip.loadAsync(f), entries = Object.values(zip.files);
        const conversations = entries.filter(x => !x.dir && isConversations(x.name));
        if (!conversations.length) { unmatchedZip = true; continue; }
        const user = entries.find(x => /(^|\/)users\.json$/i.test(x.name));
        if (user) {
          try {
            const users = JSON.parse(await user.async("string"));
            const name = (Array.isArray(users) ? users[0] : users)?.full_name;
            if (name) chat.name = String(name).split(" ")[0].slice(0, 24);
          } catch { /* optional file */ }
        }
        for (const entry of conversations) {
          const raw = await entry.async("string", m => tell(t("unzip", { p: Math.round(m.percent) })));
          addChatExport(JSON.parse(raw), chat, seen);
        }
      } else if (/\.json$/i.test(f.name)) {
        const data = JSON.parse(await f.text());
        if (Array.isArray(data) && (isConversations(f.name) || data.some(c => Array.isArray(c?.chat_messages)))) addChatExport(data, chat, seen);
        else if (Array.isArray(data?.data_files)) manifest = conversationLinks(data);
        else if (files.length === 1) throw new Error(t("e_unknown", { f: f.name }));
      }
    }
    if (manifest) showExportLinks(manifest);
    if (chat.items.length) {
      SRC.chat = chat;
      keepChat(chat);
      showExportLinks([]);
      tell("");
      refreshSources();
      autoPlay();
      return;
    }
    if (manifest) {
      track(manifest.length ? "wrapped_export_index_opened" : "wrapped_issue", manifest.length ? {} : { stage: "import", reason: "no_download_links" });
      tell(manifest.length ? "" : t("export_no_parts"), !manifest.length);
    } else {
      track("wrapped_issue", { stage: "import", reason: unmatchedZip ? "zip_missing_conversations" : "empty_export" });
      tell(t(unmatchedZip ? "e_zip" : "e_empty"), true);
    }
  } catch (err) {
    track("wrapped_issue", { stage: "import", reason: err instanceof SyntaxError ? "invalid_json" : "unreadable_export" });
    tell(err instanceof SyntaxError ? t("e_json") : err.message === "shape" ? t("e_unknown", { f: "file" }) : err.message, true);
  }
  refreshSources();
}
const drop = $("drop");
$("exportbtn").addEventListener("click", () => setup("chat_export_settings"));
$("file").addEventListener("change", e => { ingest([...e.target.files]); e.target.value = ""; });
// Files can be dropped anywhere on the page.
const storyOpen = () => W.root && !W.root.hidden;
for (const n of ["dragenter", "dragover"]) document.addEventListener(n, e => { if (storyOpen()) return; e.preventDefault(); drop.classList.add("over"); });
document.addEventListener("dragleave", e => { if (!e.relatedTarget) drop.classList.remove("over"); });
document.addEventListener("drop", async e => {
  if (storyOpen()) return;
  e.preventDefault(); drop.classList.remove("over");
  const items = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), out = [];
  if (items.length) { for (const en of items) await readEntries(en, out); } else out.push(...e.dataTransfer.files);
  ingest(out);
});
$("go").addEventListener("click", autoPlay);

// ---------- Local mode: coverage panel and live updates ----------
let COVERAGE = [], chatsLoading = false;
function renderCoverage() {
  const box = $("covbox");
  if (!LOCAL || !box) return;
  box.hidden = false;
  const full = k => dateLabel(k) + " " + k.slice(0, 4), optional = r => r.status === "skipped" || (r.status === "missing" && !["history", "transcripts", "chats"].includes(r.id));
  $("cov").innerHTML = COVERAGE.filter(r => !optional(r)).map(r => {
    const v = r.status === "ok" ? fmt(r.n) + " " + t("u_" + r.id) + (r.from && r.to ? " · " + full(r.from) + " – " + full(r.to) : r.from ? " · " + t("cov_since", { d: full(r.from) }) : "")
      : r.id === "chats" && r.status === "missing" ? t("cov_wait") : t("cov_" + r.status);
    return `<li class="${r.status}"><span>${esc(L().cov[r.id] || r.id)}</span><b>${esc(v)}</b></li>`;
  }).join("");
  // When prompts or daily totals reach back more than a week before the transcripts, the cleanupPeriodDays sweep took
  // the rest: say so here, where the dates are on screen. The terminal prints the same note (transcriptsSwept in local.go).
  const ok = id => COVERAGE.find(r => r.id === id && r.status === "ok" && /^\d{4}-\d{2}-\d{2}$/.test(r.from)), tr = ok("transcripts");
  const older = ["stats", "history"].map(ok).filter(Boolean).map(r => r.from).sort()[0];
  const note = $("covnote"), keep = $("covkeep"), swept = tr && older && (Date.parse(tr.from) - Date.parse(older)) > 7 * 864e5;
  if (note) { note.hidden = !swept; note.textContent = swept ? t("cov_old", { from: full(tr.from), to: full(tr.to) }) : ""; }
  if (keep) keep.hidden = !swept;
}
function chatsArrived() {
  const w = $("chatwait"), root = W.root;
  if (!w || !root || root.hidden || root.querySelector(".chatsready")) return;
  w.innerHTML = `<p class="k">${te("s_wait_k")}</p><h2>${te("s_wait_ok")}</h2>`;
  root.insertAdjacentHTML("beforeend", `<button class="btn lime chatsready" type="button" data-act="chats">${te("s_wait_go")}</button>`);
}
if (LOCAL && !PEEK) {
  const es = new EventSource("/api/local/events?t=" + LOCAL);
  es.onmessage = async e => {
    const j = JSON.parse(e.data);
    COVERAGE = Array.isArray(j.coverage) ? j.coverage : [];
    try { PUBLIC_HOST = SITE = new URL(j.public).host; } catch { /* keep the default */ }
    renderCoverage();
    try {
      if (j.code && !SRC.code) {
        SRC.code = normalizeCode(await (await api("/api/local/code")).json()); refreshSources();
        if (!j.export && !storyOpen()) autoPlay(); // straight into the story; with an export, ingest() starts it with the chats
      }
      if (j.export && !SRC.chat && !chatsLoading) {
        chatsLoading = true;
        const blob = await (await api("/api/local/export")).blob();
        await ingest([new File([blob], "claude-export.zip")]);
        chatsArrived();
      }
    } catch (err) { say(String(err.message || err), true); }
  };
}

// ---------- Demo ----------
function demoData() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
  const now = new Date(), y = now.getFullYear(), titles = [["Fix the flaky integration test", "code"], ["Why is my Docker build slow", "code"], ["Draft a reply to the landlord", "write"], ["Weekend trip to Lisbon", "life"], ["Explain CRDTs like I am five", "learn"], ["Quarterly numbers pivot", "data"], ["Router keeps dropping wifi", "pc"], ["Review my cover letter", "write"], ["Refactor the auth module", "code"], ["hello", "hello"], ["Threat model for the upload endpoint", "sec"]];
  const items = [], words = new Map([["deploy", 212], ["actually", 187], ["refactor", 150], ["simpler", 131], ["tests", 120], ["again", 98], ["shorter", 77], ["rename", 61], ["ship", 55]]);
  for (let i = 0; i < 412; i++) { const [title, cat] = pick(titles), m = Math.min(11, Math.floor(rnd() * rnd() * 4 + rnd() * 9)), h = pick([9, 10, 10, 11, 14, 15, 16, 21, 22, 22, 23, 23, 0, 1, 2, 3]), n = 2 + Math.floor(rnd() * rnd() * 90); const wd = Math.ceil(n / 2) * (8 + Math.floor(rnd() * 30)); const d = new Date(y, m, 1 + Math.floor(rnd() * 28), h, Math.floor(rnd() * 60)); while (d > now) d.setDate(d.getDate() - 30); items.push({ d, title, cat, n, hm: Math.ceil(n / 2), words: wd, aw: wd * 6, art: rnd() < 0.15 ? 1 : 0, thanks: 0, please: 0, fixes: 0 }); }
  Object.assign(items[5], { n: 184, title: "Refactor the auth module", thanks: 212, please: 48, fixes: 37 });
  const sessions = [];
  for (let i = 0; i < 96; i++) { const d = new Date(y, 3 + Math.floor(rnd() * 8), 1 + Math.floor(rnd() * 28), pick([10, 11, 15, 22, 23, 1, 3]), Math.floor(rnd() * 60)); while (d > now) d.setDate(d.getDate() - 30); sessions.push({ d, prompts: 2 + Math.floor(rnd() * 20), tools: Math.floor(rnd() * 160), mins: 4 + Math.floor(rnd() * 80), src: "t" }); }
  Object.assign(sessions[3], { tools: 631, mins: 42 });
  return [{ name: "Sam", items, wordsByYear: { [y]: words } }, { sessions, byYear: {}, all: { tools: [["Bash", 2140], ["Edit", 1722], ["Read", 1490], ["Grep", 610], ["Browser", 322]], models: [["claude-opus-5-5", 9], ["claude-sonnet-5-5", 5], ["claude-haiku-5-5", 2]], outTok: 6400000, projects: 14 }, daily: {}, first: `${y - 1}-06-14`,
    detail: { from: `${y}-11-10`, to: `${y}-12-10`, autopilot: 214, subagents: 87, subTools: 2140, planMode: 12, interrupts: 41, compactions: 19, commands: [["git status", 812], ["grep", 655], ["go test", 344], ["npm run", 201], ["docker build", 77]],
      cost: apiCost([["claude-opus-5-5", [4e4, 9e6, 3e7, 1.6e9, 4.6e6]], ["claude-sonnet-5-5", [2e4, 4e6, 8e6, 4e8, 1.5e6]], ["claude-haiku-5-5", [5e3, 1e6, 0, 5e7, 3e5]]]) } }];

}
const demoResult = () => { const [c, k] = demoData(); return analyze(c, k, true); };
$("demo").addEventListener("click", () => play(demoResult()));
// Inside the landing page's phone frame: a few demo slides on a silent loop, no controls.
function peek() {
  document.body.classList.add("peekmode");
  $("home").hidden = true;
  const slides = buildSlides(demoResult());
  const keys = still() ? ["persona"] : ["persona", "cost", "clock", "total", "cc", "badges"];
  W.play(keys.map(key => slides.find(s => s.key === key)).filter(Boolean).map(s => ({ ...s, last: false, dur: 3800 })), { sound: false, fmt, loop: !still(), bare: true, canClose: false });
}

// ---------- Shared view ----------
let SHARED_VS = null;

function matchDetails(mine, friend) {
  const score = twin(mine, friend);
  const rows = [["st_sessions", "sessions"], ["st_days", "days"], ["st_streak", "streak"],
    ["st_tools", "tools"], ["st_chats", "chats"], ["st_level", "level"]].flatMap(([label, key]) => {
    const yours = mine[key] || 0, theirs = friend[key] || 0;
    if (!yours && !theirs) return [];
    const max = Math.max(yours, theirs);
    return [{ label: t(label), yours, theirs, a: yours / max, b: theirs / max }];
  });
  return {
    score: t("tw_pct", { p: score }),
    description: L().tw[score >= 85 ? 0 : score >= 70 ? 1 : score >= 50 ? 2 : 3],
    you: { name: t("vs_you"), persona: L().personas[mine.persona]?.[0] || "", level: mine.level },
    friend: { name: friend.name || t("anon"), persona: personaOf(friend)[0], level: friend.level },
    rows,
  };
}

async function drawVersusCard(mine, S) {
  const match = matchDetails(mine, S), { score, description, you, friend } = match;
  const rows = match.rows.slice(0, 5);
  await loadFonts([cardText(S), score, description, t("match_title"), t("match_metrics"), you.name, friend.name,
    you.persona, friend.persona, ...rows.map(row => row.label)].join(" "));
  const K = cardKit({ ...S, persona: "marathoner" });
  const { WD, HT, X0, INNER, x } = K;
  const navy = "#141312", paper = "#fff7e7", lime = "#d4ff3a", cobalt = "#2449ff", coral = "#ff6e4a";
  x.fillStyle = paper; x.fillRect(0, 0, WD, HT);
  x.save();
  x.beginPath(); x.rect(0, 0, WD, 570); x.clip();
  x.fillStyle = navy; x.fillRect(0, 0, WD, 570);
  K.blob(WD - 48, 72, 305, cobalt, 0.85);
  K.blob(14, 490, 190, "#ff5a36", 0.85);
  x.restore();
  x.textAlign = "center";
  x.fillStyle = "#fff"; x.font = "700 28px Inter"; x.fillText(t("match_title"), WD / 2, 115);
  x.fillStyle = lime; K.fit(score, '400 %px "Archivo Black"', 142, INNER, 60); x.fillText(score, WD / 2, 275);
  x.fillStyle = paper; K.fit(description, "700 %px Inter", 40, INNER, 25); x.fillText(description, WD / 2, 338);

  x.textAlign = "left";
  const gap = 24, boxW = (INNER - gap) / 2;
  [[you, lime, X0], [friend, coral, X0 + boxW + gap]].forEach(([person, bg, bx]) => {
    x.fillStyle = bg; K.rr(bx, 402, boxW, 188, 26); x.fill();
    x.fillStyle = navy;
    K.fit(person.name, '400 %px "Archivo Black"', 54, boxW - 52, 25); x.fillText(person.name, bx + 26, 469, boxW - 52);
    K.fit(person.persona, "750 %px Inter", 30, boxW - 52, 17); x.fillText(person.persona, bx + 26, 520, boxW - 52);
    if (person.level) { x.font = "650 23px Inter"; x.fillText(t("level", { n: person.level }), bx + 26, 557); }
    x.beginPath(); x.arc(bx + boxW - 28, 430, 9, 0, Math.PI * 2);
    if (person === you) { x.fillStyle = cobalt; x.fill(); }
    else { x.fillStyle = paper; x.strokeStyle = navy; x.lineWidth = 4; x.fill(); x.stroke(); }
  });

  x.fillStyle = navy; x.font = '400 34px "Archivo Black"'; x.fillText(t("match_metrics"), X0, 664);
  const first = 694, rowH = 104;
  rows.forEach((row, i) => {
    const y = first + i * rowH, x1 = X0 + 150, width = INNER - 300, axisY = y + 65;
    x.fillStyle = "#d4c9b5"; x.fillRect(X0, y, INNER, 2);
    x.textAlign = "left"; x.fillStyle = navy; K.fit(short(row.yours), '400 %px "Archivo Black"', 39, 138, 24); x.fillText(short(row.yours), X0, y + 62);
    x.textAlign = "right"; K.fit(short(row.theirs), '400 %px "Archivo Black"', 39, 138, 24); x.fillText(short(row.theirs), WD - X0, y + 62);
    x.textAlign = "center"; x.font = "750 24px Inter"; x.fillText(row.label, WD / 2, y + 36);
    x.fillStyle = "#d4c9b5"; x.fillRect(x1, axisY - 2, width, 4);
    x.fillStyle = navy; x.fillRect(x1 + Math.min(row.a, row.b) * width, axisY - 2, Math.abs(row.a - row.b) * width, 4);
    x.fillStyle = cobalt; x.beginPath(); x.arc(x1 + row.a * width, axisY - 6, 10, 0, Math.PI * 2); x.fill();
    x.fillStyle = paper; x.strokeStyle = navy; x.lineWidth = 4; x.beginPath(); x.arc(x1 + row.b * width, axisY + 6, 10, 0, Math.PI * 2); x.fill(); x.stroke();
  });
  if (!rows.length) {
    x.textAlign = "left"; x.fillStyle = navy; x.font = "650 25px Inter"; x.fillText(t("match_empty"), X0, 737);
  }

  x.fillStyle = navy; x.fillRect(X0, HT - 108, INNER, 2);
  x.textAlign = "left"; x.font = "700 24px Inter"; x.fillText("Wrapped for Claude", X0, HT - 53);
  x.textAlign = "right"; K.fit(SITE, "700 %px Inter", 25, INNER / 2, 17); x.fillText(SITE, WD - X0, HT - 53);
  return K.c;
}

function versus(S, mine) {
  const { score, description, you, friend, rows } = matchDetails(mine, S);
  const participant = (person, cls) => `<div class="match-person ${cls}"><strong>${esc(person.name)}</strong>${person.persona ? `<span>${esc(person.persona)}</span>` : ""}${person.level ? `<small>${te("level", { n: person.level })}</small>` : ""}</div>`;
  const metrics = rows.map(row => {
    const a = 100 * row.a, b = 100 * row.b;
    return `<tr><td>${fmt(row.yours)}</td><th scope="row">${esc(row.label)}
      <span class="match-track" aria-hidden="true" style="--a:${a}%;--b:${b}%;--lo:${Math.min(a,b)}%;--hi:${Math.max(a,b)}%"><i></i><b></b><em></em></span>
      </th><td>${fmt(row.theirs)}</td></tr>`;
  }).join("");
  return `<section class="twin" aria-labelledby="match-title">
    <header class="match-head"><h1 id="match-title">${te("match_title")}</h1>
      <p class="match-score">${esc(score)}</p><p class="match-description">${esc(description)}</p>
    </header>
    <div class="match-people">${participant(you, "match-you")}${participant(friend, "match-friend")}</div>
    <div class="match-body"><div class="match-bar"><h2>${te("match_metrics")}</h2></div>
      ${rows.length ? `<table class="match-table"><thead><tr><th scope="col"><i class="match-mark yours" aria-hidden="true"></i> ${esc(you.name)}</th><td></td><th scope="col">${esc(friend.name)} <i class="match-mark theirs" aria-hidden="true"></i></th></tr></thead><tbody>${metrics}</tbody></table>` : `<p>${te("match_empty")}</p>`}
      <div class="twin-actions"><button class="btn lime" type="button" data-act="vsimg">${te("vs_save")}</button>${imageClipboard() ? `<button class="btn alt" type="button" data-act="vscopy">${te("vs_copy")}</button>` : ""}</div>
      <p class="small" id="vsmsg" aria-live="polite"></p>
      <details class="match-method"><summary>${te("match_how")}</summary><p>${te("match_explainer")}</p></details>
    </div></section>`;
}
async function showShared(id) {
  const el = $("shared");
  $("home").hidden = true; el.hidden = false;
  if (location.hash.startsWith("#manage=")) {
    const token = location.hash.slice(8);
    history.replaceState(null, "", location.pathname + location.search);
    if (DELETE_TOKEN.test(token) && !store.get("w4c-del-" + id)) store.set("w4c-del-" + id, token);
  }
  let j = null;
  try { const r = await fetch("/api/share/" + encodeURIComponent(id)); if (r.ok) j = await r.json(); } catch { /* handled below */ }
  if (!j) { el.innerHTML = `<header class="bar"><a class="brand" href="/"><img src="/favicon.svg" alt="" width="30" height="30">Wrapped for Claude</a></header><h1 class="big" style="font-size:clamp(30px,7vw,56px)">${te("v_404")}</h1><a class="btn lime" href="/">${te("v_cta")}</a>`; return; }
  const S = j.share, own = !!store.get("w4c-del-" + id), who = S.name || t("anon");
  if (!own) saveFoe(id, S);
  if (!showShared.hooked) { showShared.hooked = true; addEventListener("hashchange", () => { if (/^#vs=/.test(location.hash)) showShared(id); }); }
  const vs = /^#vs=(.{2,2000})$/.exec(location.hash);
  if (vs) {
    try { const o = cleanMine(JSON.parse(decodeURIComponent(vs[1]))); if (o) store.set(KEEP.mine, JSON.stringify(o)); } catch { /* not a card */ }
    history.replaceState(null, "", location.pathname);
  }
  let mine = null;
  try { mine = cleanMine(JSON.parse(store.get(KEEP.mine) || "null")); } catch { mine = null; }
  SHARED_VS = !own && mine ? { id, S, mine } : null;
  const ctaLabel = !own && !mine ? te("v_cta_cmp", { name: who }) : te("v_cta");
  el.innerHTML = `<header class="bar"><a class="brand" href="/"><img src="/favicon.svg" alt="" width="30" height="30">Wrapped for Claude</a></header>
    ${SHARED_VS ? `${versus(S, mine)}<div class="shared-card"><h2>${te("v_h", { name: who, year: S.year })}</h2>${cardSlot()}</div>` :
      `<div class="shared-preview"><div class="shared-intro"><h1 class="big">${te("v_h", { name: who, year: S.year })}</h1>
        ${own ? "" : `<p>${te("tw_none")}</p>`}
        <a class="btn lime" href="/#paths">${ctaLabel}</a></div><div class="shared-card">${cardSlot()}</div></div>`}
    ${j.total >= 50 ? `<p class="k">${te("pct", { p: j.pct, n: fmt(j.total) })}</p>${clsLine(S.persona, j.cls)}` : ""}
    ${own ? `<div class="load"><div class="share" id="pub">${linkPanel(location.origin + "/w/" + id, S, id)}</div></div>` : ""}
    <p class="small">${te("v_p")} <a href="/#faqbox">${te("faq_link")}</a></p>
    ${S.badges.length ? `<div class="c-cobalt" style="padding:20px;border-radius:24px">${badgeWall(S.badges)}</div>` : ""}
    <footer class="foot small">${te("foot")}</footer>`;
  paintCard(el.querySelector("img[data-card]"), S);
}

function selectSetup(source) {
  const chat = source === "chat" || !!LOCAL;
  $("setup-code").hidden = chat;
  $("chat-import").hidden = !chat;
  $("source-switch").querySelectorAll("[data-source]").forEach(button => {
    button.setAttribute("aria-pressed", String((button.dataset.source === "chat") === chat));
  });
}

const installDescriptions = {
  npx: "path_cc_s", sh: "alt_sh", ps: "alt_ps", brew: "alt_brew", mkt: "alt_cc",
  skillself: "alt_skill_self", skill: "alt_skill", skillcurl: "alt_skill_curl", mcp: "alt_mcp",
};
function renderInstallMethod() {
  const method = $("install-methods").querySelector(":checked").value;
  const command = $("install-command");
  command.dataset.cmd = method;
  command.textContent = commands()[method];
  $("install-description").textContent = t(installDescriptions[method]);
  $("install-extra").hidden = method !== "mkt";
}
$("install-methods").addEventListener("change", renderInstallMethod);

// ---------- Boot ----------
// shortcut: npx always fetches from wrapped.kurnaz.dev; a self-hosted copy would need WRAPPED_ORIGIN set.
const commands = () => ({
  npx: "npx --yes wrapped-for-claude",
  brew: "brew install dogukank/tap/wrapped-for-claude && wrapped-for-claude",
  sh: `curl -fsSL ${location.origin}/install.sh | sh`,
  ps: `irm ${location.origin}/install.ps1 | iex`,
  skill: "npx skills add DogukanK/wrapped-for-claude",
  skillself: "npx --yes wrapped-for-claude --install-skill",
  skillcurl: `mkdir -p ~/.claude/skills/wrapped && curl -fsSL ${location.origin}/skill.md -o ~/.claude/skills/wrapped/SKILL.md`,
  mcp: "claude mcp add -s user wrapped -- npx -y wrapped-for-claude --mcp",
  mkt: "/plugin marketplace add DogukanK/wrapped-for-claude",
  plug: "/plugin install wrapped@kurnaz-dev",
  keep: "npx --yes wrapped-for-claude --keep-year",
});
// What "Copy for Claude Code" copies and the open-in-Claude links prefill: the agent runs it after the person presses Enter.
function agentRequest() {
  const origin = "https://wrapped.kurnaz.dev";
  const request = lang === "tr"
    ? "Wrapped for Claude hikâyemi bu bilgisayarın tarayıcısında açmak istiyorum. Yerel Claude Code oturumundaysan aşağıdaki komutu şimdi terminal aracınla çalıştır ve gerekiyorsa çalıştırma izni iste."
    : "I want to open my Wrapped for Claude story in this computer's browser. If this is a local Claude Code session, run the following command now with your terminal tool and request approval if required.";
  const fallback = lang === "tr"
    ? "Node yoksa işletim sistemine uygun komutu çalıştır. Başarılı olursa tarayıcıyı kontrol etmemi söyle. Aksi halde sebebini söyle ve aşağıdaki ilgili yardım bağlantısını ver. Geçmiş dosyalarımı okuma veya hikâye adresimi sohbete yazma."
    : "If Node is missing, run the fallback for your OS. On success, ask me to check my browser. Otherwise explain the issue and give me the matching help link below. Do not read my history files yourself or print my story URL.";
  return [
    request,
    "npx --yes wrapped-for-claude --agent",
    fallback,
    `macOS / Linux: curl -fsSL ${origin}/install.sh | sh -s -- --agent`,
    `Windows PowerShell: & ([ScriptBlock]::Create((irm ${origin}/install.ps1))) -Agent`,
    `Cloud: ${origin}/?help=remote#setup-help\nNo history: ${origin}/?help=history#setup-help\nBlocked or failed: ${origin}/?help=run#setup-help`,
  ].join("\n\n");
}
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-t]").forEach(el => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll("[data-t-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.tAria)); });
  if (LOCAL) $("hero_k").textContent = t("hero_k_local");
  renderCoverage();
  $("lang").textContent = lang === "tr" ? "EN" : "TR";
  $("snd").textContent = "♪ " + t(soundOn ? "snd_on" : "snd_off");
  const win = /Windows/i.test(navigator.userAgent);
  renderInstallMethod();
  const cmd = commands();
  document.querySelectorAll("[data-cmd]").forEach(el => { el.textContent = cmd[el.dataset.cmd]; });
  // Documented deep links: the Claude Code CLI (code.claude.com/docs/en/deep-links) and the desktop app's Code tab.
  const q = encodeURIComponent(agentRequest());
  $("open_cli").href = `claude-cli://open?q=${q}`;
  $("open_desk").href = `claude://code/new?q=${q}`;
  if (LOCKED) {
    const site = /^https?:\/\/[^\s"'<>]+$/.test(LOCAL_SITE) ? LOCAL_SITE.replace(/\/+$/, "") : "https://wrapped.kurnaz.dev";
    $("lock_p").textContent = t("lock_p");
    $("lockurl").textContent = `${location.origin}/?launch=…`;
    $("lockcmd").textContent = win ? `irm ${site}/install.ps1 | iex` : `curl -fsSL ${site}/install.sh | sh`;
  }
  // Answers name personas, titles and badges by their current labels, so they cannot drift from the story.
  const labels = { nb: BADGE_IDS.length, badges: BADGE_IDS.map(b => `${L().badges[b][1]}: ${L().badges[b][2]}`).join("\n") };
  PERSONA_ORDER.forEach((k, i) => { labels["p" + i] = L().personas[k][0]; });
  CLASS_ORDER.forEach((k, i) => { labels["c" + i] = L().personas[k][0]; });
  MOD_ORDER.forEach((k, i) => { labels["m" + i] = L().mods[k]; });
  L().lv.forEach((v, i) => { labels["v" + i] = v; });
  $("faq").innerHTML = L().faq.map(([q, a]) => `<details><summary>${esc(q)}</summary>${a.replace(/\{(\w+)\}/g, (_, k) => labels[k] ?? "").split("\n").map(x => `<p>${esc(x)}</p>`).join("")}</details>`).join("");
  if (PRESET) {
    $("preset_h").textContent = t("preset_h", { name: PRESET.chat.name, year: PRESET.year });
    if (!SERVER) $("preset_own").innerHTML = PRESET.site ? `<a href="https://${esc(PRESET.site)}" target="_blank" rel="noopener">${te("preset_site", { site: PRESET.site })}</a>` : "";
  }
  refreshSources();
}
$("lang").addEventListener("click", () => { lang = lang === "tr" ? "en" : "tr"; store.set("w4c-lang", lang); applyLang(); });
$("snd").addEventListener("click", () => { soundOn = !soundOn; store.set("w4c-sound", soundOn ? "on" : "off"); applyLang(); });
if (PRESET) {
  // A preset is a ready-made data set shipped with the page (used for a personal, private copy).
  for (const l of Object.values(T)) Object.assign(l.cats, PRESET.cats || {});
  for (const [k, c] of Object.entries(PRESET.catColors || {})) { CAT_COLORS[k] = c; LIGHT.add(c); }
  const chat = { name: PRESET.chat.name, wordsByYear: {}, items: PRESET.chat.items.map(([at, title, cat]) => ({ d: stampDate(at), title, cat, n: 0, hm: 0, words: 0 })) };
  const code = PRESET.code ? normalizeCode(PRESET.code) : null;
  $("presetbox").hidden = false;
  $("preset_go").addEventListener("click", () => {
    const R = analyze(chat, code, false);
    if (!R) return;
    R.preset = true;
    if (PRESET.persona) R.personaText = PRESET.persona;
    play(R);
  });
}
// The one-line command opens this page with the Claude Code summary after "#cc=". Returns true when a story started.
async function takeLink() {
  if (!location.hash.startsWith("#cc=")) return false;
  const payload = location.hash.slice(4);
  history.replaceState(null, "", location.pathname); // keep the numbers out of the address bar and bookmarks
  try {
    const raw = await fromHash(payload);
    SRC.code = normalizeCode(raw); keepCode(raw); say(""); refreshSources();
    if (storyOpen()) W.close();
    autoPlay();
    return true;
  } catch (err) {
    track("wrapped_issue", { stage: "setup", reason: err?.message === "old" ? "browser_unsupported" : "invalid_story_link" });
    say(t(err?.message === "old" ? "e_old" : "e_link"), true);
    $("status").scrollIntoView();
    return false;
  }
}
async function boot() {
  if (PEEK) return peek();
  applyLang();
  if (LOCKED) {
    // Not the public home page: its "install and run" steps would only send someone round in a circle.
    for (const el of $("home").children) if (el.tagName === "SECTION") el.hidden = el.id !== "lockbox";
    $("lockbox").hidden = false;
    return;
  }
  const shared = /^\/w\/([a-z0-9]{10})$/.exec(location.pathname);
  if (shared && SERVER) return showShared(shared[1]);
  const params = new URLSearchParams(location.search);
  if (!params.has("demo") && !location.hash.startsWith("#cc=")) {
    track("wrapped_landing_viewed", { handoff: params.get("handoff") === "phone" });
  }
  if (SERVER) {
    // The preview is a 390px-wide phone page, scaled down to whatever the frame measures.
    const fit = () => { const k = $("peek").clientWidth / 390; $("peekf").style.transform = `scale(${k})`; $("peekf").style.height = Math.ceil($("peek").clientHeight / k) + "px"; };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe($("peek"));
    $("peekf").src = "/?peek";
    $("peek").classList.add("live");
  } else { $("paths").hidden = $("priv").hidden = $("faqbox").hidden = true; $("peek").classList.add("bare"); } // a private copy has no server: no command to fetch, no preview to frame
  $("hero-actions").hidden = !SERVER || !!LOCAL;
  if (LOCAL) { $("source-switch").hidden = true; selectSetup("chat"); } // the local server reads Claude Code itself; there is no command to run
  loadKept();
  refreshSources();
  if (location.hash === "#chats") { selectSetup("chat"); history.replaceState(null, "", "/"); $("chat-import").scrollIntoView(); } // the command found no Claude Code here
  if (location.hash === "#faqbox" || location.hash === "#paths") $(location.hash.slice(1)).scrollIntoView(); // the page's text arrives with this script, so the browser's own jump lands short
  if (location.hash === "#setup-help" && !LOCAL) {
    selectSetup("code");
    $("setup-help").hidden = false;
    $("setup-help").scrollIntoView();
    track("wrapped_help_opened", { place: "help_link" });
    const reason = params.get("help");
    if (["remote", "history", "run", "keep"].includes(reason)) {
      $("help-" + reason).open = true;
      track("wrapped_help_topic_opened", { reason, place: "help_link" });
    }
  }
  window.addEventListener("hashchange", takeLink); // the command was run again while this page was already open
  const short = /^\/o\/([a-z0-9]{12})$/.exec(location.pathname);
  if (short) {
    const key = /^#k=([A-Za-z0-9_-]{43})$/.exec(location.hash);
    history.replaceState(null, "", "/"); // the key stays out of the address bar, bookmarks and history
    try {
      if (!key) throw new Error("bad");
      const raw = await fromBlob(short[1], key[1]);
      SRC.code = normalizeCode(raw); keepCode(raw); say(""); refreshSources();
      autoPlay();
      return;
    } catch (err) { say(t(err.message === "gone" ? "e_gone" : err.message === "old" ? "e_crypto" : "e_link"), true); $("status").scrollIntoView(); }
  }
  if (await takeLink()) return;
  if (SERVER && !LOCAL && params.has("demo")) {
    play(demoResult(), false);
    if (params.get("demo") === "cards") W.go(SLIDES.length - 1);
  }
  if (SERVER && !LOCAL && (params.get("ref") === "producthunt" || /(^|\.)producthunt\.com$/.test(document.referrer ? new URL(document.referrer).hostname : ""))) {
    const hi = $("ph_hi"); hi.dataset.t = isLaunchDay() ? "ph_hi" : "ph_hi_after"; hi.textContent = t(hi.dataset.t); hi.hidden = false;
  }
  if (SERVER && !LOCAL) fetch("/api/stats").then(r => r.json()).then(j => { if (j.total >= 25) { $("count").hidden = false; $("count").textContent = t("count", { n: fmt(j.total) }); } }).catch(() => {});
}
boot();
})();
