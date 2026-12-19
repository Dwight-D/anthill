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
