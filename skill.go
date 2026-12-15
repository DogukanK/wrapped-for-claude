package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

const fullYearRetentionDays = 365

// renderSkill returns the /wrapped Claude Code SKILL.md with public filled in.
func renderSkill(public string) ([]byte, error) {
	pub := strings.TrimRight(public, "/")
	if !originRe.MatchString(pub) {
		return nil, errors.New("invalid Wrapped origin")
	}
	raw, err := fs.ReadFile(webFS, "web/skill.md")
	if err != nil {
		return nil, err
	}
	return bytes.ReplaceAll(raw, []byte("__WRAPPED_ORIGIN__"), []byte(pub)), nil
}

// installSkill writes <claudeDir>/skills/wrapped/SKILL.md so "/wrapped" works in every Claude Code session.
func installSkill(claudeDir, public string) (string, error) {
	if strings.TrimSpace(claudeDir) == "" {
		return "", errors.New("missing Claude config directory")
	}
	content, err := renderSkill(public)
	if err != nil {
		return "", err
	}
	skillDir := filepath.Join(claudeDir, "skills", "wrapped")
	if err := os.MkdirAll(skillDir, 0o755); err != nil {
		return "", err
	}
	dest := filepath.Join(skillDir, "SKILL.md")
	tmp := dest + ".tmp"
	if err := os.WriteFile(tmp, content, 0o644); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	return dest, nil
}

// uninstallSkill removes <claudeDir>/skills/wrapped/SKILL.md and its folder when empty.
func uninstallSkill(claudeDir string) (string, bool, error) {
	if strings.TrimSpace(claudeDir) == "" {
		return "", false, errors.New("missing Claude config directory")
	}
	skillDir := filepath.Join(claudeDir, "skills", "wrapped")
	dest := filepath.Join(skillDir, "SKILL.md")
	if err := os.Remove(dest); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return dest, false, nil
		}
		return dest, false, err
	}
	_ = os.Remove(skillDir) // succeeds only when no user files remain inside
	return dest, true, nil
}

// keepFullYear sets cleanupPeriodDays to at least 365 in <claudeDir>/settings.json while preserving every other key.
func keepFullYear(claudeDir string) (dest string, prev int, changed bool, err error) {
	if strings.TrimSpace(claudeDir) == "" {
		return "", 0, false, errors.New("missing Claude config directory")
	}
	if err := os.MkdirAll(claudeDir, 0o700); err != nil {
		return "", 0, false, err
	}
	dest = filepath.Join(claudeDir, "settings.json")
	cfg := map[string]json.RawMessage{}
	existing, readErr := os.ReadFile(dest)
	if readErr == nil && len(bytes.TrimSpace(existing)) > 0 {
		if err := json.Unmarshal(existing, &cfg); err != nil || cfg == nil {
			return dest, 0, false, fmt.Errorf("could not parse %s as a JSON object", dest)
		}
		if raw, ok := cfg["cleanupPeriodDays"]; ok {
			var cur int
			if json.Unmarshal(raw, &cur) == nil {
				prev = cur
				if cur >= fullYearRetentionDays {
					return dest, cur, false, nil
				}
			}
		}
		// Keep a backup next to settings.json before editing an existing file.
		_ = os.WriteFile(dest+".bak", existing, 0o600)
	} else if readErr != nil && !errors.Is(readErr, os.ErrNotExist) {
		return dest, 0, false, readErr
	}

	val, _ := json.Marshal(fullYearRetentionDays)
	cfg["cleanupPeriodDays"] = val
	out, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return dest, prev, false, err
	}
	out = append(out, '\n')
	tmp := dest + ".tmp"
	if err := os.WriteFile(tmp, out, 0o600); err != nil {
		return dest, prev, false, err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return dest, prev, false, err
	}
	return dest, prev, true, nil
}
