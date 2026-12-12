package main

import (
	"bytes"
	"image/png"
	"testing"
)

// Every class with every modifier must render in both languages, and every class
// and modifier line must fit the text column at its smallest size.
func TestOGClasses(t *testing.T) {
	if err := loadFonts(); err != nil {
		t.Fatal(err)
	}
	const colW = 616
	for lang, tx := range ogTexts {
		for p, pn := range tx.personas {
			if _, ok := themes[p]; !ok {
				t.Errorf("persona %s has no theme", p)
			}
			if w := textWidth(fitFace(fBlack, pn, 84, 30, colW), pn); w > colW {
				t.Errorf("%s: %q is %dpx at the smallest size, wider than %dpx", lang, pn, w, colW)
			}
			for m, mn := range tx.mods {
				b, err := renderOG(&Share{Name: "Test", Year: 2026, Lang: lang, Persona: p, Mod: m, Level: 99}, "wrapped.example.com")
				if err != nil {
					t.Fatalf("%s %s+%s: %v", lang, p, m, err)
				}
				if _, err := png.Decode(bytes.NewReader(b)); err != nil {
					t.Fatalf("%s %s+%s: not a png: %v", lang, p, m, err)
				}
				if w := textWidth(fitFace(fBold, "+ "+mn, 24, 18, colW), "+ "+mn); w > colW {
					t.Errorf("%s: modifier %q does not fit", lang, mn)
				}
			}
		}
		for _, p := range []string{"pair_programmer", "daylight_commander", "midnight_tinkerer", "night_shift_architect", "day_conversationalist", "night_conversationalist"} {
			if tx.personas[p] == "" {
				t.Errorf("%s: class %s has no name", lang, p)
			}
		}
	}
}
