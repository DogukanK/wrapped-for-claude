package main

import (
	"bytes"
	"embed"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"strconv"
	"strings"
	"sync"
	"unicode"

	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

//go:embed fonts/*.ttf
var fontFS embed.FS

const ogW, ogH = 1200, 630

var (
	fontOnce                sync.Once
	fBlack, fBold, fRegular *opentype.Font
	fontErr                 error
)

func loadFonts() error {
	fontOnce.Do(func() {
		for name, dst := range map[string]**opentype.Font{"ArchivoBlack": &fBlack, "Inter-Bold": &fBold, "Inter-Regular": &fRegular} {
			b, err := fontFS.ReadFile("fonts/" + name + ".ttf")
			if err == nil {
				*dst, err = opentype.Parse(b)
			}
			if err != nil {
				fontErr = err
				return
			}
		}
	})
	return fontErr
}

func face(f *opentype.Font, size float64) font.Face {
	fc, err := opentype.NewFace(f, &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingNone})
	if err != nil {
		panic(err) // only fails on invalid options
	}
	return fc
}

func textWidth(fc font.Face, s string) int { return font.MeasureString(fc, s).Round() }

func drawText(dst draw.Image, fc font.Face, x, y int, c color.Color, s string) {
	d := font.Drawer{Dst: dst, Src: image.NewUniform(c), Face: fc, Dot: fixed.P(x, y)}
	d.DrawString(s)
}

func drawCentered(dst draw.Image, fc font.Face, cx, y int, c color.Color, s string) {
	drawText(dst, fc, cx-textWidth(fc, s)/2, y, c, s)
}

// fitFace returns the largest face between max and min size whose rendering of s fits in width.
func fitFace(f *opentype.Font, s string, max, min float64, width int) font.Face {
	for size := max; ; size -= 4 {
		fc := face(f, size)
		if size <= min || textWidth(fc, s) <= width {
			return fc
		}
	}
}

// theme is the card palette. Each persona owns one, matching the card drawn in the browser.
type theme struct{ bg, fg, accent, accentText color.RGBA }

var (
	cInk    = color.RGBA{0x12, 0x12, 0x12, 0xff}
	cWhite  = color.RGBA{0xff, 0xff, 0xff, 0xff}
	cTomato = color.RGBA{0xff, 0x5a, 0x36, 0xff}
	cCobalt = color.RGBA{0x24, 0x49, 0xff, 0xff}
	cLime   = color.RGBA{0xd4, 0xff, 0x3a, 0xff}
	cPink   = color.RGBA{0xff, 0x8f, 0xc8, 0xff}
	cPaper  = color.RGBA{0xf4, 0xf1, 0xea, 0xff}
)

var themes = map[string]theme{
	"night_owl":       {cCobalt, cWhite, cLime, cInk},
	"orchestrator":    {cTomato, cInk, cLime, cInk},
	"marathoner":      {cInk, cWhite, cLime, cInk},
	"sniper":          {cPink, cInk, cLime, cInk},
	"streaker":        {cLime, cInk, cTomato, cInk},
	"polymath":        {cPaper, cInk, cCobalt, cWhite},
	"weekend_warrior": {cTomato, cInk, cWhite, cInk},
	"day_architect":   {cPaper, cInk, cTomato, cInk},
	// Developer classes. The older personas above stay for cards already published.
	"night_shift_architect":   {cCobalt, cWhite, cLime, cInk},
	"midnight_tinkerer":       {cInk, cWhite, cLime, cInk},
	"daylight_commander":      {cTomato, cInk, cLime, cInk},
	"pair_programmer":         {cPaper, cInk, cTomato, cInk},
	"day_conversationalist":   {cPaper, cInk, cCobalt, cWhite},
	"night_conversationalist": {cPink, cInk, cLime, cInk},
}

func mix(a, b color.RGBA, t float64) color.RGBA {
	m := func(x, y uint8) uint8 { return uint8(float64(x)*(1-t) + float64(y)*t + 0.5) }
	return color.RGBA{m(a.R, b.R), m(a.G, b.G), m(a.B, b.B), 0xff}
}

type ogText struct {
	personas, mods                              map[string]string
	level, peak, cta, kicker                    string
	chats, sessions, tools, msgs, days, prompts string // "\n" marks a line break
	thousands, decimal                          string
}

var ogTexts = map[string]ogText{
	"en": {
		personas: map[string]string{"night_owl": "Night Owl", "orchestrator": "The Orchestrator", "marathoner": "Marathon Runner",
			"sniper": "One-Line Sniper", "streaker": "Streak Machine", "polymath": "The Polymath",
			"weekend_warrior": "Weekend Warrior", "day_architect": "Daylight Architect",
			"pair_programmer": "Pair Programmer", "daylight_commander": "Daylight Commander", "midnight_tinkerer": "Midnight Tinkerer",
			"night_shift_architect": "Night Shift Architect", "day_conversationalist": "Daytime Conversationalist", "night_conversationalist": "Night Conversationalist"},
		mods:  map[string]string{"weekend_warrior": "Weekend Warrior", "streak_keeper": "Streak Keeper", "marathoner": "Marathoner", "rubber_ducker": "Rubber Ducker"},
		level: "Level", peak: "peak hour", cta: "Make yours", kicker: "MY CLASS THIS YEAR",
		chats: "chats", sessions: "Claude Code\nsessions", tools: "tool calls", msgs: "messages", days: "active days", prompts: "prompts",
		thousands: ",", decimal: ".",
	},
	"tr": {
		personas: map[string]string{"night_owl": "Gece Kuşu", "orchestrator": "Orkestra Şefi", "marathoner": "Maraton Koşucusu",
			"sniper": "Tek Cümle Sniper", "streaker": "Seri Makinesi", "polymath": "Her Telden",
			"weekend_warrior": "Hafta Sonu Savaşçısı", "day_architect": "Gündüz Mimarı",
			"pair_programmer": "Eş Programcı", "daylight_commander": "Gündüz Komutanı", "midnight_tinkerer": "Gece Yarısı Tamircisi",
			"night_shift_architect": "Gece Vardiyası Mimarı", "day_conversationalist": "Gündüz Sohbetçisi", "night_conversationalist": "Gece Sohbetçisi"},
		mods:  map[string]string{"weekend_warrior": "Hafta Sonu Savaşçısı", "streak_keeper": "Seri Bekçisi", "marathoner": "Maratoncu", "rubber_ducker": "Lastik Ördekçi"},
		level: "Seviye", peak: "zirve saat", cta: "Seninkini çıkar", kicker: "BU YILKI SINIFIM",
		chats: "sohbet", sessions: "Claude Code\noturumu", tools: "tool çağrısı", msgs: "mesaj", days: "aktif gün", prompts: "prompt",
		thousands: ".", decimal: ",",
	},
}

// num formats a count the way the card does: grouped below 10,000, then 12K, 2.1M.
func (t ogText) num(n int) string {
	switch {
	case n >= 1_000_000:
		return strconv.Itoa(n/1_000_000) + t.decimal + strconv.Itoa(n%1_000_000/100_000) + "M"
	case n >= 10_000:
		return strconv.Itoa((n+500)/1000) + "K"
	}
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + t.thousands + s[i:]
	}
	return s
}

// addCircle and addBar append same-orientation subpaths, so overlaps add up instead of cancelling.
func addCircle(z *vector.Rasterizer, cx, cy, r float64) {
	n := 20
	if r > 20 {
		n = int(math.Min(r, 360)) // large shapes need more sides to look round
	}
	for i := 0; i < n; i++ {
		a := float64(i) / float64(n) * 2 * math.Pi
		x, y := float32(cx+r*math.Cos(a)), float32(cy+r*math.Sin(a))
		if i == 0 {
			z.MoveTo(x, y)
		} else {
			z.LineTo(x, y)
		}
	}
	z.ClosePath()
}

func addBar(z *vector.Rasterizer, cx, cy, ang, r0, r1, half float64) {
	dx, dy := math.Cos(ang), math.Sin(ang)
	nx, ny := -dy*half, dx*half
	pt := func(r, side float64) (float32, float32) {
		return float32(cx + dx*r + nx*side), float32(cy + dy*r + ny*side)
	}
	x, y := pt(r0, -1)
	z.MoveTo(x, y)
	for _, p := range [][2]float64{{r1, -1}, {r1, 1}, {r0, 1}} {
		x, y = pt(p[0], p[1])
		z.LineTo(x, y)
	}
	z.ClosePath()
	addCircle(z, cx+dx*r0, cy+dy*r0, half)
	addCircle(z, cx+dx*r1, cy+dy*r1, half)
}

func addPill(z *vector.Rasterizer, x0, y0, x1, y1 float64) {
	r := (y1 - y0) / 2
	z.MoveTo(float32(x0+r), float32(y0))
	z.LineTo(float32(x1-r), float32(y0))
	for i := 1; i <= 10; i++ {
		a := -math.Pi/2 + float64(i)/10*math.Pi
		z.LineTo(float32(x1-r+r*math.Cos(a)), float32(y0+r+r*math.Sin(a)))
	}
	z.LineTo(float32(x0+r), float32(y1))
	for i := 1; i <= 10; i++ {
		a := math.Pi/2 + float64(i)/10*math.Pi
		z.LineTo(float32(x0+r+r*math.Cos(a)), float32(y0+r+r*math.Sin(a)))
	}
	z.ClosePath()
}

func paint(dst *image.RGBA, z *vector.Rasterizer, c color.Color) {
	z.Draw(dst, dst.Bounds(), image.NewUniform(c), image.Point{})
}

// ogNumbers picks the three headline figures, mirroring the card drawn in the browser.
func ogNumbers(s *Share, t ogText) [][2]string {
	switch {
	case s.Chats > 0 && s.Sessions > 0:
		return [][2]string{{t.num(s.Chats), t.chats}, {t.num(s.Sessions), t.sessions}, {t.num(s.Tools), t.tools}}
	case s.Chats > 0:
		return [][2]string{{t.num(s.Chats), t.chats}, {t.num(s.Msgs), t.msgs}, {t.num(s.Days), t.days}}
	}
	return [][2]string{{t.num(s.Sessions), t.sessions}, {t.num(s.Tools), t.tools}, {t.num(s.Prompts), t.prompts}}
}

// addRoundRect appends a rectangle with round corners of radius r.
func addRoundRect(z *vector.Rasterizer, x0, y0, x1, y1, r float64) {
	corner := func(cx, cy, from float64) {
		for i := 0; i <= 8; i++ {
			a := from + float64(i)/8*math.Pi/2
			z.LineTo(float32(cx+r*math.Cos(a)), float32(cy+r*math.Sin(a)))
		}
	}
	z.MoveTo(float32(x0+r), float32(y0))
	corner(x1-r, y0+r, -math.Pi/2)
	corner(x1-r, y1-r, 0)
	corner(x0+r, y1-r, math.Pi/2)
	corner(x0+r, y0+r, math.Pi)
	z.ClosePath()
}

// drawSpaced draws s with extra space between letters, for small capitals.
func drawSpaced(dst draw.Image, fc font.Face, x, y int, c color.Color, s string, gap int) {
	for _, r := range s {
		ch := string(r)
		drawText(dst, fc, x, y, c, ch)
		x += textWidth(fc, ch) + gap
	}
}

// splitLines breaks s into at most two lines that each fit width at the face's size, or returns nil.
func splitLines(fc font.Face, s string, width int) []string {
	if textWidth(fc, s) <= width {
		return []string{s}
	}
	words := strings.Fields(s)
	for i := len(words) - 1; i > 0; i-- {
		a, b := strings.Join(words[:i], " "), strings.Join(words[i:], " ")
		if textWidth(fc, a) <= width && textWidth(fc, b) <= width {
			return []string{a, b}
		}
	}
	return nil
}

// renderOG draws the 1200x630 link-preview card for a share, in the same style as the cards drawn in the
// browser: the class as a poster, a level seal, the three numbers on a panel. host is shown in the call to action.
func renderOG(s *Share, host string) ([]byte, error) {
	if err := loadFonts(); err != nil {
		return nil, err
	}
	th, ok := themes[s.Persona]
	if !ok {
		th = themes["day_architect"]
	}
	tx, ok := ogTexts[s.Lang]
	if !ok {
		tx = ogTexts["en"]
	}
	dim := mix(th.fg, th.bg, 0.3)
	img := image.NewRGBA(image.Rect(0, 0, ogW, ogH))
	draw.Draw(img, img.Bounds(), image.NewUniform(th.bg), image.Point{}, draw.Src)
	const x0, x1 = 64.0, 1136.0

	// Backdrop: a large accent shape behind the seal, and a dot screen on the left.
	blob := vector.NewRasterizer(ogW, ogH)
	addCircle(blob, 1150, 70, 250)
	paint(img, blob, th.accent)
	dots := vector.NewRasterizer(ogW, ogH)
	for y := 130.0; y < 300; y += 26 {
		for x := 30.0; x < 700; x += 26 {
			addCircle(dots, x, y, 2)
		}
	}
	paint(img, dots, mix(th.bg, th.fg, 0.12))

	// Header.
	drawSpaced(img, face(fBold, 20), int(x0), 74, th.fg, "WRAPPED FOR CLAUDE", 4)

	// The level seal.
	const sx, sy, sr = 1032.0, 186.0, 84.0
	seal := vector.NewRasterizer(ogW, ogH)
	addCircle(seal, sx+5, sy+7, sr)
	paint(img, seal, mix(th.accent, cInk, 0.25))
	seal = vector.NewRasterizer(ogW, ogH)
	addCircle(seal, sx, sy, sr)
	paint(img, seal, th.fg)
	up := strings.ToUpper
	if s.Lang == "tr" {
		up = func(v string) string { return strings.ToUpperSpecial(unicode.TurkishCase, v) }
	}
	drawCentered(img, face(fBold, 15), int(sx), int(sy)-32, th.bg, up(tx.level))
	drawCentered(img, fitFace(fBlack, itoa(s.Level), 64, 30, int(sr*2-40)), int(sx), int(sy)+26, th.bg, itoa(s.Level))
	drawCentered(img, face(fBold, 15), int(sx), int(sy)+52, th.bg, itoa(s.Year))

	// The class, up to two lines, as large as fits left of the seal.
	drawSpaced(img, face(fBold, 18), int(x0), 150, dim, tx.kicker, 3)
	persona := tx.personas[s.Persona]
	if persona == "" {
		persona = strings.ReplaceAll(s.Persona, "_", " ")
	}
	const nameW = 860
	var lines []string
	size := 96.0
	for ; size >= 40; size -= 4 {
		if lines = splitLines(face(fBlack, size), persona, nameW); lines != nil {
			break
		}
	}
	if lines == nil {
		size, lines = 40, []string{persona}
	}
	big := face(fBlack, size)
	y := 150 + int(size*0.98) + 10
	for i, l := range lines {
		if i > 0 {
			y += int(size * 0.92)
		}
		drawText(img, big, int(x0)-2, y, th.fg, l)
	}
	if m := tx.mods[s.Mod]; m != "" {
		mf := fitFace(fBold, "+ "+m, 24, 18, nameW-40)
		w := float64(textWidth(mf, "+ "+m) + 44)
		py := float64(y) + 22
		if py+44 > 412 {
			py = 412 - 44
		}
		pill := vector.NewRasterizer(ogW, ogH)
		addPill(pill, x0, py, x0+w, py+44)
		paint(img, pill, th.fg)
		drawText(img, mf, int(x0)+22, int(py)+30, th.bg, "+ "+m)
	}

	// The three numbers on a panel.
	const pTop, pBot = 424.0, 544.0
	panel := vector.NewRasterizer(ogW, ogH)
	addRoundRect(panel, x0, pTop, x1, pBot, 28)
	paint(img, panel, th.fg)
	labelDim := mix(th.bg, th.fg, 0.3)
	colW := (x1 - x0) / 3
	label := face(fBold, 19)
	for i, n := range ogNumbers(s, tx) {
		x := int(x0 + 32 + float64(i)*colW)
		drawText(img, fitFace(fBlack, n[0], 54, 30, int(colW)-48), x, int(pTop)+66, th.bg, n[0])
		drawText(img, label, x, int(pTop)+98, labelDim, strings.ReplaceAll(n[1], "\n", " "))
	}

	// Whose card, and where to make one.
	name := s.Name
	if name != "" {
		name += " · "
	}
	who := name + tx.level + " " + itoa(s.Level)
	cta := tx.cta
	if host != "" {
		cta += " → " + host
	}
	ctaFace := fitFace(fBold, cta, 22, 16, 560)
	drawText(img, ctaFace, int(x1)-textWidth(ctaFace, cta), 592, th.fg, cta)
	drawText(img, fitFace(fRegular, who, 22, 16, int(x1-x0)-textWidth(ctaFace, cta)-32), int(x0), 592, th.fg, who)

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func pad2(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}
