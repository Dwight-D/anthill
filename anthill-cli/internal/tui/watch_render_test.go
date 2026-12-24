package tui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

func init() { watchLoc = time.UTC }

func loadFixture(t testing.TB, name string, out any) {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "inspector", "testdata", name))
	if err != nil {
		t.Fatalf("fixture %s: %v", name, err)
	}
	if err := json.Unmarshal(b, out); err != nil {
		t.Fatalf("fixture %s: %v", name, err)
	}
}

func loadView(t testing.TB, name string) *inspector.View {
	t.Helper()
	v := &inspector.View{}
	loadFixture(t, name, v)
	return v
}

func loadDetail(t testing.TB, name string) *inspector.FrameDetail {
	t.Helper()
	d := &inspector.FrameDetail{}
	loadFixture(t, name, d)
	return d
}

func plain(lines []string) []string {
	out := make([]string, len(lines))
	for i, l := range lines {
		out[i] = ansi.Strip(l)
	}
	return out
}

func firstLine(lines []string, sub string) int {
	for i, l := range lines {
		if strings.Contains(l, sub) {
			return i
		}
	}
	return -1
}

func lastLinePrefix(lines []string, prefix string) int {
	idx := -1
	for i, l := range lines {
		if strings.HasPrefix(l, prefix) {
			idx = i
		}
	}
	return idx
}

// leftCols is the first n cells of every line (plain, one rune per cell here).
func leftCols(lines []string, n int) []string {
	out := make([]string, len(lines))
	for i, l := range lines {
		r := []rune(l)
		if len(r) > n {
			r = r[:n]
		}
		out[i] = string(r)
	}
	return out
}

func rightCols(l string, from int) string {
	r := []rune(l)
	if len(r) <= from {
		return ""
	}
	return strings.TrimSpace(string(r[from:]))
}

var rivalHead = regexp.MustCompile(`\d\. concept-(warb|hold|expe)`)

func TestWatchRender140(t *testing.T) {
	v := loadView(t, "view-bh-solo1-at.json")
	strip := strings.Join(plain(renderRunStrip(v, 140)), "\n")
	for _, want := range []string{"bh-solo1", "$10.04 of $50.00", "depth"} {
		if !strings.Contains(strip, want) {
			t.Errorf("run strip lacks %q:\n%s", want, strip)
		}
	}

	body, anchors := renderWatchBody(v, "", 140)
	lines := plain(body)
	main := leftCols(lines, 96)
	mainText := strings.Join(main, "\n")

	i1, i5, i6 := firstLine(main, "F-0001"), firstLine(main, "F-0005"), firstLine(main, "F-0006")
	if i1 < 0 || i5 < 0 || i6 < 0 || !(i1 < i5 && i5 < i6) {
		t.Fatalf("level headers not in path order: F-0001@%d F-0005@%d F-0006@%d", i1, i5, i6)
	}
	for _, id := range []string{"F-0001", "F-0005", "F-0006"} {
		if _, ok := anchors[id]; !ok {
			t.Errorf("anchors lacks %s", id)
		}
	}
	for _, l := range v.Path {
		for _, b := range l.Row {
			if !strings.Contains(mainText, b.Name) {
				t.Errorf("level %s row bet %q missing from the stack", l.ID, b.Name)
			}
		}
	}

	sideBySide := false
	for _, l := range main {
		if len(rivalHead.FindAllString(l, -1)) == 3 {
			sideBySide = true
		}
	}
	if !sideBySide {
		t.Errorf("no line holds the three rivals side by side at 140 columns")
	}

	for _, want := range []string{"Time · cost", "d0 ", "d1 ", "d2 "} {
		if !strings.Contains(mainText, want) {
			t.Errorf("time strip lacks %q", want)
		}
	}
	if lastLinePrefix(main, "$   ") < 0 {
		t.Errorf("no cost sparkline row (starting %q)", "$   ")
	}

	for _, h := range []string{"Came back", "Needs a person", "Alerts"} {
		found := false
		for i, l := range lines {
			if strings.HasPrefix(rightCols(l, 98), h) {
				found = true
				if strings.TrimSpace(main[i]) == "" {
					t.Errorf("heading %q sits on a line with no stack or time-strip text", h)
				}
			}
		}
		if !found {
			t.Errorf("side heading %q not in the right-hand column", h)
		}
	}
}

func TestWatchRender80(t *testing.T) {
	v := loadView(t, "view-bh-solo1-at.json")
	for _, l := range renderRunStrip(v, 80) {
		if w := lipgloss.Width(l); w > 80 {
			t.Errorf("strip line %d cells: %q", w, l)
		}
	}
	body, _ := renderWatchBody(v, "", 80)
	for _, l := range body {
		if w := lipgloss.Width(l); w > 80 {
			t.Errorf("line of %d cells > 80: %q", w, ansi.Strip(l))
		}
	}
	lines := plain(body)
	text := strings.Join(lines, "\n")

	i1, i5, i6 := firstLine(lines, "F-0001"), firstLine(lines, "F-0005"), firstLine(lines, "F-0006")
	if i1 < 0 || i5 < 0 || i6 < 0 || !(i1 < i5 && i5 < i6) {
		t.Fatalf("level headers not in order: %d %d %d", i1, i5, i6)
	}
	for _, l := range v.Path {
		for _, b := range l.Row {
			if !strings.Contains(text, b.Name) {
				t.Errorf("row bet %q missing at 80 columns", b.Name)
			}
		}
	}
	for _, want := range []string{"Time · cost", "d0 ", "d1 ", "d2 ", "Came back", "Needs a person", "Alerts"} {
		if !strings.Contains(text, want) {
			t.Errorf("80-column render lacks %q", want)
		}
	}
	for _, l := range lines {
		if len(rivalHead.FindAllString(l, -1)) > 1 {
			t.Errorf("two rivals on one line at 80 columns: %q", l)
		}
	}
	if n := len(rivalHead.FindAllString(text, -1)); n != 3 {
		t.Errorf("rival headings = %d, want 3 (stacked)", n)
	}
	spark := lastLinePrefix(lines, "$   ")
	cameBack := firstLine(lines, "Came back")
	if spark < 0 || cameBack < 0 || cameBack <= spark {
		t.Errorf("Came back heading (line %d) must follow the time strip (sparkline line %d)", cameBack, spark)
	}
}

func TestWatchRenderNoLineWider(t *testing.T) {
	views := []*inspector.View{loadView(t, "view-bh-solo1-at.json"), loadView(t, "view-bh-solo1.json"), loadView(t, "view-live.json")}
	details := []*inspector.FrameDetail{loadDetail(t, "frame-F-0001.json"), loadDetail(t, "frame-F-0002.json")}
	for _, w := range []int{60, 80, 100, 140, 200} {
		for vi, v := range views {
			body, _ := renderWatchBody(v, "", w)
			for _, l := range append(body, renderRunStrip(v, w)...) {
				if lw := lipgloss.Width(l); lw > w {
					t.Errorf("view %d width %d: line of %d cells: %q", vi, w, lw, ansi.Strip(l))
				}
			}
		}
		for di, d := range details {
			for _, l := range renderDetail(d, "F-0001", w) {
				if lw := lipgloss.Width(l); lw > w {
					t.Errorf("detail %d width %d: line of %d cells: %q", di, w, lw, ansi.Strip(l))
				}
			}
		}
	}
}

func liveLevel(t *testing.T) inspector.PathLevel {
	t.Helper()
	v := loadView(t, "view-live.json")
	l := v.Path[len(v.Path)-1]
	if !l.AtWork {
		t.Fatalf("fixture's last level is not at work")
	}
	return l
}

func TestWatchRenderLive(t *testing.T) {
	l := liveLevel(t)
	l.Activity = &inspector.Activity{
		Frame: l.ID, Status: "running", Cycle: 3, IdleSeconds: 5, SinceReturnSeconds: 400,
		InFlight: &inspector.InFlight{Name: "Bash", Summary: "go test ./...", Seconds: 42},
		Said:     &inspector.Said{Text: "checking the build"},
		Context:  inspector.ContextUse{Tokens: 120000, Cap: 300000, Fraction: 0.4},
	}
	text := strings.Join(plain(renderLevel(l, 1, false, 96)), "\n")
	for _, want := range []string{"at work", "doing: Bash: go test ./... · 42s", `said: "checking the build"`, "cycle 3", "context 40%"} {
		if !strings.Contains(text, want) {
			t.Errorf("at-work level lacks %q:\n%s", want, text)
		}
	}

	l.Activity.InFlight.Summary = ""
	l.Activity.Said = nil
	l.Activity.Throttled = true
	text = strings.Join(plain(renderLevel(l, 1, false, 96)), "\n")
	for _, want := range []string{"(input not recorded in this run)", "(what it said is not recorded in this run)", "throttled"} {
		if !strings.Contains(text, want) {
			t.Errorf("at-work level lacks %q:\n%s", want, text)
		}
	}

	l.Activity.InFlight = nil
	l.Activity.RecentTools = nil
	text = strings.Join(plain(renderLevel(l, 1, false, 96)), "\n")
	if !strings.Contains(text, "no tool call yet") {
		t.Errorf("no in-flight and no recent tools should read %q:\n%s", "no tool call yet", text)
	}

	l.Activity.RecentTools = []inspector.ToolUse{{At: "2026-12-24T11:53:00Z", Name: "shell", Summary: "ls -l"}}
	text = strings.Join(plain(renderLevel(l, 1, false, 96)), "\n")
	if !strings.Contains(text, "last shell") {
		t.Errorf("a recent tool should read %q:\n%s", "last shell", text)
	}
}

func TestWatchRenderEdgeCases(t *testing.T) {
	v := loadView(t, "view-bh-solo1-at.json")

	empty := *v
	empty.Path = nil
	body, _ := renderWatchBody(&empty, "", 100)
	if !strings.Contains(strings.Join(plain(body), "\n"), "No frames yet.") {
		t.Errorf("empty path should show %q", "No frames yet.")
	}

	nb := *v
	nb.Run.BudgetUsd = nil
	strip := strings.Join(plain(renderRunStrip(&nb, 140)), "\n")
	if strings.Contains(strip, " of $") {
		t.Errorf("null budget should drop 'of $B': %s", strip)
	}
	if !strings.Contains(strip, "$10.04") {
		t.Errorf("spent missing from the strip: %s", strip)
	}

	l := v.Path[1]
	l.WantSource = "descent"
	l.Want = "fetch the thing"
	if txt := strings.Join(plain(renderLevel(l, 1, false, 96)), "\n"); !strings.Contains(txt, "sent for: ") {
		t.Errorf("non-state want should read 'sent for:':\n%s", txt)
	}

	tr := *v.Path[0].Trial
	tr.DeliveredAt = ""
	tr.Rivals = append([]inspector.Rival(nil), tr.Rivals...)
	tr.Rivals[0].NextStanding = ""
	txt := strings.Join(plain(renderRivals(tr, 140)), "\n")
	if !strings.Contains(txt, "pending") {
		t.Errorf("missing nextStanding should read pending:\n%s", txt)
	}
	root := v.Path[0]
	root.Trial = &tr
	if txt := strings.Join(plain(renderLevel(root, 0, false, 96)), "\n"); !strings.Contains(txt, "not delivered") {
		t.Errorf("trial without deliveredAt should read 'not delivered':\n%s", txt)
	}
}

func TestWatchFormatHelpers(t *testing.T) {
	for in, want := range map[float64]string{45: "45s", 720: "12m", 7500: "2h05m"} {
		if got := fmtDur(in); got != want {
			t.Errorf("fmtDur(%v) = %q, want %q", in, got, want)
		}
	}
	if got := fmtUSD(10.0441); got != "$10.04" {
		t.Errorf("fmtUSD = %q", got)
	}
	if got := fmtUSD(50); got != "$50.00" {
		t.Errorf("fmtUSD(50) = %q", got)
	}
	if got := shortText("short", 20); got != "short" {
		t.Errorf("shortText unchanged = %q", got)
	}
	long := strings.Repeat("word ", 40)
	got := shortText(long, 30)
	if n := len([]rune(got)); n > 30 || !strings.HasSuffix(got, "…") {
		t.Errorf("shortText cut = %q (%d runes)", got, n)
	}
}

// ---- time strip ----

func tsFixture() inspector.TimeStrip {
	return inspector.TimeStrip{
		Start: "2026-12-24T10:00:00Z", End: "2026-12-24T10:10:00Z",
		Lanes: []inspector.Lane{
			{Depth: 0, Bars: []inspector.Bar{{Frame: "F-0001", Start: "2026-12-24T10:00:00Z", End: "2026-12-24T10:10:00Z", OnPath: true}}},
			{Depth: 1, Bars: []inspector.Bar{
				{Frame: "F-0002", Start: "2026-12-24T10:00:00Z", End: "2026-12-24T10:05:00Z"},
				{Frame: "F-0003", Start: "2026-12-24T10:05:00Z", End: "2026-12-24T10:10:00Z"},
			}},
			{Depth: 2, Bars: []inspector.Bar{{Frame: "F-0004", Start: "2026-12-24T10:03:00Z", End: "2026-12-24T10:03:01Z"}}},
		},
		Marks: []inspector.Mark{
			{TS: "2026-12-24T10:05:00Z", Kind: "surprise", Frame: "F-0001"},
			{TS: "2026-12-24T10:05:00Z", Kind: "alert", Frame: "F-0001"},
			{TS: "2026-12-24T10:08:00Z", Kind: "commit", Frame: "F-0001"},
		},
		Cost: []inspector.CostPoint{
			{TS: "2026-12-24T10:00:00Z", USD: 0},
			{TS: "2026-12-24T10:05:00Z", USD: 1},
			{TS: "2026-12-24T10:10:00Z", USD: 2},
		},
	}
}

func laneRow(t *testing.T, lines []string, prefix string) []rune {
	t.Helper()
	for _, l := range lines {
		if strings.HasPrefix(l, prefix) {
			return []rune(l)
		}
	}
	t.Fatalf("no line starting %q in:\n%s", prefix, strings.Join(lines, "\n"))
	return nil
}

func TestWatchTimeStrip(t *testing.T) {
	lines := plain(renderTimeStrip(tsFixture(), "", 44)) // tw = 40
	if firstLine(lines, "Time · cost") < 0 {
		t.Errorf("heading missing")
	}
	d0 := laneRow(t, lines, "d0 ")
	if d0[4] != '█' {
		t.Errorf("on-path bar should fill with █, got %q", string(d0[4]))
	}
	if d0[4+20] != '▲' {
		t.Errorf("alert should win over surprise on a cell, got %q", string(d0[4+20]))
	}
	if d0[4+32] != '●' {
		t.Errorf("commit mark at 10:08 = cell 32, got %q", string(d0[4+32]))
	}
	d1 := laneRow(t, lines, "d1 ")
	a, b := d1[4], d1[4+25]
	if (a != '▓' && a != '▒') || (b != '▓' && b != '▒') || a == b {
		t.Errorf("consecutive off-path bars should alternate ▓/▒, got %q and %q", string(a), string(b))
	}
	d2 := laneRow(t, lines, "d2 ")
	if d2[4+12] == ' ' {
		t.Errorf("a one-second bar must fill at least one cell (cell 12): %q", string(d2))
	}
	sp := laneRow(t, lines, "$   ")
	if sp[4] != '▁' || sp[4+39] != '█' {
		t.Errorf("sparkline should run ▁ to █, got %q … %q", string(sp[4]), string(sp[4+39]))
	}
	last := strings.Join(lines[len(lines)-1:], "")
	for _, want := range []string{"10:00", "10:10", "10m", "max $2.00"} {
		if !strings.Contains(last, want) {
			t.Errorf("last row lacks %q: %q", want, last)
		}
	}

	sel := plain(renderTimeStrip(tsFixture(), "F-0002", 44))
	if r := laneRow(t, sel, "d1 "); r[4] != '█' {
		t.Errorf("selected frame's bar should fill with █, got %q", string(r[4]))
	}
}

func TestWatchTimeStripEdges(t *testing.T) {
	ts := tsFixture()
	ts.Cost = nil
	for _, l := range plain(renderTimeStrip(ts, "", 44)) {
		if strings.HasPrefix(l, "$   ") {
			t.Errorf("empty cost drops the sparkline row, got %q", l)
		}
	}
	ts = tsFixture()
	ts.End = ts.Start // zero span is treated as 1 s
	ts.Lanes[0].Bars[0].End = ""
	_ = renderTimeStrip(ts, "", 44)
	ts = tsFixture()
	ts.Lanes[0].Bars[0].End = "" // an open bar runs to the end of the strip
	d0 := laneRow(t, plain(renderTimeStrip(ts, "", 44)), "d0 ")
	if d0[4+38] == ' ' && d0[4+39] == ' ' {
		t.Errorf("a bar without end should run to the strip end: %q", string(d0))
	}
}

// ---- detail ----

func TestWatchDetailVersionsAndDescents(t *testing.T) {
	d := loadDetail(t, "frame-F-0001.json")
	for _, w := range []int{100, 80} {
		lines := plain(renderDetail(d, "F-0001", w))
		text := strings.Join(lines, "\n")
		i3, i2, i1 := firstLine(lines, "v3"), firstLine(lines, "v2"), firstLine(lines, "v1")
		if i3 < 0 || i2 < 0 || i1 < 0 || !(i3 < i2 && i2 < i1) {
			t.Fatalf("width %d: versions not listed newest first: v3@%d v2@%d v1@%d", w, i3, i2, i1)
		}
		if !strings.Contains(text, "build-poc: promising → good-enough") {
			t.Errorf("width %d: v3 change line missing", w)
		}
		if !strings.Contains(text, "build-poc: untried → promising") {
			t.Errorf("width %d: v2 change line missing", w)
		}
		if !strings.Contains(text, "the root frame: the goal") {
			t.Errorf("width %d: root frame should read %q", w, "the root frame: the goal")
		}
		var child *inspector.Child
		for i := range d.Children {
			if d.Children[i].Frame == "F-0002" {
				child = &d.Children[i]
			}
		}
		if child == nil || child.Descent == nil || child.Answer == nil || len(child.Answer.Happened) == 0 {
			t.Fatalf("fixture child F-0002 incomplete")
		}
		expStart := string([]rune(child.Descent.Expect)[:12])
		happStart := string([]rune(child.Answer.Happened[0])[:12])
		hdr, both := false, false
		for _, l := range lines {
			if strings.Contains(l, "expected") && strings.Contains(l, "came back") {
				hdr = true
			}
			if strings.Contains(l, expStart) && strings.Contains(l, happStart) {
				both = true
			}
		}
		if !hdr {
			t.Errorf("width %d: no line holds both column labels 'expected' and 'came back'", w)
		}
		if !both {
			t.Errorf("width %d: no line holds the start of F-0002's expectation (%q) beside the start of what came back (%q)", w, expStart, happStart)
		}
	}
}

func TestWatchDetailLeafExpectedBesideCameBack(t *testing.T) {
	d := loadDetail(t, "frame-F-0002.json")
	if d.Descent == nil || d.Answer == nil || len(d.Answer.Happened) == 0 {
		t.Fatalf("fixture frame-F-0002 lacks descent or answer")
	}
	expStart := string([]rune(d.Descent.Expect)[:12])
	happStart := string([]rune(d.Answer.Happened[0])[:12])
	for _, w := range []int{100, 80} {
		lines := plain(renderDetail(d, "F-0002", w))
		hdr, both := false, false
		for _, l := range lines {
			if strings.Contains(l, "expected") && strings.Contains(l, "came back") {
				hdr = true
			}
			if strings.Contains(l, expStart) && strings.Contains(l, happStart) {
				both = true
			}
		}
		if !hdr || !both {
			t.Errorf("width %d: own expected/came back pair not side by side (labels %v, texts %v)", w, hdr, both)
		}
		if strings.Contains(strings.Join(lines, "\n"), "the root frame") {
			t.Errorf("width %d: a frame with a descent is not the root frame", w)
		}
	}
	// below 60 columns the two are stacked and labelled
	narrow := strings.Join(plain(renderDetail(d, "F-0002", 50)), "\n")
	if !strings.Contains(narrow, "expected:") || !strings.Contains(narrow, "came back:") {
		t.Errorf("narrow detail should stack with 'expected:' and 'came back:' labels")
	}
}

func TestWatchDetailEdges(t *testing.T) {
	text := strings.Join(plain(renderDetail(&inspector.FrameDetail{}, "F-0009", 100)), "\n")
	if !strings.Contains(text, "(no state versions)") {
		t.Errorf("empty versions should read '(no state versions)':\n%s", text)
	}
	d := &inspector.FrameDetail{Versions: []inspector.Version{{Version: 1, At: "2026-12-24T09:00:00Z", Source: "state"}}}
	if txt := strings.Join(plain(renderDetail(d, "F-0009", 100)), "\n"); !strings.Contains(txt, "no change") {
		t.Errorf("a version with no diff should read 'no change':\n%s", txt)
	}
}
