package tui

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

// fakeSource is a WatchSource that serves fixtures and records its calls.
type fakeSource struct {
	mu        sync.Mutex
	view      func(run string) *inspector.View
	viewErr   error
	detail    *inspector.FrameDetail
	runs      []inspector.RunListItem
	ch        chan inspector.StreamMsg
	viewRuns  []string
	detailFor []string
}

func (f *fakeSource) View(ctx context.Context, run string) (*inspector.View, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.viewRuns = append(f.viewRuns, run)
	if f.viewErr != nil {
		return nil, f.viewErr
	}
	return f.view(run), nil
}

func (f *fakeSource) FrameDetail(ctx context.Context, run, frame string) (*inspector.FrameDetail, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.detailFor = append(f.detailFor, frame)
	return f.detail, nil
}

func (f *fakeSource) ListRuns(ctx context.Context) ([]inspector.RunListItem, error) {
	return f.runs, nil
}

func (f *fakeSource) Stream(ctx context.Context, run string) (<-chan inspector.StreamMsg, error) {
	return f.ch, nil
}

func (f *fakeSource) calls() (views, details []string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.viewRuns...), append([]string(nil), f.detailFor...)
}

// msgsOf runs a command and returns what it produced, flattening batches.
// Commands that block (a stream wait) are abandoned after a short wait.
func msgsOf(cmd tea.Cmd) []tea.Msg {
	if cmd == nil {
		return nil
	}
	out := make(chan tea.Msg, 1)
	go func() { out <- cmd() }()
	var first tea.Msg
	select {
	case first = <-out:
	case <-time.After(300 * time.Millisecond):
		return nil
	}
	if b, ok := first.(tea.BatchMsg); ok {
		var all []tea.Msg
		for _, c := range b {
			all = append(all, msgsOf(c)...)
		}
		return all
	}
	return []tea.Msg{first}
}

func findViewMsg(t *testing.T, cmd tea.Cmd) viewMsg {
	t.Helper()
	for _, m := range msgsOf(cmd) {
		if vm, ok := m.(viewMsg); ok {
			return vm
		}
	}
	t.Fatalf("the command produced no viewMsg")
	return viewMsg{}
}

func step(m WatchModel, msg tea.Msg) (WatchModel, tea.Cmd) {
	nm, cmd := m.Update(msg)
	return nm.(WatchModel), cmd
}

func wpress(m WatchModel, s string) (WatchModel, tea.Cmd) {
	switch s {
	case "enter":
		return step(m, tea.KeyMsg{Type: tea.KeyEnter})
	case "esc":
		return step(m, tea.KeyMsg{Type: tea.KeyEsc})
	case "up":
		return step(m, tea.KeyMsg{Type: tea.KeyUp})
	case "down":
		return step(m, tea.KeyMsg{Type: tea.KeyDown})
	case "ctrl+c":
		return step(m, tea.KeyMsg{Type: tea.KeyCtrlC})
	}
	return step(m, tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(s)})
}

func sized(m WatchModel, w, h int) WatchModel {
	m, _ = step(m, tea.WindowSizeMsg{Width: w, Height: h})
	return m
}

func screen(m WatchModel) string { return ansi.Strip(m.View()) }

func newLiveModel(t *testing.T) (WatchModel, *fakeSource, *inspector.View) {
	t.Helper()
	live := loadView(t, "view-live.json")
	src := &fakeSource{view: func(string) *inspector.View { return live }, ch: make(chan inspector.StreamMsg, 4)}
	m := sized(NewWatch(src, live), 140, 40)
	return m, src, live
}

func openStream(t *testing.T, m WatchModel, src *fakeSource) WatchModel {
	t.Helper()
	m, cmd := step(m, streamOpenMsg{gen: m.gen, ch: src.ch, cancel: func() {}})
	if m.upd != updStream {
		t.Fatalf("upd = %v after a successful open, want updStream", m.upd)
	}
	if cmd == nil {
		t.Fatalf("opening the stream must go on waiting for events")
	}
	return m
}

func TestWatchStreamEventRefreshes(t *testing.T) {
	m, src, live := newLiveModel(t)
	if m.Init() == nil {
		t.Fatalf("a live run's Init must open the stream")
	}
	m = openStream(t, m, src)

	m, cmd := step(m, streamEventMsg{gen: m.gen})
	if !m.refreshPending || cmd == nil {
		t.Fatalf("an event should start a debounce: refreshPending=%v cmd=%v", m.refreshPending, cmd != nil)
	}
	// a second event while one is pending starts no second refresh
	m, _ = step(m, streamEventMsg{gen: m.gen})

	m, cmd = step(m, refreshMsg{gen: m.gen})
	if cmd == nil {
		t.Fatalf("refreshMsg must fetch the view")
	}
	vm := findViewMsg(t, cmd)
	if views, _ := src.calls(); len(views) == 0 || views[len(views)-1] != live.Run.Key {
		t.Errorf("the refresh should fetch run %q, fetched %v", live.Run.Key, views)
	}

	updated := *live
	updated.Run.SpentUsd = 77.77
	vm.view = &updated
	m, _ = step(m, vm)
	if m.refreshPending {
		t.Errorf("refreshPending must clear when the view arrives")
	}
	if !strings.Contains(screen(m), "$77.77") {
		t.Errorf("the new view is not on screen:\n%s", screen(m))
	}
}

func TestWatchStreamEndFetchesOnceAndStops(t *testing.T) {
	m, src, _ := newLiveModel(t)
	cancelled := false
	m, _ = step(m, streamOpenMsg{gen: m.gen, ch: src.ch, cancel: func() { cancelled = true }})
	m, cmd := step(m, streamEndMsg{gen: m.gen})
	if m.upd != updNone {
		t.Errorf("upd = %v after end, want updNone", m.upd)
	}
	if !cancelled {
		t.Errorf("end must cancel the stream")
	}
	findViewMsg(t, cmd) // one last fetch
}

func TestWatchStreamFailFallsBackToPolling(t *testing.T) {
	cases := map[string]func(m WatchModel) tea.Msg{
		"open error": func(m WatchModel) tea.Msg { return streamOpenMsg{gen: m.gen, err: errors.New("boom")} },
		"stream err": func(m WatchModel) tea.Msg { return streamErrMsg{gen: m.gen, err: errors.New("broke")} },
		"closed":     func(m WatchModel) tea.Msg { return streamClosedMsg{gen: m.gen} },
	}
	for name, mk := range cases {
		t.Run(name, func(t *testing.T) {
			m, src, _ := newLiveModel(t)
			if name != "open error" {
				m = openStream(t, m, src)
			}
			m, cmd := step(m, mk(m))
			if m.upd != updPolling {
				t.Fatalf("upd = %v, want updPolling", m.upd)
			}
			if cmd == nil {
				t.Errorf("polling must be scheduled")
			}
			if !strings.Contains(screen(m), "stream failed; polling every 2s") {
				t.Errorf("status line lacks the fallback notice:\n%s", screen(m))
			}
		})
	}
}

func TestWatchPollReschedules(t *testing.T) {
	m, src, live := newLiveModel(t)
	m, _ = step(m, streamOpenMsg{gen: m.gen, err: errors.New("boom")})
	if m.pollEvery != 2*time.Second || m.debounce != time.Second {
		t.Errorf("pollEvery=%v debounce=%v, want 2s and 1s", m.pollEvery, m.debounce)
	}

	m, cmd := step(m, pollMsg{gen: m.gen})
	vm := findViewMsg(t, cmd)
	if views, _ := src.calls(); len(views) != 1 {
		t.Fatalf("one poll should make one fetch, made %d", len(views))
	}
	// the next poll is scheduled when the fetch has returned
	m, next := step(m, vm)
	if next == nil || m.upd != updPolling {
		t.Fatalf("a live view in polling mode must schedule the next poll (cmd=%v upd=%v)", next != nil, m.upd)
	}

	// a view that is no longer live ends polling
	done := *live
	done.Live = false
	m, next = step(m, viewMsg{gen: m.gen, view: &done})
	if m.upd != updNone {
		t.Errorf("upd = %v after a non-live view, want updNone", m.upd)
	}
	if len(msgsOf(next)) != 0 {
		t.Errorf("no further poll once the run is not live")
	}
}

func TestWatchStaleGenDropped(t *testing.T) {
	m, src, live := newLiveModel(t)
	m, _ = step(m, tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("r")})
	src.runs = []inspector.RunListItem{{Key: "x/1"}, {Key: "x/2"}}
	m, _ = step(m, runsMsg{gen: m.gen, runs: src.runs})
	oldGen := m.gen
	m, _ = wpress(m, "down")
	m, _ = wpress(m, "enter")
	if m.gen == oldGen {
		t.Fatalf("switching run must bump gen")
	}

	other := *live
	other.Run.SpentUsd = 55.55
	before := m.view
	m, cmd := step(m, viewMsg{gen: oldGen, view: &other})
	if m.view != before {
		t.Errorf("a view of an earlier gen replaced the current one")
	}
	if cmd != nil && len(msgsOf(cmd)) != 0 {
		t.Errorf("a stale message must not trigger work")
	}
	upd := m.upd
	m, _ = step(m, streamOpenMsg{gen: oldGen, ch: src.ch, cancel: func() {}})
	if m.upd != upd {
		t.Errorf("a stale streamOpenMsg changed upd")
	}
	_, cmd = step(m, pollMsg{gen: oldGen})
	if views, _ := src.calls(); cmd != nil {
		if len(msgsOf(cmd)) != 0 {
			t.Errorf("a stale poll fetched (%v)", views)
		}
	}
}

func TestWatchSelectOpenClose(t *testing.T) {
	v := loadView(t, "view-bh-solo1-at.json")
	src := &fakeSource{view: func(string) *inspector.View { return v }, detail: loadDetail(t, "frame-F-0001.json")}
	m := sized(NewWatch(src, v), 140, 200) // tall: the detail lists versions newest first and v1 must be on screen without scrolling
	if m.Init() != nil {
		t.Errorf("a finished run must not open a stream")
	}

	m, _ = wpress(m, "down")
	m, _ = wpress(m, "j")
	if m.selIdx != 2 {
		t.Fatalf("selIdx = %d after down and j, want 2", m.selIdx)
	}
	m, _ = wpress(m, "k")
	m, _ = wpress(m, "up")
	if m.selIdx != 0 {
		t.Fatalf("selIdx = %d after k and up, want 0", m.selIdx)
	}

	m, cmd := wpress(m, "enter")
	var dm detailMsg
	for _, msg := range msgsOf(cmd) {
		if d, ok := msg.(detailMsg); ok {
			dm = d
		}
	}
	if _, details := src.calls(); len(details) != 1 || details[0] != "F-0001" {
		t.Fatalf("enter should fetch the detail of F-0001, fetched %v", details)
	}
	if dm.detail == nil {
		t.Fatalf("no detailMsg produced")
	}
	m, _ = step(m, dm)
	if !m.detailOpen {
		t.Fatalf("detail not open")
	}
	text := screen(m)
	for _, want := range []string{"v3", "v2", "v1"} {
		if !strings.Contains(text, want) {
			t.Errorf("open detail lacks %q:\n%s", want, text)
		}
	}
	m, _ = wpress(m, "esc")
	if m.detailOpen {
		t.Errorf("esc did not close the detail")
	}
	if !strings.Contains(screen(m), "F-0005") {
		t.Errorf("closing the detail should show the stack again")
	}
}

func TestWatchSelectReturn(t *testing.T) {
	v := loadView(t, "view-bh-solo1-at.json")
	src := &fakeSource{view: func(string) *inspector.View { return v }, detail: loadDetail(t, "frame-F-0002.json")}
	m := sized(NewWatch(src, v), 140, 40)
	for i := 0; i < len(v.Path); i++ {
		m, _ = wpress(m, "down") // past the levels onto the first return
	}
	_, cmd := wpress(m, "enter")
	msgsOf(cmd)
	want := v.Returns[len(v.Returns)-1].Frame // returns are listed newest first
	if _, details := src.calls(); len(details) != 1 || details[0] != want {
		t.Errorf("selecting the first return should open %s, fetched %v", want, details)
	}
}

func TestWatchRunPickerSwitches(t *testing.T) {
	m, src, live := newLiveModel(t)
	src.runs = []inspector.RunListItem{
		{Key: "x/1", Name: "alpha-run"}, {Key: "x/2", Name: "beta-run"}, {Key: "x/3", Name: "gamma-run"},
	}
	src.view = func(run string) *inspector.View {
		v := *live
		v.Run.Key = run
		return &v
	}
	m, cmd := wpress(m, "r")
	if cmd == nil {
		t.Fatalf("r should fetch the run list")
	}
	m, _ = step(m, runsMsg{gen: m.gen, runs: src.runs})
	text := screen(m)
	for _, r := range src.runs {
		if !strings.Contains(text, r.Name) && !strings.Contains(text, r.Key) {
			t.Errorf("picker lacks run %q:\n%s", r.Name, text)
		}
	}

	// cancel keeps the run and the gen
	gen := m.gen
	c, _ := wpress(m, "esc")
	if c.gen != gen || c.run != live.Run.Key || c.picker != nil {
		t.Errorf("esc must cancel the picker (gen %d->%d run %q picker %v)", gen, c.gen, c.run, c.picker)
	}

	for i := 0; i < 5; i++ {
		m, _ = wpress(m, "up")
	}
	m, _ = wpress(m, "down")
	m, cmd = wpress(m, "enter")
	if m.gen != gen+1 {
		t.Errorf("gen = %d, want %d", m.gen, gen+1)
	}
	if m.picker != nil {
		t.Errorf("picker should close on enter")
	}
	vm := findViewMsg(t, cmd)
	if views, _ := src.calls(); views[len(views)-1] != "x/2" {
		t.Fatalf("switch should fetch x/2, fetched %v", views)
	}
	m, cmd = step(m, vm)
	if m.run != "x/2" {
		t.Errorf("run = %q, want x/2", m.run)
	}
	if cmd == nil {
		t.Errorf("a live view after a switch should open its stream")
	}
}

func TestWatchHelpAndQuit(t *testing.T) {
	m, _, _ := newLiveModel(t)
	base := screen(m)
	m, _ = wpress(m, "?")
	if !m.help {
		t.Fatalf("? should open the help")
	}
	if screen(m) == base {
		t.Errorf("help should replace the body")
	}
	m, _ = wpress(m, "?")
	if m.help {
		t.Errorf("? again should close the help")
	}
	m, _ = wpress(m, "?")
	m, _ = wpress(m, "esc")
	if m.help {
		t.Errorf("esc should close the help")
	}

	for name, k := range map[string]string{"q": "q", "ctrl+c": "ctrl+c"} {
		for _, state := range []string{"plain", "help"} {
			mm := m
			if state == "help" {
				mm, _ = wpress(mm, "?")
			}
			_, cmd := wpress(mm, k)
			if cmd == nil {
				t.Errorf("%s (%s) returned no command", name, state)
				continue
			}
			if _, ok := cmd().(tea.QuitMsg); !ok {
				t.Errorf("%s (%s) did not quit", name, state)
			}
		}
	}
}

func TestWatchServerLostKeepsPolling(t *testing.T) {
	m, src, live := newLiveModel(t)
	m, _ = step(m, streamOpenMsg{gen: m.gen, err: errors.New("boom")})
	lost := &inspector.UnreachableError{URL: "http://127.0.0.1:4711", Err: errors.New("connection refused")}
	m, cmd := step(m, viewMsg{gen: m.gen, err: lost})
	if cmd == nil || m.upd != updPolling {
		t.Fatalf("a lost server must keep polling (cmd=%v upd=%v)", cmd != nil, m.upd)
	}
	text := screen(m)
	if !strings.Contains(text, "not reachable") || !strings.Contains(text, "retrying") {
		t.Errorf("status line should show the unreachable message and 'retrying':\n%s", text)
	}
	if !strings.Contains(text, live.Run.Name) {
		t.Errorf("the last view should stay on screen")
	}

	// a stream-mode view error switches to polling
	m2, _, _ := newLiveModel(t)
	m2 = openStream(t, m2, src)
	m2, _ = step(m2, viewMsg{gen: m2.gen, err: errors.New("boom")})
	if m2.upd != updPolling {
		t.Errorf("a view error in stream mode should switch to polling, upd = %v", m2.upd)
	}
	_ = src
}

func TestWatchTooSmallAndEmpty(t *testing.T) {
	m, _, live := newLiveModel(t)
	small := sized(m, 50, 10)
	if !strings.Contains(screen(small), "terminal too small (need 60x12)") {
		t.Errorf("under 60x12 the screen should say so:\n%s", screen(small))
	}
	empty := *live
	empty.Path = nil
	src := &fakeSource{view: func(string) *inspector.View { return &empty }}
	em := sized(NewWatch(src, &empty), 100, 30)
	if !strings.Contains(screen(em), "No frames yet.") {
		t.Errorf("empty path should read 'No frames yet.':\n%s", screen(em))
	}
}
