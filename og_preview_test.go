package main

import (
	"os"
	"testing"
)

func TestOGPreviewFiles(t *testing.T) {
	dir := os.Getenv("OG_OUT")
	if dir == "" {
		t.Skip("set OG_OUT to write previews")
	}
	for i, s := range []Share{
		{Name: "Sam", Year: 2026, Lang: "en", Persona: "night_shift_architect", Mod: "streak_keeper", Level: 21, Chats: 412, Sessions: 96, Tools: 8555},
		{Name: "Bartholomew-Alexander", Year: 2026, Lang: "en", Persona: "day_conversationalist", Level: 27, Chats: 900, Msgs: 12000, Days: 200},
		{Name: "Örnek", Year: 2026, Lang: "tr", Persona: "midnight_tinkerer", Mod: "weekend_warrior", Level: 9, Sessions: 30, Tools: 1200, Prompts: 400},
	} {
		b, err := renderOG(&s, "wrapped.kurnaz.dev")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(dir+"/og-"+string(rune('0'+i))+".png", b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
