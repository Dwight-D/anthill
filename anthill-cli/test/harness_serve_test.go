package e2e_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func serveHarnessDir(t *testing.T) string {
	t.Helper()
	d := filepath.Join(t.TempDir(), "h")
	if err := os.MkdirAll(filepath.Join(d, "src"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, "src", "cli.ts"), []byte("//\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	return d
}

func TestHarnessServeHelp(t *testing.T) {
	r := run(t, "harness", "serve", "--help")
	wantExit(t, r, 0)
	for _, w := range []string{"--runs", "--port", "ANTHILL_HARNESS_DIR", "Node"} {
		wantContains(t, r.stdout, w, "stdout")
	}
	if !strings.Contains(r.stdout, "--harness-dir") {
		t.Errorf("help does not document --harness-dir: %q", r.stdout)
	}
}

func TestHarnessServeNoHarnessDir(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "nope")
	r := run(t, "harness", "serve", "--runs", t.TempDir(), "--harness-dir", missing)
	if r.exit == 0 {
		t.Fatalf("expected non-zero exit, got 0; stderr=%q", r.stderr)
	}
	wantContains(t, r.stderr, missing, "stderr")
}

func TestHarnessServeNoNode(t *testing.T) {
	home := t.TempDir()
	emptyPath := t.TempDir()
	r := runWithEnv(t, []string{"PATH=" + emptyPath, "HOME=" + home},
		"harness", "serve", "--runs", t.TempDir(), "--harness-dir", serveHarnessDir(t))
	if r.exit == 0 {
		t.Fatalf("expected non-zero exit, got 0; stderr=%q", r.stderr)
	}
	wantContains(t, r.stderr, filepath.Join(home, ".local", "node", "current", "bin", "node"), "stderr")
}

func TestHarnessServeAlreadyRunning(t *testing.T) {
	runs := harnessFixture(t, "runs.json")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/list_runs" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(runs))
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)
	u, _ := url.Parse(srv.URL)

	// A stand-in Node 24 so the outcome does not depend on this machine's node.
	bin := t.TempDir()
	fake := "#!/bin/sh\necho v24.0.0\n"
	if err := os.WriteFile(filepath.Join(bin, "node"), []byte(fake), 0o755); err != nil {
		t.Fatal(err)
	}
	r := runWithEnv(t, []string{"PATH=" + bin + ":/usr/bin:/bin"},
		"harness", "serve", "--runs", t.TempDir(), "--harness-dir", serveHarnessDir(t), "--port", u.Port())
	wantExit(t, r, 0)
}
