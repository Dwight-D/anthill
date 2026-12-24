package e2e_test

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// The harness commands read the inspector server over HTTP. These tests stand
// in for the server with an httptest.Server that serves recorded responses.

func harnessFixture(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "internal", "inspector", "testdata", name))
	if err != nil {
		t.Fatalf("fixture %s: %v", name, err)
	}
	return string(b)
}

type fakeInspector struct {
	mu      sync.Mutex
	queries []map[string][]string // query of each request, in order
	paths   []string
}

func (f *fakeInspector) lastQuery(t *testing.T) map[string][]string {
	t.Helper()
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.queries) == 0 {
		t.Fatalf("the server received no request")
	}
	return f.queries[len(f.queries)-1]
}

func startInspector(t *testing.T) (*fakeInspector, string) {
	t.Helper()
	f := &fakeInspector{}
	summary := harnessFixture(t, "summary-bh-solo1.txt")
	view := harnessFixture(t, "view-bh-solo1.json")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		f.queries = append(f.queries, r.URL.Query())
		f.paths = append(f.paths, r.URL.Path)
		f.mu.Unlock()
		q := r.URL.Query()
		if run := q.Get("run"); run == "nope" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(404)
			_, _ = w.Write([]byte(`{"error":{"code":"unknown_run","message":"no run named nope"}}`))
			return
		}
		switch r.URL.Path {
		case "/api/run_summary":
			if q.Get("format") == "json" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"run":"bh-solo1","frames":11}`))
				return
			}
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			_, _ = w.Write([]byte(summary))
		case "/api/view":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(view))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return f, srv.URL
}

func closedURL(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := l.Addr().String()
	l.Close()
	return "http://" + addr
}

func wantUnreachable(t *testing.T, r result) {
	t.Helper()
	wantExit(t, r, 1)
	wantContains(t, r.stderr, "not reachable", "stderr")
	wantContains(t, r.stderr, "npm run harness -- serve --runs", "stderr")
	if n := len(strings.Split(strings.TrimSpace(r.stderr), "\n")); n != 1 {
		t.Errorf("stderr should be one line, got %d: %q", n, r.stderr)
	}
	if strings.TrimSpace(r.stdout) != "" {
		t.Errorf("stdout should be empty, got %q", r.stdout)
	}
}

func TestHarnessSummaryDefaultAndNamed(t *testing.T) {
	f, url := startInspector(t)
	want := harnessFixture(t, "summary-bh-solo1.txt")
	if !strings.HasSuffix(want, "\n") {
		want += "\n"
	}

	r := run(t, "harness", "summary", "--url", url)
	wantExit(t, r, 0)
	if r.stdout != want {
		t.Errorf("default summary stdout differs from the server's text\n got %q\nwant %q", r.stdout, want)
	}
	q := f.lastQuery(t)
	if _, has := q["run"]; has {
		t.Errorf("no run argument must send no run parameter, got %v", q)
	}
	if q["format"] == nil || q["format"][0] != "text" {
		t.Errorf("summary should ask for format=text, got %v", q)
	}

	r = run(t, "harness", "summary", "bh-solo1", "--url", url)
	wantExit(t, r, 0)
	if r.stdout != want {
		t.Errorf("named summary stdout differs")
	}
	if q := f.lastQuery(t); len(q["run"]) != 1 || q["run"][0] != "bh-solo1" {
		t.Errorf("named summary should send run=bh-solo1, got %v", q)
	}
}

func TestHarnessSummaryJSON(t *testing.T) {
	_, url := startInspector(t)
	r := run(t, "harness", "summary", "bh-solo1", "--url", url, "--json")
	wantExit(t, r, 0)
	if strings.TrimSpace(r.stdout) != `{"run":"bh-solo1","frames":11}` {
		t.Errorf("--json should write the server's JSON unchanged, got %q", r.stdout)
	}
}

func TestHarnessSummaryUnreachable(t *testing.T) {
	r := run(t, "harness", "summary", "--url", closedURL(t))
	wantUnreachable(t, r)
}

func TestHarnessSummaryUnknownRun(t *testing.T) {
	_, url := startInspector(t)
	r := run(t, "harness", "summary", "nope", "--url", url)
	wantExit(t, r, 4)
	wantContains(t, r.stderr, "no run named nope", "stderr")
}

func TestHarnessBadURL(t *testing.T) {
	for _, bad := range []string{"ftp://example.com", "nohost"} {
		r := run(t, "harness", "summary", "--url", bad)
		wantExit(t, r, 2)
	}
}

func TestHarnessWatchUnreachable(t *testing.T) {
	r := run(t, "harness", "watch", "--url", closedURL(t))
	wantUnreachable(t, r)
}

func TestHarnessWatchUnknownRun(t *testing.T) {
	_, url := startInspector(t)
	r := run(t, "harness", "watch", "nope", "--url", url)
	wantExit(t, r, 4)
}

func TestHarnessWatchNeedsTerminal(t *testing.T) {
	_, url := startInspector(t)
	r := run(t, "harness", "watch", "--url", url)
	wantExit(t, r, 2)
	wantContains(t, r.stderr, "interactive terminal", "stderr")
	wantContains(t, r.stderr, "summary", "stderr")

	r = run(t, "harness", "watch", "--url", url, "--json")
	wantExit(t, r, 2)
}
