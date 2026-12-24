// Package inspector is the client of the harness inspector server
// (`anthill-harness serve`): the JSON types of its HTTP contract, a small
// HTTP client and a server-sent-events reader. Read-only.
package inspector

import (
	"encoding/json"
	"time"
)

// RunListItem is one row of /api/list_runs.
type RunListItem struct {
	Key       string   `json:"key"`
	Name      string   `json:"name"`
	ID        string   `json:"id"`
	Path      string   `json:"path"`
	Status    string   `json:"status"`
	Live      bool     `json:"live"`
	StartedAt string   `json:"startedAt"`
	EndedAt   string   `json:"endedAt,omitempty"`
	SpentUsd  *float64 `json:"spentUsd"`
	Goal      string   `json:"goal"`
}

// Recording says which parts a run has recorded.
type Recording struct {
	ToolSummaries  bool `json:"toolSummaries"`
	AssistantTexts bool `json:"assistantTexts"`
	StateFiles     bool `json:"stateFiles"`
}

// Outcome is a finished run's result.
type Outcome struct {
	Status  string `json:"status"`
	Summary string `json:"summary"`
}

// Alert is a watchdog alert.
type Alert struct {
	Rule      string  `json:"rule"`
	Scope     string  `json:"scope"`
	Frame     string  `json:"frame,omitempty"`
	Value     float64 `json:"value"`
	Threshold float64 `json:"threshold"`
	Since     string  `json:"since"`
	Active    bool    `json:"active"`
	ClearedAt string  `json:"clearedAt,omitempty"`
}

// Run is the run header.
type Run struct {
	Key            string    `json:"key"`
	Name           string    `json:"name"`
	ID             string    `json:"id"`
	Path           string    `json:"path"`
	Status         string    `json:"status"`
	Phase          string    `json:"phase"`
	Live           bool      `json:"live"`
	Goal           string    `json:"goal"`
	GoalLine       string    `json:"goalLine"`
	StartedAt      string    `json:"startedAt"`
	EndedAt        string    `json:"endedAt,omitempty"`
	ElapsedSeconds float64   `json:"elapsedSeconds"`
	RootFrame      string    `json:"rootFrame,omitempty"`
	Stack          []string  `json:"stack"`
	Frames         int       `json:"frames"`
	Depth          int       `json:"depth"`
	MaxDepth       int       `json:"maxDepth"`
	BudgetUsd      *float64  `json:"budgetUsd"`
	SpentUsd       float64   `json:"spentUsd"`
	PriceBasis     string    `json:"priceBasis"`
	Alerts         []Alert   `json:"alerts"`
	Outcome        *Outcome  `json:"outcome,omitempty"`
	Recording      Recording `json:"recording"`
	Missing        []string  `json:"missing"`
	Note           string    `json:"note,omitempty"`
}

// Bet is one row entry of a frame's state.
type Bet struct {
	Name     string   `json:"name"`
	Why      string   `json:"why"`
	Standing string   `json:"standing"`
	Descents []string `json:"descents"`
}

// Rival is one rival of a trial.
type Rival struct {
	Index        int     `json:"index"`
	Frame        string  `json:"frame,omitempty"`
	Bet          string  `json:"bet"`
	Why          string  `json:"why"`
	Expect       string  `json:"expect"`
	Status       string  `json:"status"`
	UsdTotal     float64 `json:"usdTotal"`
	WallSeconds  float64 `json:"wallSeconds"`
	Ground       string  `json:"ground,omitempty"`
	Surprise     string  `json:"surprise,omitempty"`
	NextStanding string  `json:"nextStanding,omitempty"`
	Chosen       bool    `json:"chosen"`
}

// TrialView is a trial and its rivals.
type TrialView struct {
	ID          string  `json:"id"`
	For         string  `json:"for"`
	StartedAt   string  `json:"startedAt"`
	DeliveredAt string  `json:"deliveredAt,omitempty"`
	UsdTotal    float64 `json:"usdTotal"`
	Chosen      string  `json:"chosen,omitempty"`
	Rivals      []Rival `json:"rivals"`
}

// InFlight is the tool call in progress.
type InFlight struct {
	Name    string  `json:"name"`
	Summary string  `json:"summary,omitempty"`
	Since   string  `json:"since"`
	Seconds float64 `json:"seconds"`
}

// ToolUse is a recent tool call.
type ToolUse struct {
	At          string  `json:"at"`
	Name        string  `json:"name"`
	Builtin     string  `json:"builtin,omitempty"`
	Summary     string  `json:"summary,omitempty"`
	Path        string  `json:"path,omitempty"`
	InputChars  int     `json:"inputChars"`
	ResultChars int     `json:"resultChars,omitempty"`
	IsError     bool    `json:"isError,omitempty"`
	Seconds     float64 `json:"seconds,omitempty"`
}

// Said is the latest assistant text.
type Said struct {
	At   string `json:"at"`
	Text string `json:"text"`
}

// ContextUse is the context window use.
type ContextUse struct {
	Tokens   int     `json:"tokens"`
	Cap      int     `json:"cap"`
	Fraction float64 `json:"fraction"`
}

// Stall is a stall flag.
type Stall struct {
	Since   string  `json:"since"`
	Seconds float64 `json:"seconds"`
}

// Activity is what a frame is doing.
type Activity struct {
	Frame              string     `json:"frame"`
	Status             string     `json:"status"`
	Cycle              int        `json:"cycle"`
	LastEventAt        string     `json:"lastEventAt,omitempty"`
	IdleSeconds        float64    `json:"idleSeconds"`
	SinceReturnSeconds float64    `json:"sinceReturnSeconds"`
	InFlight           *InFlight  `json:"inFlight,omitempty"`
	RecentTools        []ToolUse  `json:"recentTools"`
	Said               *Said      `json:"said,omitempty"`
	Context            ContextUse `json:"context"`
	Stall              *Stall     `json:"stall,omitempty"`
	Throttled          bool       `json:"throttled,omitempty"`
	Missing            []string   `json:"missing"`
}

// PathLevel is one frame of the active path.
type PathLevel struct {
	ID               string     `json:"id"`
	Depth            int        `json:"depth"`
	Label            string     `json:"label"`
	Bet              string     `json:"bet,omitempty"`
	For              string     `json:"for,omitempty"`
	Want             string     `json:"want"`
	WantSource       string     `json:"wantSource"`
	Bar              string     `json:"bar,omitempty"`
	Row              []Bet      `json:"row"`
	Taking           string     `json:"taking,omitempty"`
	StateVersion     int        `json:"stateVersion,omitempty"`
	Status           string     `json:"status"`
	AtWork           bool       `json:"atWork"`
	OpenedAt         string     `json:"openedAt"`
	EndedAt          string     `json:"endedAt,omitempty"`
	OpenSeconds      float64    `json:"openSeconds"`
	UsdOwn           float64    `json:"usdOwn"`
	UsdTotal         float64    `json:"usdTotal"`
	DescentsSent     int        `json:"descentsSent"`
	DescentsAnswered int        `json:"descentsAnswered"`
	Trial            *TrialView `json:"trial,omitempty"`
	Activity         *Activity  `json:"activity,omitempty"`
}

// Bar is one frame's bar on a time-strip lane.
type Bar struct {
	Frame  string `json:"frame"`
	Label  string `json:"label"`
	Start  string `json:"start"`
	End    string `json:"end,omitempty"`
	Status string `json:"status"`
	OnPath bool   `json:"onPath"`
}

// Lane is one depth of the time strip.
type Lane struct {
	Depth int   `json:"depth"`
	Bars  []Bar `json:"bars"`
}

// Mark is a time-strip mark.
type Mark struct {
	TS    string `json:"ts"`
	Kind  string `json:"kind"`
	Frame string `json:"frame"`
	Text  string `json:"text"`
}

// CostPoint is a cumulative cost sample.
type CostPoint struct {
	TS  string  `json:"ts"`
	USD float64 `json:"usd"`
}

// TimeStrip is the time strip data.
type TimeStrip struct {
	Start string      `json:"start"`
	End   string      `json:"end"`
	Lanes []Lane      `json:"lanes"`
	Marks []Mark      `json:"marks"`
	Cost  []CostPoint `json:"cost"`
}

// TrialRef places a frame in a trial.
type TrialRef struct {
	ID    string `json:"id"`
	Index int    `json:"index"`
	Of    int    `json:"of"`
}

// Return is a frame that came back.
type Return struct {
	Frame         string    `json:"frame"`
	Parent        string    `json:"parent"`
	Bet           string    `json:"bet"`
	At            string    `json:"at"`
	UsdTotal      float64   `json:"usdTotal"`
	WallSeconds   float64   `json:"wallSeconds"`
	Ground        string    `json:"ground"`
	Early         bool      `json:"early"`
	Surprise      string    `json:"surprise,omitempty"`
	SurpriseShort string    `json:"surpriseShort,omitempty"`
	Trial         *TrialRef `json:"trial,omitempty"`
}

// NeedsPerson is an item that needs a person.
type NeedsPerson struct {
	Kind       string `json:"kind"`
	Frame      string `json:"frame"`
	Text       string `json:"text"`
	Check      string `json:"check,omitempty"`
	Guessed    bool   `json:"guessed,omitempty"`
	Escalation string `json:"escalation,omitempty"`
	Status     string `json:"status,omitempty"`
}

// View is /api/view: everything the views show.
type View struct {
	AsOf        string        `json:"asOf"`
	Live        bool          `json:"live"`
	Run         Run           `json:"run"`
	Path        []PathLevel   `json:"path"`
	PathSource  string        `json:"pathSource"`
	TimeStrip   TimeStrip     `json:"timestrip"`
	Returns     []Return      `json:"returns"`
	NeedsPerson []NeedsPerson `json:"needsPerson"`
	Alerts      []Alert       `json:"alerts"`
}

// Descent is why and for what a frame was opened.
type Descent struct {
	Bet      string `json:"bet"`
	Why      string `json:"why"`
	For      string `json:"for"`
	Expect   string `json:"expect"`
	Changes  string `json:"changes"`
	Worth    string `json:"worth"`
	Bar      string `json:"bar"`
	From     string `json:"from"`
	ReadOnly bool   `json:"readOnly"`
}

// Answer is what a frame sent back.
type Answer struct {
	Happened []string `json:"happened"`
	Surprise string   `json:"surprise,omitempty"`
	Left     string   `json:"left,omitempty"`
	Above    string   `json:"above,omitempty"`
	Pointers []string `json:"pointers,omitempty"`
	Ground   string   `json:"ground,omitempty"`
}

// Child is a frame opened by a frame.
type Child struct {
	Frame       string   `json:"frame"`
	Label       string   `json:"label"`
	Descent     *Descent `json:"descent,omitempty"`
	Answer      *Answer  `json:"answer,omitempty"`
	Status      string   `json:"status"`
	UsdTotal    float64  `json:"usdTotal"`
	WallSeconds float64  `json:"wallSeconds"`
}

// Move is a bet whose standing changed.
type Move struct {
	Name string `json:"name"`
	From string `json:"from"`
	To   string `json:"to"`
}

// Diff is the change between two state versions.
type Diff struct {
	WantChanged        bool     `json:"wantChanged"`
	BarChanged         bool     `json:"barChanged"`
	Added              []string `json:"added"`
	Dropped            []string `json:"dropped"`
	Moved              []Move   `json:"moved"`
	PictureNew         []string `json:"pictureNew"`
	AssumptionsAdded   []string `json:"assumptionsAdded"`
	AssumptionsDropped []string `json:"assumptionsDropped"`
}

// FrameState is a frame's state.
type FrameState struct {
	Want    string   `json:"want"`
	Bar     string   `json:"bar"`
	Row     []Bet    `json:"row"`
	Picture []string `json:"picture"`
}

// Version is one state version.
type Version struct {
	Version       int         `json:"version"`
	At            string      `json:"at"`
	RestatedAfter []string    `json:"restatedAfter"`
	Source        string      `json:"source"`
	Diff          *Diff       `json:"diff,omitempty"`
	State         *FrameState `json:"state,omitempty"`
}

// ScratchFile is a file in a frame's scratch directory.
type ScratchFile struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
	Dir  bool   `json:"dir"`
}

// Pointer is a file pointer from an answer.
type Pointer struct {
	Text   string `json:"text"`
	Kind   string `json:"kind"`
	Path   string `json:"path"`
	Exists *bool  `json:"exists,omitempty"`
}

// CommitRef is a commit a frame made.
type CommitRef struct {
	SHA   string   `json:"sha"`
	Files []string `json:"files"`
}

// Files are the files a frame touched.
type Files struct {
	Scratch  []ScratchFile `json:"scratch"`
	Pointers []Pointer     `json:"pointers"`
	Commit   *CommitRef    `json:"commit,omitempty"`
}

// FrameDetail is /api/frame_detail.
type FrameDetail struct {
	AsOf     string          `json:"asOf"`
	Live     bool            `json:"live"`
	Frame    json.RawMessage `json:"frame"`
	Label    string          `json:"label"`
	Descent  *Descent        `json:"descent,omitempty"`
	State    *FrameState     `json:"state,omitempty"`
	Versions []Version       `json:"versions,omitempty"`
	Children []Child         `json:"children"`
	Answer   *Answer         `json:"answer,omitempty"`
	Activity *Activity       `json:"activity,omitempty"`
	Files    Files           `json:"files"`
	Missing  []string        `json:"missing"`
}

// ParseTS parses an ISO-seconds UTC timestamp.
func ParseTS(s string) (time.Time, bool) {
	if s == "" {
		return time.Time{}, false
	}
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}, false
	}
	return t, true
}
