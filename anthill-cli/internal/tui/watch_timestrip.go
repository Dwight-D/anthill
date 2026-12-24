package tui

import (
	"fmt"
	"strings"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

var markGlyph = map[string]rune{
	"trial": '◆', "surprise": '!', "alert": '▲', "restate": '↻', "escalation": '?', "commit": '●',
}

// mark precedence on one cell: higher wins.
var markPrio = map[string]int{
	"alert": 6, "escalation": 5, "surprise": 4, "trial": 3, "restate": 2, "commit": 1,
}

const spark = "▁▂▃▄▅▆▇█"

// renderTimeStrip draws one lane per depth, the marks, a cost sparkline and
// the start/end/length row. selFrame is the frame drawn solid.
func renderTimeStrip(ts inspector.TimeStrip, selFrame string, width int) []string {
	out := []string{wBold.Render("Time · cost at configured prices")}
	start, ok1 := inspector.ParseTS(ts.Start)
	end, ok2 := inspector.ParseTS(ts.End)
	if !ok1 || !ok2 {
		return append(out, wDim.Render("  no time data"))
	}
	span := end.Sub(start).Seconds()
	if span <= 0 {
		span = 1
	}
	tw := width - 4
	if tw < 8 {
		tw = 8
	}
	cell := func(ts string) (int, bool) {
		t, ok := inspector.ParseTS(ts)
		if !ok {
			return 0, false
		}
		c := int(t.Sub(start).Seconds() / span * float64(tw))
		if c < 0 {
			c = 0
		}
		if c > tw-1 {
			c = tw - 1
		}
		return c, true
	}
	laneOf := map[string]int{}
	rows := make([][]rune, len(ts.Lanes))
	prio := make([][]int, len(ts.Lanes))
	for i, ln := range ts.Lanes {
		rows[i] = []rune(strings.Repeat(" ", tw))
		prio[i] = make([]int, tw)
		for j, b := range ln.Bars {
			laneOf[b.Frame] = i
			a, _ := cell(b.Start)
			z := tw - 1
			if b.End != "" {
				if c, ok := cell(b.End); ok {
					z = c
				}
			}
			if z < a {
				z = a
			}
			fill := '▓'
			switch {
			case b.OnPath || b.Frame == selFrame:
				fill = '█'
			case j%2 == 1:
				fill = '▒'
			}
			for c := a; c <= z; c++ {
				rows[i][c] = fill
			}
		}
	}
	for _, m := range ts.Marks {
		g, ok := markGlyph[m.Kind]
		c, ok2 := cell(m.TS)
		if !ok || !ok2 || len(rows) == 0 {
			continue
		}
		l := laneOf[m.Frame]
		if p := markPrio[m.Kind]; p > prio[l][c] {
			prio[l][c] = p
			rows[l][c] = g
		}
	}
	for i, ln := range ts.Lanes {
		out = append(out, fit(fmt.Sprintf("d%-2d ", ln.Depth)+string(rows[i]), width))
	}
	maxUSD := 0.0
	for _, p := range ts.Cost {
		if p.USD > maxUSD {
			maxUSD = p.USD
		}
	}
	if len(ts.Cost) > 0 {
		sp := []rune(spark)
		line := make([]rune, tw)
		k := 0
		cur := 0.0
		for c := 0; c < tw; c++ {
			cellEnd := start.Add(timeSeconds(float64(c+1) / float64(tw) * span))
			for k < len(ts.Cost) {
				t, ok := inspector.ParseTS(ts.Cost[k].TS)
				if ok && t.After(cellEnd) {
					break
				}
				cur = ts.Cost[k].USD
				k++
			}
			idx := 0
			if maxUSD > 0 {
				idx = int(cur / maxUSD * 7)
			}
			if idx > 7 {
				idx = 7
			}
			line[c] = sp[idx]
		}
		out = append(out, fit("$   "+string(line), width))
	}
	left := fmtClock(ts.Start, false)
	right := fmtClock(ts.End, false) + " · " + fmtDur(span)
	if maxUSD > 0 {
		right += " · max " + fmtUSD(maxUSD)
	}
	gap := width - len(left) - len([]rune(right))
	if gap < 1 {
		gap = 1
	}
	out = append(out, fit(left+strings.Repeat(" ", gap)+right, width))
	return out
}
