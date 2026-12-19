package e2e_test

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Tests for `anthill lock claim|release|list` and `anthill supervise`
// (spec docs/specs/monorepo-plugin-install.md A6.7, A6.8, Wave 5).

func lkDir(root, key string) string { return filepath.Join(root, ".anthill", "locks", key) }

func lkAge(t *testing.T, root, key string, d time.Duration) {
	t.Helper()
	ts := time.Now().Add(-d)
	if err := os.Chtimes(lkDir(root, key), ts, ts); err != nil {
		t.Fatalf("chtimes: %v", err)
	}
}

// ---- lock: key encoding ------------------------------------------------------

func TestLockKeyEncodingRelative(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "src/pkg/a.go", "w1"), 0)
	h := readAll(t, filepath.Join(lkDir(root, "src__pkg__a.go"), "holder"))
	wantContains(t, h, "w1", "holder file")
}

func TestLockKeyEncodingAbsoluteInsideRoot(t *testing.T) {
	root := mkTree(t)
	abs := filepath.Join(root, "src", "a.go")
	wantExit(t, runIn(t, root, "lock", "claim", abs, "w1"), 0)
	wantFilePresent(t, filepath.Join(lkDir(root, "src__a.go"), "holder"))
}

func TestLockKeyEncodingBackslashes(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", `src\pkg\b.go`, "w1"), 0)
	wantFilePresent(t, filepath.Join(lkDir(root, "src__pkg__b.go"), "holder"))
}

// ---- lock: claim / release ---------------------------------------------------

func TestLockClaimGitignoreWritten(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	gi := readAll(t, filepath.Join(root, ".anthill", "locks", ".gitignore"))
	wantContains(t, gi, "*", ".gitignore")
	wantContains(t, gi, "!.gitignore", ".gitignore")
}

func TestLockClaimByHolderIsIdempotentAndRefreshes(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	lkAge(t, root, "f.txt", 20*time.Minute)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	st, err := os.Stat(lkDir(root, "f.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if time.Since(st.ModTime()) > 5*time.Minute {
		t.Fatalf("repeat claim by holder did not refresh mtime: age %v", time.Since(st.ModTime()))
	}
}

func TestLockClaimByOtherExit5(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	r := runIn(t, root, "lock", "claim", "f.txt", "w2")
	wantExit(t, r, 5)
	wantContains(t, r.stdout+r.stderr, "w1", "held-by-other output")
	wantContains(t, readAll(t, filepath.Join(lkDir(root, "f.txt"), "holder")), "w1", "holder file")
}

func TestLockClaimStaleTakeover(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	r := runEnv(t, root, []string{"ANTHILL_LOCK_STALE_MIN=0"}, "lock", "claim", "f.txt", "w2")
	wantExit(t, r, 0)
	wantContains(t, readAll(t, filepath.Join(lkDir(root, "f.txt"), "holder")), "w2", "holder after takeover")
}

func TestLockClaimStaleByAge(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	lkAge(t, root, "f.txt", 45*time.Minute)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w2"), 0)
	wantContains(t, readAll(t, filepath.Join(lkDir(root, "f.txt"), "holder")), "w2", "holder after takeover")
}

func TestLockReleaseByHolder(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	wantExit(t, runIn(t, root, "lock", "release", "f.txt", "w1"), 0)
	wantFileGone(t, lkDir(root, "f.txt"))
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w2"), 0)
}

func TestLockReleaseByOtherExit5(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1"), 0)
	wantExit(t, runIn(t, root, "lock", "release", "f.txt", "w2"), 5)
	wantFilePresent(t, filepath.Join(lkDir(root, "f.txt"), "holder"))
}

func TestLockReleaseAbsentExit0(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "release", "nothing.txt", "w1"), 0)
}

func TestLockWrongArgCountExit2(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt"), 2)
	wantExit(t, runIn(t, root, "lock", "claim", "f.txt", "w1", "extra"), 2)
	wantExit(t, runIn(t, root, "lock", "release", "f.txt"), 2)
	wantExit(t, runIn(t, root, "lock", "release"), 2)
	wantExit(t, runIn(t, root, "lock", "list", "extra"), 2)
}

// ---- lock: bash-script layout ------------------------------------------------

func TestLockReadsBashScriptLayout(t *testing.T) {
	root := mkTree(t)
	d := lkDir(root, "docs__x.md")
	if err := os.MkdirAll(d, 0o755); err != nil {
		t.Fatal(err)
	}
	writeRaw(t, filepath.Join(d, "holder"), "bash-worker\n")

	r := runIn(t, root, "lock", "claim", "docs/x.md", "other")
	wantExit(t, r, 5)
	wantContains(t, r.stdout+r.stderr, "bash-worker", "holder from script layout")

	wantExit(t, runIn(t, root, "lock", "claim", "docs/x.md", "bash-worker"), 0)
	wantExit(t, runIn(t, root, "lock", "release", "docs/x.md", "bash-worker"), 0)
	wantFileGone(t, d)
}

// ---- lock: list / --json -----------------------------------------------------

func TestLockListEmpty(t *testing.T) {
	root := mkTree(t)
	r := runIn(t, root, "lock", "list")
	wantExit(t, r, 0)
	if strings.TrimSpace(r.stdout) != "" {
		t.Fatalf("expected empty list output, got %q", r.stdout)
	}
	rj := runIn(t, root, "lock", "list", "--json")
	wantExit(t, rj, 0)
	o := jsonObj(t, rj.stdout)
	locks, ok := o["locks"].([]any)
	if !ok || len(locks) != 0 {
		t.Fatalf("locks = %v, want empty array", o["locks"])
	}
}

func TestLockListText(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "a/b.go", "w1"), 0)
	wantExit(t, runIn(t, root, "lock", "claim", "c.go", "w2"), 0)
	r := runIn(t, root, "lock", "list")
	wantExit(t, r, 0)
	lines := strings.Split(strings.TrimSpace(r.stdout), "\n")
	if len(lines) != 2 {
		t.Fatalf("want 2 lines, got %q", r.stdout)
	}
	wantContains(t, r.stdout, "w1", "list")
	wantContains(t, r.stdout, "w2", "list")
	wantContains(t, r.stdout, "min", "list")
}

func TestLockListJSON(t *testing.T) {
	root := mkTree(t)
	wantExit(t, runIn(t, root, "lock", "claim", "a/b.go", "w1"), 0)
	lkAge(t, root, "a__b.go", 10*time.Minute)
	r := runIn(t, root, "lock", "list", "--json")
	wantExit(t, r, 0)
	o := jsonObj(t, r.stdout)
	locks, _ := o["locks"].([]any)
	if len(locks) != 1 {
		t.Fatalf("locks = %v", o["locks"])
	}
	e := locks[0].(map[string]any)
	if e["holder"] != "w1" {
		t.Fatalf("holder = %v", e["holder"])
	}
	if f, _ := e["file"].(string); f != "a/b.go" && f != "a__b.go" {
		t.Fatalf("file = %v", e["file"])
	}
	age, ok := e["age_min"].(float64)
	if !ok || age < 9 || age > 12 {
		t.Fatalf("age_min = %v, want ~10", e["age_min"])
	}
}

func TestLockClaimJSON(t *testing.T) {
	root := mkTree(t)
	r := runIn(t, root, "lock", "claim", "f.txt", "w1", "--json")
	wantExit(t, r, 0)
	o := jsonObj(t, r.stdout)
	if o["worker"] != "w1" {
		t.Fatalf("worker = %v", o["worker"])
	}
	if s, _ := o["outcome"].(string); s == "" {
		t.Fatalf("outcome missing: %v", o)
	}
	if _, ok := o["file"]; !ok {
		t.Fatalf("file missing: %v", o)
	}

	r2 := runIn(t, root, "lock", "claim", "f.txt", "w2", "--json")
	wantExit(t, r2, 5)
	o2 := jsonObj(t, r2.stdout)
	if o2["holder"] != "w1" {
		t.Fatalf("holder = %v, want w1", o2["holder"])
	}
	if _, ok := o2["age_min"]; !ok {
		t.Fatalf("age_min missing: %v", o2)
	}
}

func TestLockRootFromEnv(t *testing.T) {
	root := mkTree(t)
	r := runWithEnv(t, []string{"ANTHILL_ROOT=" + root}, "lock", "claim", "f.txt", "w1")
	wantExit(t, r, 0)
	wantFilePresent(t, filepath.Join(lkDir(root, "f.txt"), "holder"))
}

// ---- supervise ---------------------------------------------------------------

// fakeClaudeDir returns a directory holding a stub `claude` executable name
// resolvable by PATH lookup (never executed by --dry-run).
func fakeClaudeDir(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	if runtime.GOOS == "windows" {
		writeRaw(t, filepath.Join(d, "claude.cmd"), "@echo off\r\nexit /b 0\r\n")
	} else {
		if err := os.WriteFile(filepath.Join(d, "claude"), []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	return d
}

type superviseDry struct {
	Argv []string        `json:"argv"`
	Cwd  string          `json:"cwd"`
	Env  json.RawMessage `json:"env"`
}

func superviseDryRun(t *testing.T, root string, args ...string) (superviseDry, string) {
	t.Helper()
	pathDir := fakeClaudeDir(t)
	env := []string{"PATH=" + pathDir}
	full := append([]string{"supervise", "--dry-run", "--json"}, args...)
	r := runEnv(t, root, env, full...)
	wantExit(t, r, 0)
	var d superviseDry
	if err := json.Unmarshal([]byte(strings.TrimSpace(r.stdout)), &d); err != nil {
		t.Fatalf("decode: %v\n%q", err, r.stdout)
	}
	return d, r.stdout
}

// argvTail returns argv from the first "--permission-mode" onward, so a
// leading program name is tolerated.
func argvTail(t *testing.T, argv []string) []string {
	t.Helper()
	for i, a := range argv {
		if a == "--permission-mode" {
			return argv[i:]
		}
	}
	t.Fatalf("argv has no --permission-mode: %v", argv)
	return nil
}

func wantSuperviseArgv(t *testing.T, argv []string, autocompact, prompt string) {
	t.Helper()
	tail := argvTail(t, argv)
	want := []string{"--permission-mode", "bypassPermissions", "--autocompact", autocompact, "--remote-control", prompt}
	if len(tail) != len(want) {
		t.Fatalf("argv tail = %q, want %q", tail, want)
	}
	for i := range want {
		if tail[i] != want[i] {
			t.Fatalf("argv tail = %q, want %q", tail, want)
		}
	}
}

func TestSuperviseDryRunWithoutProjectSkill(t *testing.T) {
	root := mkTree(t)
	d, raw := superviseDryRun(t, root, "fix", "the", "bug")
	wantSuperviseArgv(t, d.Argv, "200k", "/anthill:supervisor fix the bug")
	wantContains(t, raw, "ANTHILL_SUPERVISOR", "env")
	wantContains(t, string(d.Env), "1", "env")
	a, err1 := os.Stat(d.Cwd)
	b, err2 := os.Stat(root)
	if err1 != nil || err2 != nil || !os.SameFile(a, b) {
		t.Fatalf("cwd = %q, want root %q", d.Cwd, root)
	}
}

func TestSuperviseDryRunWithProjectSkill(t *testing.T) {
	root := mkTree(t)
	sk := filepath.Join(root, ".claude", "skills", "supervisor")
	if err := os.MkdirAll(sk, 0o755); err != nil {
		t.Fatal(err)
	}
	writeRaw(t, filepath.Join(sk, "SKILL.md"), "---\nname: supervisor\n---\n")
	d, _ := superviseDryRun(t, root, "ship", "it")
	wantSuperviseArgv(t, d.Argv, "200k", "/supervisor ship it")
}

func TestSuperviseDryRunAutocompactFlag(t *testing.T) {
	root := mkTree(t)
	d, _ := superviseDryRun(t, root, "--autocompact", "500k", "go")
	wantSuperviseArgv(t, d.Argv, "500k", "/anthill:supervisor go")
}

func TestSuperviseCwdIsRootFromSubdir(t *testing.T) {
	root := mkTree(t)
	sub := filepath.Join(root, "deep", "er")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	// walk-up resolution: no --root, process cwd in a subdirectory.
	pathDir := fakeClaudeDir(t)
	cmdArgs := []string{"supervise", "--dry-run", "--json", "mission"}
	cmd := exec.Command(binPath, cmdArgs...)
	cmd.Dir = sub
	cmd.Env = hermeticEnv("PATH=" + pathDir)
	var so, se strings.Builder
	cmd.Stdout = &so
	cmd.Stderr = &se
	code := 0
	if err := cmd.Run(); err != nil {
		c, ok := asExit(err)
		if !ok {
			t.Fatalf("start: %v", err)
		}
		code = c
	}
	r := result{stdout: so.String(), stderr: se.String(), exit: code}
	wantExit(t, r, 0)
	var d superviseDry
	if err := json.Unmarshal([]byte(strings.TrimSpace(r.stdout)), &d); err != nil {
		t.Fatalf("decode: %v\n%q", err, r.stdout)
	}
	a, err1 := os.Stat(d.Cwd)
	b, err2 := os.Stat(root)
	if err1 != nil || err2 != nil || !os.SameFile(a, b) {
		t.Fatalf("cwd = %q, want root %q", d.Cwd, root)
	}
}

func TestSuperviseClaudeAbsentExit6(t *testing.T) {
	root := mkTree(t)
	empty := t.TempDir()
	r := runEnv(t, root, []string{"PATH=" + empty}, "supervise", "mission")
	wantExit(t, r, 6)
}
