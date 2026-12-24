package tui

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	tea "github.com/charmbracelet/bubbletea"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

// WatchSource is what the watch view reads from; *inspector.Client satisfies it.
type WatchSource interface {
	View(ctx context.Context, run string) (*inspector.View, error)
	FrameDetail(ctx context.Context, run, frame string) (*inspector.FrameDetail, error)
	ListRuns(ctx context.Context) ([]inspector.RunListItem, error)
	Stream(ctx context.Context, run string) (<-chan inspector.StreamMsg, error)
}

type updateMode int

const (
	updNone    updateMode = iota // finished run: no stream, no polling
	updStream                    // live via /api/stream
	updPolling                   // live via polling the view
)

const (
	watchMinWidth  = 60
	watchMinHeight = 12
)

// Messages of the watch model. Each carries the gen of the run it belongs to;
// a message of an earlier gen is dropped.
type (
	viewMsg struct {
		gen  int
		view *inspector.View
		err  error
	}
	detailMsg struct {
		gen    int
		frame  string
		detail *inspector.FrameDetail
		err    error
	}
	runsMsg struct {
		gen  int
		runs []inspector.RunListItem
		err  error
	}
	streamOpenMsg struct {
		gen    int
		ch     <-chan inspector.StreamMsg
		cancel context.CancelFunc
		err    error
	}
	streamEventMsg  struct{ gen int }
	streamEndMsg    struct{ gen int }
	streamClosedMsg struct{ gen int }
	streamErrMsg    struct {
		gen int
		err error
	}
	refreshMsg struct{ gen int }
	pollMsg    struct{ gen int }
)

type watchPicker struct {
	runs []inspector.RunListItem
	idx  int
}

// WatchModel is the full-screen live view of one harness run.
type WatchModel struct {
	src  WatchSource
	run  string
	view *inspector.View

	width, height int
	selIdx        int
	offset        int

	detail       *inspector.FrameDetail
	detailFrame  string
	detailOpen   bool
	detailOffset int

	picker *watchPicker
	help   bool

	status    string
	statusErr string

	upd            updateMode
	gen            int
	refreshPending bool
	stopped        bool // the stream said end: do not reopen
	ch             <-chan inspector.StreamMsg
	cancel         context.CancelFunc

	debounce  time.Duration
	pollEvery time.Duration
}

// NewWatch builds the model over the first fetched view.
func NewWatch(src WatchSource, first *inspector.View) WatchModel {
	return WatchModel{
		src: src, run: first.Run.Key, view: first,
		width: 80, height: 24,
		debounce: time.Second, pollEvery: 2 * time.Second,
	}
}

// Init opens the stream when the run is live.
func (m WatchModel) Init() tea.Cmd {
	if m.view.Live {
		return m.openStream()
	}
	return nil
}

// ---- commands ----

func (m WatchModel) openStream() tea.Cmd {
	src, run, gen := m.src, m.run, m.gen
	return func() tea.Msg {
		ctx, cancel := context.WithCancel(context.Background())
		ch, err := src.Stream(ctx, run)
		if err != nil {
			cancel()
			return streamOpenMsg{gen: gen, err: err}
		}
		return streamOpenMsg{gen: gen, ch: ch, cancel: cancel}
	}
}

func waitStream(ch <-chan inspector.StreamMsg, gen int) tea.Cmd {
	return func() tea.Msg {
		msg, ok := <-ch
		switch {
		case !ok:
			return streamClosedMsg{gen}
		case msg.Err != nil:
			return streamErrMsg{gen, msg.Err}
		case msg.Event == "end":
			return streamEndMsg{gen}
		}
		return streamEventMsg{gen}
	}
}

func (m WatchModel) fetchView(run string) tea.Cmd {
	src, gen := m.src, m.gen
	return func() tea.Msg {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		v, err := src.View(ctx, run)
		return viewMsg{gen: gen, view: v, err: err}
	}
}

func (m WatchModel) fetchDetail() tea.Cmd {
	src, gen, run, frame := m.src, m.gen, m.run, m.detailFrame
	return func() tea.Msg {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		d, err := src.FrameDetail(ctx, run, frame)
		return detailMsg{gen: gen, frame: frame, detail: d, err: err}
	}
}

func (m WatchModel) fetchRuns() tea.Cmd {
	src, gen := m.src, m.gen
	return func() tea.Msg {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		r, err := src.ListRuns(ctx)
		return runsMsg{gen: gen, runs: r, err: err}
	}
}

// refetch fetches the view, and the detail when it is open.
func (m WatchModel) refetch() tea.Cmd {
	cmds := []tea.Cmd{m.fetchView(m.run)}
	if m.detailOpen {
		cmds = append(cmds, m.fetchDetail())
	}
	return tea.Batch(cmds...)
}

func (m WatchModel) schedulePoll() tea.Cmd {
	gen := m.gen
	return tea.Tick(m.pollEvery, func(time.Time) tea.Msg { return pollMsg{gen} })
}

func (m *WatchModel) stopStream() {
	if m.cancel != nil {
		m.cancel()
		m.cancel = nil
	}
	m.ch = nil
}

func (m *WatchModel) startPolling(why string) tea.Cmd {
	m.stopStream()
	m.upd = updPolling
	if why != "" {
		m.status = why
	}
	return m.schedulePoll()
}

// ---- selection ----

func (m WatchModel) selectables() []string { return watchSelectables(m.view) }

func (m WatchModel) sel() string {
	s := m.selectables()
	if len(s) == 0 {
		return ""
	}
	if m.selIdx < 0 || m.selIdx >= len(s) {
		return s[0]
	}
	return s[m.selIdx]
}

func (m WatchModel) layoutHeights() (strip, body int) {
	strip = len(renderRunStrip(m.view, m.width))
	body = m.height - strip - 1
	if body < 1 {
		body = 1
	}
	return
}

// ensureVisible scrolls the body so the selected block starts in view.
func (m *WatchModel) ensureVisible() {
	_, bh := m.layoutHeights()
	_, anchors := renderWatchBody(m.view, m.sel(), m.width)
	if a, ok := anchors[m.sel()]; ok && (a < m.offset || a >= m.offset+bh) {
		m.offset = a
	}
}

func (m *WatchModel) clampOffsets() {
	_, bh := m.layoutHeights()
	lines, _ := renderWatchBody(m.view, m.sel(), m.width)
	m.offset = clampInt(m.offset, 0, maxInt(0, len(lines)-bh))
	if m.detail != nil {
		dl := renderDetail(m.detail, m.detailFrame, m.width)
		m.detailOffset = clampInt(m.detailOffset, 0, maxInt(0, len(dl)-bh))
	}
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

// ---- update ----

func unreachableMsg(err error) string {
	var ue *inspector.UnreachableError
	if errors.As(err, &ue) {
		return fmt.Sprintf("harness server not reachable at %s · retrying · %s", ue.URL, inspector.StartHint())
	}
	return err.Error()
}

// Update implements tea.Model.
func (m WatchModel) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width, m.height = msg.Width, msg.Height
		m.clampOffsets()
		return m, nil

	case tea.KeyMsg:
		return m.updateKey(msg)

	case viewMsg:
		if msg.gen != m.gen {
			return m, nil
		}
		return m.onView(msg)

	case detailMsg:
		if msg.gen != m.gen || !m.detailOpen || msg.frame != m.detailFrame {
			return m, nil
		}
		if msg.err != nil {
			m.statusErr = unreachableMsg(msg.err)
			return m, nil
		}
		m.detail = msg.detail
		m.clampOffsets()
		return m, nil

	case runsMsg:
		if msg.gen != m.gen {
			return m, nil
		}
		if msg.err != nil {
			m.statusErr = unreachableMsg(msg.err)
			return m, nil
		}
		idx := 0
		for i, r := range msg.runs {
			if r.Key == m.run {
				idx = i
			}
		}
		m.picker = &watchPicker{runs: msg.runs, idx: idx}
		return m, nil

	case streamOpenMsg:
		if msg.gen != m.gen {
			if msg.cancel != nil {
				msg.cancel()
			}
			return m, nil
		}
		if msg.err != nil {
			return m, m.startPolling("stream failed; polling every 2s")
		}
		m.cancel, m.ch = msg.cancel, msg.ch
		m.upd = updStream
		return m, waitStream(m.ch, m.gen)

	case streamEventMsg:
		if msg.gen != m.gen || m.upd != updStream {
			return m, nil
		}
		cmds := []tea.Cmd{waitStream(m.ch, m.gen)}
		if !m.refreshPending {
			m.refreshPending = true
			gen := m.gen
			cmds = append(cmds, tea.Tick(m.debounce, func(time.Time) tea.Msg { return refreshMsg{gen} }))
		}
		return m, tea.Batch(cmds...)

	case refreshMsg:
		if msg.gen != m.gen {
			return m, nil
		}
		return m, m.refetch()

	case pollMsg:
		if msg.gen != m.gen || m.upd != updPolling {
			return m, nil
		}
		return m, m.refetch()

	case streamEndMsg:
		if msg.gen != m.gen {
			return m, nil
		}
		m.stopStream()
		m.upd = updNone
		m.stopped = true
		return m, m.refetch()

	case streamClosedMsg:
		if msg.gen != m.gen || m.upd != updStream {
			return m, nil
		}
		if m.view.Live {
			return m, m.startPolling("stream failed; polling every 2s")
		}
		return m, nil

	case streamErrMsg:
		if msg.gen != m.gen || m.upd != updStream {
			return m, nil
		}
		return m, m.startPolling("stream failed; polling every 2s")
	}
	return m, nil
}

func (m WatchModel) onView(msg viewMsg) (tea.Model, tea.Cmd) {
	if msg.err != nil {
		m.statusErr = unreachableMsg(msg.err)
		m.refreshPending = false
		switch m.upd {
		case updPolling:
			return m, m.schedulePoll()
		case updStream:
			return m, m.startPolling("")
		}
		return m, nil
	}
	prev := m.sel()
	m.view = msg.view
	m.run = msg.view.Run.Key
	m.statusErr = ""
	m.refreshPending = false
	m.selIdx = 0
	for i, s := range m.selectables() {
		if s == prev {
			m.selIdx = i
		}
	}
	m.clampOffsets()
	switch m.upd {
	case updPolling:
		if !m.view.Live {
			m.upd = updNone
			m.status = ""
			return m, nil
		}
		return m, m.schedulePoll()
	case updNone:
		if m.view.Live && !m.stopped && m.cancel == nil {
			return m, m.openStream()
		}
	}
	return m, nil
}

func (m WatchModel) switchRun(key string) (tea.Model, tea.Cmd) {
	m.stopStream()
	m.gen++
	m.run = key
	m.upd = updNone
	m.stopped = false
	m.refreshPending = false
	m.detail, m.detailOpen, m.detailFrame = nil, false, ""
	m.selIdx, m.offset, m.detailOffset = 0, 0, 0
	m.picker = nil
	m.statusErr = ""
	m.status = ""
	return m, m.fetchView(key)
}

func (m WatchModel) updateKey(k tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch k.String() {
	case "q", "ctrl+c":
		m.stopStream()
		return m, tea.Quit
	}
	if m.picker != nil {
		switch k.String() {
		case "esc":
			m.picker = nil
		case "up", "k":
			m.picker.idx = maxInt(0, m.picker.idx-1)
		case "down", "j":
			m.picker.idx = clampInt(m.picker.idx+1, 0, maxInt(0, len(m.picker.runs)-1))
		case "enter":
			if len(m.picker.runs) > 0 {
				return m.switchRun(m.picker.runs[m.picker.idx].Key)
			}
		}
		return m, nil
	}
	if m.help {
		if k.String() == "esc" || k.String() == "?" {
			m.help = false
		}
		return m, nil
	}
	_, bh := m.layoutHeights()
	if m.detailOpen {
		switch k.String() {
		case "esc":
			m.detailOpen, m.detail, m.detailOffset = false, nil, 0
		case "up", "k":
			m.detailOffset--
		case "down", "j":
			m.detailOffset++
		case "pgup":
			m.detailOffset -= bh
		case "pgdown":
			m.detailOffset += bh
		case "?":
			m.help = true
		}
		m.clampOffsets()
		return m, nil
	}
	switch k.String() {
	case "?":
		m.help = true
	case "up", "k":
		if m.selIdx > 0 {
			m.selIdx--
		}
		m.ensureVisible()
	case "down", "j":
		if m.selIdx < len(m.selectables())-1 {
			m.selIdx++
		}
		m.ensureVisible()
	case "pgup":
		m.offset -= bh
		m.clampOffsets()
	case "pgdown":
		m.offset += bh
		m.clampOffsets()
	case "enter":
		if s := m.sel(); s != "" {
			m.detailOpen, m.detailFrame, m.detail, m.detailOffset = true, selFrame(s), nil, 0
			return m, m.fetchDetail()
		}
	case "r":
		return m, m.fetchRuns()
	}
	return m, nil
}

// ---- view ----

func (m WatchModel) statusLine() string {
	var mode string
	switch {
	case m.upd == updStream:
		mode = "live · stream"
	case m.upd == updPolling:
		mode = fmt.Sprintf("live · polling %ds", int(m.pollEvery/time.Second))
	default:
		mode = "finished"
	}
	parts := []string{mode}
	if m.statusErr != "" {
		parts = append(parts, wRed.Render(m.statusErr))
	} else if m.status != "" {
		parts = append(parts, m.status)
	}
	parts = append(parts, wDim.Render("? keys"))
	return fit(strings.Join(parts, " · "), m.width)
}

const watchHelp = `Keys
  up/k, down/j   move the selection (scroll the detail)
  pgup, pgdown   scroll
  enter          open the selected frame's detail
  esc            close the detail, picker or help
  r              pick another run
  ?              toggle this help
  q, ctrl+c      quit`

// View implements tea.Model.
func (m WatchModel) View() string {
	if m.width < watchMinWidth || m.height < watchMinHeight {
		return fmt.Sprintf("terminal too small (need %dx%d)", watchMinWidth, watchMinHeight)
	}
	strip := renderRunStrip(m.view, m.width)
	bh := maxInt(1, m.height-len(strip)-1)
	var body []string
	switch {
	case m.picker != nil:
		body = append(body, wBold.Render("Runs (newest first)"))
		for i, r := range m.picker.runs {
			g := "  "
			if i == m.picker.idx {
				g = selectionMarker
			}
			live := ""
			if r.Live {
				live = " ● live"
			}
			body = append(body, fit(fmt.Sprintf("%s%s  %s%s", g, r.Key, r.Status, live), m.width))
		}
		if len(m.picker.runs) == 0 {
			body = append(body, "  no runs")
		}
	case m.help:
		body = strings.Split(watchHelp, "\n")
	case m.detailOpen:
		if m.detail == nil {
			body = []string{wDim.Render("loading " + m.detailFrame + "…")}
		} else {
			body = renderDetail(m.detail, m.detailFrame, m.width)
			body = body[clampInt(m.detailOffset, 0, maxInt(0, len(body)-bh)):]
		}
	default:
		lines, _ := renderWatchBody(m.view, m.sel(), m.width)
		body = lines[clampInt(m.offset, 0, maxInt(0, len(lines)-bh)):]
	}
	if len(body) > bh {
		body = body[:bh]
	}
	for len(body) < bh {
		body = append(body, "")
	}
	out := append(strip, body...)
	out = append(out, m.statusLine())
	return strings.Join(out, "\n")
}
