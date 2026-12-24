package inspector_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

func fixture(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatalf("fixture %s: %v", name, err)
	}
	return b
}

// recorder serves a fixed body per path and remembers every request.
type recorder struct {
	mu   sync.Mutex
	reqs []*http.Request
	body map[string][]byte
	ctyp map[string]string
}

func (r *recorder) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	r.mu.Lock()
	r.reqs = append(r.reqs, req.Clone(context.Background()))
	b, ok := r.body[req.URL.Path]
	ct := r.ctyp[req.URL.Path]
	r.mu.Unlock()
	if !ok {
		http.NotFound(w, req)
		return
	}
	if ct == "" {
		ct = "application/json"
	}
	w.Header().Set("Content-Type", ct)
	_, _ = w.Write(b)
}

func (r *recorder) last() *http.Request {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.reqs) == 0 {
		return nil
	}
	return r.reqs[len(r.reqs)-1]
}

func newClient(t *testing.T, h http.Handler) *inspector.Client {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	c, err := inspector.New(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestViewDecodes(t *testing.T) {
	rec := &recorder{body: map[string][]byte{"/api/view": fixture(t, "view-bh-solo1-at.json")}}
	c := newClient(t, rec)
	v, err := c.View(context.Background(), "bh-solo1")
	if err != nil {
		t.Fatal(err)
	}
	if len(v.Path) != 3 {
		t.Fatalf("path levels = %d, want 3", len(v.Path))
	}
	for i, id := range []string{"F-0001", "F-0005", "F-0006"} {
		if v.Path[i].ID != id {
			t.Errorf("path[%d].ID = %q, want %q", i, v.Path[i].ID, id)
		}
	}
	if v.Path[0].Trial == nil || len(v.Path[0].Trial.Rivals) != 3 {
		t.Fatalf("root level trial rivals != 3: %+v", v.Path[0].Trial)
	}
	if len(v.TimeStrip.Lanes) == 0 || len(v.TimeStrip.Marks) == 0 || len(v.TimeStrip.Cost) == 0 {
		t.Errorf("timestrip not decoded: %d lanes, %d marks, %d cost", len(v.TimeStrip.Lanes), len(v.TimeStrip.Marks), len(v.TimeStrip.Cost))
	}
	if len(v.Returns) != 10 {
		t.Errorf("returns = %d, want 10", len(v.Returns))
	}
	if len(v.NeedsPerson) != 3 || len(v.Alerts) != 3 {
		t.Errorf("needsPerson=%d alerts=%d, want 3 and 3", len(v.NeedsPerson), len(v.Alerts))
	}
	if v.Run.Name != "bh-solo1" || v.Run.BudgetUsd == nil || *v.Run.BudgetUsd != 50 {
		t.Errorf("run header not decoded: %+v", v.Run.Name)
	}
	if v.Live {
		t.Errorf("finished run decoded as live")
	}
}

func TestRunParamOmittedAndNamed(t *testing.T) {
	rec := &recorder{body: map[string][]byte{"/api/view": fixture(t, "view-bh-solo1.json")}}
	c := newClient(t, rec)
	if _, err := c.View(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	q := rec.last().URL.Query()
	if _, has := q["run"]; has {
		t.Errorf("empty run must omit the run parameter, got query %q", rec.last().URL.RawQuery)
	}
	if _, err := c.View(context.Background(), "bh-solo1"); err != nil {
		t.Fatal(err)
	}
	if got := rec.last().URL.Query().Get("run"); got != "bh-solo1" {
		t.Errorf("run = %q, want bh-solo1", got)
	}
}

func TestFrameDetailAndListRuns(t *testing.T) {
	rec := &recorder{body: map[string][]byte{
		"/api/frame_detail": fixture(t, "frame-F-0001.json"),
		"/api/list_runs":    fixture(t, "runs.json"),
	}}
	c := newClient(t, rec)
	d, err := c.FrameDetail(context.Background(), "bh-solo1", "F-0001")
	if err != nil {
		t.Fatal(err)
	}
	q := rec.last().URL.Query()
	if q.Get("frame") != "F-0001" || q.Get("run") != "bh-solo1" || q.Get("history") != "true" {
		t.Errorf("frame_detail query = %q, want frame, run and history=true", rec.last().URL.RawQuery)
	}
	if len(d.Versions) != 3 || len(d.Children) == 0 {
		t.Errorf("detail decoded %d versions, %d children", len(d.Versions), len(d.Children))
	}
	runs, err := c.ListRuns(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(runs) == 0 || runs[0].Key == "" {
		t.Errorf("list_runs decoded %d runs", len(runs))
	}
}

func TestAPIErrorEnvelope(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(404)
		_, _ = w.Write([]byte(`{"error":{"code":"unknown_run","message":"no run named nope"}}`))
	})
	c := newClient(t, h)
	_, err := c.View(context.Background(), "nope")
	var ae *inspector.APIError
	if !errors.As(err, &ae) {
		t.Fatalf("err = %v (%T), want *APIError", err, err)
	}
	if ae.Status != 404 || ae.Code != "unknown_run" || ae.Message != "no run named nope" {
		t.Errorf("APIError = %+v", ae)
	}
	if !strings.Contains(ae.Error(), "no run named nope") {
		t.Errorf("Error() = %q, want the message", ae.Error())
	}
}

func TestAPIErrorNonJSON(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(502)
		_, _ = w.Write([]byte("bad gateway"))
	})
	c := newClient(t, h)
	_, err := c.View(context.Background(), "")
	var ae *inspector.APIError
	if !errors.As(err, &ae) {
		t.Fatalf("err = %v (%T), want *APIError", err, err)
	}
	if ae.Status != 502 || ae.Code != "http" || !strings.Contains(ae.Message, "HTTP 502") {
		t.Errorf("APIError = %+v, want code http and message HTTP 502 from <url>", ae)
	}
}

func TestBadResponseBody(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("<html>not json</html>"))
	})
	c := newClient(t, h)
	_, err := c.View(context.Background(), "")
	var ae *inspector.APIError
	if !errors.As(err, &ae) || ae.Code != "bad_response" {
		t.Fatalf("err = %v, want APIError code bad_response", err)
	}
}

func TestUnreachable(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	base := srv.URL
	srv.Close() // the port is now closed
	c, err := inspector.New(base)
	if err != nil {
		t.Fatal(err)
	}
	_, err = c.View(context.Background(), "")
	var ue *inspector.UnreachableError
	if !errors.As(err, &ue) {
		t.Fatalf("err = %v (%T), want *UnreachableError", err, err)
	}
	msg := ue.Error()
	for _, want := range []string{base, inspector.StartHint(), "not reachable"} {
		if !strings.Contains(msg, want) {
			t.Errorf("message %q lacks %q", msg, want)
		}
	}
	if strings.Contains(msg, "\n") {
		t.Errorf("message must be one line: %q", msg)
	}
	if !strings.Contains(inspector.StartHint(), "npm run harness -- serve --runs") {
		t.Errorf("StartHint() = %q", inspector.StartHint())
	}
	if ue.Unwrap() == nil {
		t.Errorf("Unwrap() is nil")
	}
}

func TestNewValidatesURL(t *testing.T) {
	for _, bad := range []string{"", "ftp://host", "localhost:4711", "http://", "not a url"} {
		if _, err := inspector.New(bad); err == nil {
			t.Errorf("New(%q) accepted", bad)
		}
	}
	c, err := inspector.New("http://127.0.0.1:4711/")
	if err != nil {
		t.Fatal(err)
	}
	if c.Base != "http://127.0.0.1:4711" {
		t.Errorf("Base = %q, want trailing slash trimmed", c.Base)
	}
	if _, err := url.Parse(c.Base); err != nil {
		t.Error(err)
	}
}

func TestSummaryTextAndJSON(t *testing.T) {
	text := fixture(t, "summary-bh-solo1.txt")
	js := []byte(`{"run":"bh-solo1","frames":11}`)
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/run_summary" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("format") == "text" {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			_, _ = w.Write(text)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(js)
	})
	c := newClient(t, h)
	got, err := c.SummaryText(context.Background(), "bh-solo1")
	if err != nil {
		t.Fatal(err)
	}
	if got != string(text) {
		t.Errorf("SummaryText not verbatim:\n got %q\nwant %q", got, string(text))
	}
	raw, err := c.SummaryJSON(context.Background(), "bh-solo1")
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(string(raw)) != string(js) {
		t.Errorf("SummaryJSON = %q, want %q", raw, js)
	}
}
