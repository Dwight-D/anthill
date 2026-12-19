package bootstrap

import "strings"

// frameworkRelPath is the install-relative path to the provenance file that
// carries the installed-with and skills bullets.
const frameworkRelPath = ".anthill/framework.md"

// Bullet markers in framework.md that the CLI stamps.
const (
	InstalledWithMarker = "- **installed-with:**"
	SkillsMarker        = "- **skills:**"
)

// StampMarker replaces the value of the bullet that starts with marker (for
// example InstalledWithMarker) in framework.md content with value, producing
// "<marker> <value>". The pristine template ships an <angle-bracket>
// placeholder as the value, possibly spanning several lines (from the marker
// line through the line that closes the '>' bracket); the whole span collapses
// into the single stamped line. The newline style of the file is preserved.
// The second result is false, with content returned unchanged, when the marker
// is absent.
func StampMarker(content []byte, marker, value string) ([]byte, bool) {
	text := string(content)
	nl := "\n"
	if strings.Contains(text, "\r\n") {
		nl = "\r\n"
	}
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	start, end, ok := markerSpan(lines, marker)
	if !ok {
		return content, false
	}
	out := append([]string{}, lines[:start]...)
	out = append(out, marker+" "+value)
	out = append(out, lines[end+1:]...)
	return []byte(strings.Join(out, nl)), true
}

// ReadMarker returns the value of the bullet that starts with marker: ""
// (found true) while it is still an <angle-bracket> placeholder, and the text
// after the marker once stamped (a multi-line value is not followed).
func ReadMarker(content []byte, marker string) (value string, found bool) {
	lines := strings.Split(strings.ReplaceAll(string(content), "\r\n", "\n"), "\n")
	for _, ln := range lines {
		t := strings.TrimSpace(ln)
		if !strings.HasPrefix(t, marker) {
			continue
		}
		v := strings.TrimSpace(strings.TrimPrefix(t, marker))
		if strings.HasPrefix(v, "<") {
			return "", true
		}
		return v, true
	}
	return "", false
}

// markerSpan locates the line span of the marker bullet in lines: a single
// line, or for a multi-line <angle-bracket> placeholder the lines through the
// one that closes the '>' bracket.
func markerSpan(lines []string, marker string) (start, end int, ok bool) {
	start = -1
	for i, ln := range lines {
		if strings.HasPrefix(strings.TrimSpace(ln), marker) {
			start = i
			break
		}
	}
	if start == -1 {
		return 0, 0, false
	}
	value := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(lines[start]), marker))
	end = start
	if strings.HasPrefix(value, "<") && !strings.Contains(value, ">") {
		for j := start + 1; j < len(lines); j++ {
			end = j
			if strings.Contains(lines[j], ">") {
				break
			}
		}
	}
	return start, end, true
}

// SyncedThroughMarker is the bullet the pre-0.16 CLI stamped into framework.md.
const SyncedThroughMarker = "- **synced-through:**"

// ConvertSyncedThrough replaces the synced-through bullet of framework.md
// content (the bullet line and its indented continuation lines) with an
// installed-with and a skills bullet carrying the given values. A previously
// stamped installed-with bullet (line plus continuation lines) is removed so
// the file holds exactly one. Everything else is untouched and the newline
// style is preserved. The second result is false, with content returned
// unchanged, when no synced-through bullet exists.
func ConvertSyncedThrough(content []byte, installedWith, skills string) ([]byte, bool) {
	text := string(content)
	nl := "\n"
	if strings.Contains(text, "\r\n") {
		nl = "\r\n"
	}
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	span := func(marker string) (int, int, bool) {
		for i, ln := range lines {
			if strings.HasPrefix(strings.TrimSpace(ln), marker) && !strings.HasPrefix(ln, " ") {
				end := i
				for j := i + 1; j < len(lines); j++ {
					if strings.HasPrefix(lines[j], "  ") && strings.TrimSpace(lines[j]) != "" {
						end = j
						continue
					}
					break
				}
				return i, end, true
			}
		}
		return 0, 0, false
	}
	s, e, ok := span(SyncedThroughMarker)
	if !ok {
		return content, false
	}
	out := append([]string{}, lines[:s]...)
	out = append(out, InstalledWithMarker+" "+installedWith, SkillsMarker+" "+skills)
	out = append(out, lines[e+1:]...)
	lines = out
	// Drop an older installed-with bullet (any occurrence other than ours).
	for i := 0; i < len(lines); i++ {
		if !strings.HasPrefix(lines[i], InstalledWithMarker) || lines[i] == InstalledWithMarker+" "+installedWith {
			continue
		}
		end := i
		for j := i + 1; j < len(lines); j++ {
			if strings.HasPrefix(lines[j], "  ") && strings.TrimSpace(lines[j]) != "" {
				end = j
				continue
			}
			break
		}
		lines = append(lines[:i], lines[end+1:]...)
		i--
	}
	return []byte(strings.Join(lines, nl)), true
}

// WriteFile atomically writes data to path, creating parent directories.
func WriteFile(path string, data []byte) error { return atomicWrite(path, data, 0o644) }
