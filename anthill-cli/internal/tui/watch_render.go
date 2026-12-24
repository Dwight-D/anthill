package tui

import (
	"fmt"
	"strings"
	"time"

	"github.com/charmbracelet/lipgloss"
	xansi "github.com/charmbracelet/x/ansi"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

// watchLoc is the zone clock times are shown in. A var so tests can pin it.
var watchLoc = time.Local

// wideWidth is the width from which the side sections sit beside the stack.
const wideWidth = 120

var (
	wDim    = lipgloss.NewStyle().Foreground(lipgloss.Color("8"))
	wBold   = lipgloss.NewStyle().Bold(true)
	wCyan   = lipgloss.NewStyle().Foreground(lipgloss.Color("6"))
	wGreen  = lipgloss.NewStyle().Foreground(lipgloss.Color("2"))
	wRed    = lipgloss.NewStyle().Foreground(lipgloss.Color("1"))
	wYellow = lipgloss.NewStyle().Foreground(lipgloss.Color("3"))
	wSelect = lipgloss.NewStyle().Bold(true).Reverse(true)
)

// fmtDur renders seconds as 45s, 12m, 2h05m.
func fmtDur(sec float64) string {
	if sec < 0 {
		sec = 0
	}
	s := int(sec + 0.5)
	switch {
	case s < 60:
		return fmt.Sprintf("%ds", s)
	case s < 3600:
		return fmt.Sprintf("%dm", s/60)
	}
	return fmt.Sprintf("%dh%02dm", s/3600, (s%3600)/60)
}

// fmtUSD renders a dollar amount.
func fmtUSD(n float64) string { return fmt.Sprintf("$%.2f", n) }

// shortText is the first clause of s, cut to n cells with an ellipsis.
func shortText(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	cut := len(s)
	for _, sep := range []string{". ", "; ", ": "} {
		if i := strings.Index(s, sep); i >= 0 && i < cut {
			cut = i
		}
	}
	s = s[:cut]
	return truncateCells(s, n)
}

// fit cuts a possibly styled line to at most w cells.
func fit(s string, w int) string {
	if w <= 0 {
		return ""
	}
	if lipgloss.Width(s) <= w {
		return s
	}
	return xansi.Truncate(s, w, "…")
}

// wrapLines wraps s to w cells and keeps at most max lines (0: all); a cut
// ends its last line with an ellipsis.
func wrapLines(s string, w, max int) []string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	lines := strings.Split(wrapCells(s, w), "\n")
	if max > 0 && len(lines) > max {
		lines = lines[:max]
		lines[max-1] = truncateCells(lines[max-1]+"…", w)
	}
	return lines
}

func indentLines(lines []string, prefix string) []string {
	out := make([]string, len(lines))
	for i, l := range lines {
		out[i] = prefix + l
	}
	return out
}

func fmtClock(ts string, secs bool) string {
	t, ok := inspector.ParseTS(ts)
	if !ok {
		return "--:--"
	}
	if secs {
		return t.In(watchLoc).Format("15:04:05")
	}
	return t.In(watchLoc).Format("15:04")
}

// watchSelectables lists what the selection moves over: path levels (frame
// id), then returns newest first ("r:<frame>").
func watchSelectables(v *inspector.View) []string {
	var out []string
	for _, l := range v.Path {
		out = append(out, l.ID)
	}
	for i := len(v.Returns) - 1; i >= 0; i-- {
		out = append(out, "r:"+v.Returns[i].Frame)
	}
	return out
}

// selFrame is the frame id a selectable names.
func selFrame(sel string) string { return strings.TrimPrefix(sel, "r:") }

func standingGlyph(s string) string {
	switch s {
	case "promising":
		return "+"
	case "good-enough":
		return "✓"
	case "dead":
		return "✗"
	}
	return "·"
}

func standingStyle(s string) lipgloss.Style {
	switch s {
	case "promising":
		return wCyan
	case "good-enough":
		return wGreen
	case "dead":
		return wRed
	}
	return wDim
}

// renderRunStrip is the fixed header: run line, goal line, alert chips.
func renderRunStrip(v *inspector.View, width int) []string {
	r := v.Run
	parts := []string{wBold.Render(r.Name), r.ID, r.Status}
	if v.Live || r.Live {
		parts = append(parts, wGreen.Render("● live"))
	}
	if r.Note != "" {
		parts = append(parts, wYellow.Render(r.Note))
	}
	parts = append(parts, fmtDur(r.ElapsedSeconds))
	cost := fmtUSD(r.SpentUsd)
	if r.BudgetUsd != nil {
		cost += " of " + fmtUSD(*r.BudgetUsd)
	}
	cost += " at configured prices"
	parts = append(parts, cost, fmt.Sprintf("%d frames", r.Frames),
		fmt.Sprintf("depth %d of %d", r.Depth, r.MaxDepth))
	lines := []string{fit(strings.Join(parts, "  "), width)}
	goal := r.GoalLine
	if goal == "" {
		goal = r.Goal
	}
	if goal != "" {
		lines = append(lines, fit(wDim.Render(goal), width))
	}
	var chips []string
	for _, a := range v.Alerts {
		if a.Active {
			chips = append(chips, wRed.Render(fmt.Sprintf("▲ %s %s", a.Rule, orDash(a.Frame))))
		}
	}
	if n := len(r.Missing); n > 0 {
		chips = append(chips, wDim.Render(fmt.Sprintf("%d part(s) not recorded in this run", n)))
	}
	if len(chips) > 0 {
		lines = append(lines, fit(strings.Join(chips, "  "), width))
	}
	return lines
}

func orDash(s string) string {
	if s == "" {
		return "-"
	}
	return s
}

// renderWatchBody lays out the stack, time strip and side sections. anchors
// map a selectable to the body line of its block.
func renderWatchBody(v *inspector.View, sel string, width int) ([]string, map[string]int) {
	if width >= wideWidth {
		side := width * 30 / 100
		if side < 34 {
			side = 34
		}
		if side > 50 {
			side = 50
		}
		main := width - side - 2
		left, anchors := renderStack(v, sel, main)
		left = append(left, "")
		left = append(left, renderTimeStrip(v.TimeStrip, selFrame(sel), main)...)
		right, ranch := renderSide(v, sel, side, len(left))
		right, remap := alignSideHeadings(right, left)
		for k, n := range ranch {
			if m, ok := remap[n]; ok {
				n = m
			}
			anchors[k] = n
		}
		n := len(left)
		if len(right) > n {
			n = len(right)
		}
		lines := make([]string, n)
		for i := 0; i < n; i++ {
			l, r := "", ""
			if i < len(left) {
				l = left[i]
			}
			if i < len(right) {
				r = right[i]
			}
			lines[i] = fit(padCells(l, main)+"  "+r, width)
		}
		return lines, anchors
	}
	lines, anchors := renderStack(v, sel, width)
	lines = append(lines, "")
	lines = append(lines, renderTimeStrip(v.TimeStrip, selFrame(sel), width)...)
	lines = append(lines, "")
	base := len(lines)
	side, ranch := renderSide(v, sel, width, 0)
	for k, n := range ranch {
		anchors[k] = base + n
	}
	return append(lines, side...), anchors
}

// alignSideHeadings moves the side headings so each shares a line with
// non-blank main-column text: it drops the blank line above a heading that
// lands on a blank or missing main line, else pads until one does. It returns
// the new lines and a map from old to new line index.
func alignSideHeadings(right, left []string) ([]string, map[int]int) {
	remap := map[int]int{}
	var out []string
	filled := func(i int) bool { return i < len(left) && strings.TrimSpace(left[i]) != "" }
	for i, l := range right {
		switch strings.TrimSpace(xansi.Strip(l)) {
		case "Came back", "Needs a person", "Alerts":
			if !filled(len(out)) {
				if n := len(out); n > 0 && strings.TrimSpace(out[n-1]) == "" && filled(n-1) {
					out = out[:n-1]
				} else {
					for len(out) < len(left) && !filled(len(out)) {
						out = append(out, "")
					}
				}
			}
		}
		remap[i] = len(out)
		out = append(out, l)
	}
	return out, remap
}

// renderStack is one block per path level, root first.
func renderStack(v *inspector.View, sel string, width int) ([]string, map[string]int) {
	anchors := map[string]int{}
	if len(v.Path) == 0 {
		return []string{wDim.Render("No frames yet.")}, anchors
	}
	var lines []string
	for i, l := range v.Path {
		anchors[l.ID] = len(lines)
		lines = append(lines, renderLevel(l, i, sel == l.ID, width)...)
		lines = append(lines, "")
	}
	return lines[:len(lines)-1], anchors
}

// renderLevel is the block of one path level.
func renderLevel(l inspector.PathLevel, idx int, selected bool, width int) []string {
	min := idx
	if min > 6 {
		min = 6
	}
	ind := strings.Repeat(" ", 2*min)
	w := width - 2*min - 2
	if w < 10 {
		w = 10
	}
	var body []string
	name := l.Bet
	if idx == 0 {
		name = "root"
	} else if name == "" {
		name = l.Label
	}
	head := fmt.Sprintf("%s  %s", l.ID, name)
	if l.AtWork {
		head += "  " + wCyan.Render("at work")
	}
	head += "  " + l.Status
	if l.WantSource != "" && l.WantSource != "state" {
		body = append(body, wDim.Render(fit("sent for: "+shortText(l.Want, 300), w)))
	} else {
		for _, s := range wrapLines("want: "+l.Want, w, 3) {
			body = append(body, s)
		}
	}
	if l.Bar != "" {
		body = append(body, wrapLines("bar: "+l.Bar, w, 2)...)
	}
	if len(l.Row) > 0 {
		body = append(body, chipLines(l, w)...)
	}
	if l.AtWork && l.Activity != nil {
		body = append(body, activityLines(l.Activity, w)...)
	}
	if l.Trial != nil {
		t := "trial " + l.Trial.ID + " · " + fmtUSD(l.Trial.UsdTotal)
		if l.Trial.DeliveredAt == "" {
			t += " · not delivered"
		}
		body = append(body, t)
		body = append(body, renderRivals(*l.Trial, w)...)
	}
	ver := "no state"
	if l.StateVersion > 0 {
		ver = fmt.Sprintf("v%d", l.StateVersion)
	}
	body = append(body, wDim.Render(fit(fmt.Sprintf("%s · open %s · %s subtree · %d sent / %d answered",
		ver, fmtDur(l.OpenSeconds), fmtUSD(l.UsdTotal), l.DescentsSent, l.DescentsAnswered), w)))

	gutter := "  "
	if selected {
		gutter = selectionMarker
	}
	out := []string{fit(ind+gutter+head, width)}
	if selected {
		out[0] = fit(ind+wSelect.Render(strings.TrimRight(gutter, " "))+" "+head, width)
	}
	for _, b := range body {
		out = append(out, fit(ind+"  "+b, width))
	}
	return out
}

func chipLines(l inspector.PathLevel, w int) []string {
	var lines []string
	cur, curW := "row:", 4
	for _, b := range l.Row {
		txt := b.Name + " " + standingGlyph(b.Standing)
		if l.Taking == b.Name {
			txt = "→" + txt
		}
		txt = "[" + txt + "]"
		st := standingStyle(b.Standing)
		if l.Taking == b.Name {
			st = st.Bold(true)
		}
		cw := lipgloss.Width(txt)
		if curW+1+cw > w && curW > 4 {
			lines = append(lines, cur)
			cur, curW = "    ", 4
		}
		cur += " " + st.Render(truncateCells(txt, w-5))
		curW += 1 + cw
	}
	return append(lines, cur)
}

func activityLines(a *inspector.Activity, w int) []string {
	var out []string
	switch {
	case a.InFlight != nil:
		sum := a.InFlight.Summary
		if sum == "" {
			sum = "(input not recorded in this run)"
		}
		out = append(out, fit(fmt.Sprintf("doing: %s: %s · %ds", a.InFlight.Name, sum, int(a.InFlight.Seconds)), w))
	case len(a.RecentTools) > 0:
		t := a.RecentTools[len(a.RecentTools)-1]
		sum := t.Summary
		if sum == "" {
			sum = "(input not recorded in this run)"
		}
		out = append(out, fit(fmt.Sprintf("last %s: %s", t.Name, sum), w))
	default:
		out = append(out, "no tool call yet")
	}
	if a.Said != nil && a.Said.Text != "" {
		out = append(out, fit(fmt.Sprintf("said: %q", truncateCells(a.Said.Text, 200)), w))
	} else {
		out = append(out, wDim.Render("(what it said is not recorded in this run)"))
	}
	idle := "idle " + fmtDur(a.IdleSeconds)
	if a.SinceReturnSeconds > 0 {
		idle += " · no return for " + fmtDur(a.SinceReturnSeconds)
	}
	if a.Throttled {
		idle += " · throttled"
	}
	pct := int(a.Context.Fraction*100 + 0.5)
	filled := int(a.Context.Fraction*8 + 0.5)
	if filled > 8 {
		filled = 8
	}
	if filled < 0 {
		filled = 0
	}
	idle += fmt.Sprintf(" · cycle %d · context %d%% %s%s", a.Cycle, pct,
		strings.Repeat("▰", filled), strings.Repeat("▱", 8-filled))
	out = append(out, fit(idle, w))
	return out
}

// renderRivals lays the rivals of a trial side by side, or stacked when the
// columns would be narrower than 26 cells.
func renderRivals(tr inspector.TrialView, width int) []string {
	n := len(tr.Rivals)
	if n == 0 {
		return nil
	}
	cw := (width - 3*(n-1)) / n
	side := n > 1 && cw >= 26
	if n == 1 {
		cw = width
		side = true
	}
	colW := cw
	if !side {
		colW = width
	}
	cols := make([][]string, n)
	for i, r := range tr.Rivals {
		cols[i] = rivalLines(r, colW)
	}
	if !side {
		var out []string
		for i, c := range cols {
			if i > 0 {
				out = append(out, "")
			}
			out = append(out, c...)
		}
		return out
	}
	h := 0
	for _, c := range cols {
		if len(c) > h {
			h = len(c)
		}
	}
	out := make([]string, h)
	for i := 0; i < h; i++ {
		cells := make([]string, n)
		for j, c := range cols {
			s := ""
			if i < len(c) {
				s = c[i]
			}
			cells[j] = padCells(s, cw)
		}
		out[i] = strings.TrimRight(strings.Join(cells, " │ "), " ")
	}
	return out
}

func rivalLines(r inspector.Rival, w int) []string {
	head := fmt.Sprintf("%d. %s", r.Index, r.Bet)
	if r.Chosen {
		head += " ✓ chosen"
	}
	lines := []string{truncateCells(head, w)}
	if r.Chosen {
		lines[0] = wGreen.Render(lines[0])
	} else {
		lines[0] = wBold.Render(lines[0])
	}
	lines = append(lines, wrapLines(shortText(r.Expect, 90), w, 3)...)
	tail := r.Ground
	if tail == "" {
		tail = r.Status
	}
	lines = append(lines, truncateCells(fmt.Sprintf("%s · %s · %s · %s", orDash(r.Frame),
		fmtUSD(r.UsdTotal), fmtDur(r.WallSeconds), tail), w))
	if r.Surprise != "" {
		lines = append(lines, wrapLines("surprise: "+shortText(r.Surprise, 100), w, 2)...)
	}
	next := r.NextStanding
	if next == "" {
		next = "pending"
	}
	lines = append(lines, truncateCells("next state: "+next, w))
	return lines
}

func sideHeading(s string) string { return wBold.Render(s) }

// renderSide is the three side sections. Anchors are keyed "r:<frame>" for
// the returns.
//
// With budget > 0 (the wide layout) the sections are fitted to that many
// lines so every heading sits beside the stack: first items drop their
// continuation lines, then older returns are folded into a "more" line.
func renderSide(v *inspector.View, sel string, width, budget int) ([]string, map[string]int) {
	out, anchors := renderSideMode(v, sel, width, false, 0)
	if budget <= 0 || len(out) <= budget {
		return out, anchors
	}
	out, anchors = renderSideMode(v, sel, width, true, 0)
	for keep := len(v.Returns); len(out) > budget && keep > 1; {
		keep--
		out, anchors = renderSideMode(v, sel, width, true, keep)
	}
	return out, anchors
}

// renderSideMode renders the side sections; compact drops continuation
// lines, keep > 0 shows only that many returns (the newest, and the selected
// one when older).
func renderSideMode(v *inspector.View, sel string, width int, compact bool, keep int) ([]string, map[string]int) {
	anchors := map[string]int{}
	var out []string
	item := func(selected bool, first string, rest ...string) {
		g := "  "
		if selected {
			g = selectionMarker
		}
		ws := width - 2
		if ws < 8 {
			ws = 8
		}
		maxFirst := 3
		if compact {
			maxFirst = 1
		}
		for i, l := range wrapLines(first, ws, maxFirst) {
			if i == 0 {
				out = append(out, fit(g+l, width))
			} else {
				out = append(out, fit("  "+l, width))
			}
		}
		if compact {
			rest = nil
		}
		for _, r := range rest {
			for _, l := range wrapLines(r, ws-2, 2) {
				out = append(out, fit("    "+l, width))
			}
		}
	}
	out = append(out, sideHeading("Came back"))
	if len(v.Returns) == 0 {
		out = append(out, wDim.Render("  nothing yet"))
	}
	shown, hidden := 0, 0
	for i := len(v.Returns) - 1; i >= 0; i-- {
		r := v.Returns[i]
		key := "r:" + r.Frame
		if keep > 0 && shown >= keep && sel != key {
			hidden++
			continue
		}
		shown++
		anchors[key] = len(out)
		line := fmt.Sprintf("%s  %s · %s · %s · %s", r.Bet, r.Frame, fmtUSD(r.UsdTotal), fmtDur(r.WallSeconds), r.Ground)
		if r.Early {
			line += " (early)"
		}
		var rest []string
		if r.Surprise != "" {
			s := r.SurpriseShort
			if s == "" {
				s = shortText(r.Surprise, 100)
			}
			rest = append(rest, "surprise: "+s)
		}
		item(sel == key, line, rest...)
	}
	if hidden > 0 {
		out = append(out, wDim.Render(fmt.Sprintf("  … %d more", hidden)))
	}
	out = append(out, "", sideHeading("Needs a person"))
	if len(v.NeedsPerson) == 0 {
		out = append(out, wDim.Render("  nothing"))
	}
	for _, n := range v.NeedsPerson {
		tag := "[escalation] "
		if n.Kind != "escalation" {
			tag = "[guess] "
		}
		var rest []string
		if n.Check != "" {
			rest = append(rest, "check: "+truncateCells(n.Check, 100))
		}
		item(false, tag+truncateCells(n.Text, 160), rest...)
	}
	out = append(out, "", sideHeading("Alerts"))
	if len(v.Alerts) == 0 {
		out = append(out, wDim.Render("  none"))
	}
	for _, a := range v.Alerts {
		state := "cleared"
		if a.Active {
			state = "active"
		}
		scope := a.Frame
		if scope == "" {
			scope = a.Scope
		}
		item(false, fmt.Sprintf("[%s] %s %s · %g/%g", state, a.Rule, scope, a.Value, a.Threshold))
	}
	return out, anchors
}

func timeSeconds(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }
