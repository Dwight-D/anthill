package tui

import (
	"fmt"
	"strings"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

// twoCols puts left and right side by side (each (width-3)/2 cells, separated
// by " │ "), or stacked with labels when the width is under 60.
func twoCols(leftLabel string, left []string, rightLabel string, right []string, width int) []string {
	if width < 60 {
		out := []string{wDim.Render(leftLabel + ":")}
		out = append(out, indentLines(left, "  ")...)
		out = append(out, wDim.Render(stackedLabel(rightLabel)))
		return append(out, indentLines(right, "  ")...)
	}
	cw := (width - 3) / 2
	l := append([]string{wDim.Render(leftLabel)}, left...)
	r := append([]string{wDim.Render(rightLabel)}, right...)
	h := len(l)
	if len(r) > h {
		h = len(r)
	}
	out := make([]string, h)
	for i := 0; i < h; i++ {
		a, b := "", ""
		if i < len(l) {
			a = l[i]
		}
		if i < len(r) {
			b = r[i]
		}
		out[i] = strings.TrimRight(padCells(a, cw)+" │ "+padCells(b, cw), " ")
	}
	return out
}

// stackedLabel turns "came back · ground" into "came back: ground" and
// "came back" into "came back:".
func stackedLabel(l string) string {
	if head, rest, ok := strings.Cut(l, " · "); ok {
		return head + ": " + rest
	}
	return l + ":"
}

func cameBackLines(a *inspector.Answer, happenedCut, surpriseCut, w int) []string {
	if a == nil {
		return []string{wDim.Render("not back yet")}
	}
	var out []string
	for _, h := range a.Happened {
		out = append(out, wrapLines("• "+truncateCells(h, happenedCut), w, 0)...)
	}
	if a.Surprise != "" {
		out = append(out, wrapLines("surprise: "+truncateCells(a.Surprise, surpriseCut), w, 0)...)
	}
	if len(out) == 0 {
		out = []string{wDim.Render("(nothing recorded)")}
	}
	return out
}

func cameBackLabel(a *inspector.Answer) string {
	if a != nil && a.Ground != "" {
		return "came back · " + a.Ground
	}
	return "came back"
}

func changeLines(v inspector.Version) []string {
	d := v.Diff
	if d == nil {
		return []string{"no change"}
	}
	var out []string
	if d.WantChanged {
		out = append(out, "want changed")
	}
	if d.BarChanged {
		out = append(out, "bar changed")
	}
	for _, a := range d.Added {
		out = append(out, "+ "+a)
	}
	for _, a := range d.Dropped {
		out = append(out, "− "+a)
	}
	for _, m := range d.Moved {
		out = append(out, fmt.Sprintf("%s: %s → %s", m.Name, m.From, m.To))
	}
	for _, a := range d.AssumptionsAdded {
		out = append(out, "+ assumption: "+truncateCells(a, 60))
	}
	for _, a := range d.AssumptionsDropped {
		out = append(out, "− assumption: "+truncateCells(a, 60))
	}
	for _, p := range d.PictureNew {
		out = append(out, "new: "+truncateCells(p, 140))
	}
	if len(out) == 0 {
		out = []string{"no change"}
	}
	return out
}

// renderDetail is the page of one frame: how it was opened, its state
// versions, what it sent down and its files.
func renderDetail(d *inspector.FrameDetail, frame string, width int) []string {
	var out []string
	add := func(ls ...string) {
		for _, l := range ls {
			out = append(out, fit(l, width))
		}
	}
	heading := func(s string) { add("", wBold.Render(s)) }
	wrapAdd := func(s string, indent string) {
		for _, l := range wrapLines(s, width-len(indent), 0) {
			add(indent + l)
		}
	}
	add(fmt.Sprintf("%s %s   %s", frame, d.Label, wDim.Render("esc closes")))

	heading("Opened for")
	if d.Descent == nil {
		add(wDim.Render("the root frame: the goal"))
	} else {
		wrapAdd(d.Descent.Bet+" — "+d.Descent.Why, "")
		if d.Descent.For != "" {
			wrapAdd("for: "+d.Descent.For, "")
		}
		cw := (width - 3) / 2
		if width < 60 {
			cw = width - 2
		}
		add(twoCols("expected", wrapLines(d.Descent.Expect, cw, 0),
			cameBackLabel(d.Answer), cameBackLines(d.Answer, 400, 400, cw), width)...)
	}

	heading("State versions")
	if len(d.Versions) == 0 {
		add(wDim.Render("(no state versions)"))
	}
	for i := len(d.Versions) - 1; i >= 0; i-- {
		v := d.Versions[i]
		line := fmt.Sprintf("v%d  %s", v.Version, fmtClock(v.At, true))
		if len(v.RestatedAfter) > 0 {
			line += " · after " + strings.Join(v.RestatedAfter, ", ")
		}
		add(wBold.Render(line + "  (" + v.Source + ")"))
		for _, c := range changeLines(v) {
			add("  " + c)
		}
	}

	heading("Sent down: expected, and what came back")
	if len(d.Children) == 0 {
		add(wDim.Render("nothing sent down"))
	}
	cw := (width - 3) / 2
	if width < 60 {
		cw = width - 2
	}
	for _, c := range d.Children {
		add(wBold.Render(fmt.Sprintf("%s  %s  %s · %s", c.Frame, c.Label, fmtUSD(c.UsdTotal), fmtDur(c.WallSeconds))))
		exp := []string{wDim.Render("(no descent)")}
		if c.Descent != nil {
			exp = wrapLines(truncateCells(c.Descent.Expect, 400), cw, 0)
		}
		if c.Answer == nil {
			add(twoCols("expected", exp, "status · "+c.Status, []string{wDim.Render("not back yet")}, width)...)
			continue
		}
		add(twoCols("expected", exp, cameBackLabel(c.Answer), cameBackLines(c.Answer, 240, 300, cw), width)...)
	}

	heading("Files")
	f := d.Files
	if len(f.Scratch) == 0 && len(f.Pointers) == 0 && f.Commit == nil {
		add(wDim.Render("none"))
	}
	for _, s := range f.Scratch {
		add(fmt.Sprintf("%s (%d)", s.Path, s.Size))
	}
	for _, p := range f.Pointers {
		line := p.Kind + ": " + p.Text
		if p.Exists != nil && !*p.Exists {
			line += " (missing)"
		}
		add(line)
	}
	if f.Commit != nil {
		sha := f.Commit.SHA
		if len(sha) > 7 {
			sha = sha[:7]
		}
		line := "commit " + sha
		if len(f.Commit.Files) > 0 {
			line += ": " + strings.Join(f.Commit.Files, ", ")
		}
		add(line)
	}
	if len(d.Missing) > 0 {
		add("")
		for _, m := range d.Missing {
			add(wDim.Render(m))
		}
	}
	return out
}
