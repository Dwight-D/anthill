package cli

import (
	"errors"
	"strings"
	"testing"
)

func serveFakes(pathNode, pathVer string, fallbackExists bool, fallbackVer string, dirs ...string) serveOpts {
	dirSet := map[string]bool{}
	for _, d := range dirs {
		dirSet[d+"/src/cli.ts"] = true
	}
	fb := "/home/u/.local/node/current/bin/node"
	return serveOpts{
		Home: "/home/u",
		LookPath: func(string) (string, error) {
			if pathNode == "" {
				return "", errors.New("not found")
			}
			return pathNode, nil
		},
		NodeVersion: func(p string) (string, error) {
			if p == pathNode {
				return pathVer, nil
			}
			if p == fb {
				return fallbackVer, nil
			}
			return "", errors.New("unknown node " + p)
		},
		Exists: func(p string) bool {
			if p == fb {
				return fallbackExists
			}
			if p == "/home/u/code/harness-runs" {
				return true
			}
			return dirSet[p]
		},
	}
}

func joinArgs(c serveCmd) string { return strings.Join(c.Args, " ") }

func TestBuildServeCommandDefault(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "", "/work/anthill-harness")
	o.Root = "/work/anthill"
	c, err := buildServeCommand(o)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if c.Path != "/usr/bin/node" {
		t.Errorf("Path = %q, want /usr/bin/node", c.Path)
	}
	if c.Dir != "/work/anthill-harness" {
		t.Errorf("Dir = %q, want /work/anthill-harness (beside the root)", c.Dir)
	}
	a := joinArgs(c)
	for _, want := range []string{"--import tsx", "src/cli.ts", "serve", "--runs /home/u/code/harness-runs", "--port 4711"} {
		if !strings.Contains(a, want) {
			t.Errorf("args %q missing %q", a, want)
		}
	}
}

func TestBuildServeCommandRootDirCandidate(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.0.0", false, "", "/work/anthill/anthill-harness")
	o.Root = "/work/anthill"
	c, err := buildServeCommand(o)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if c.Dir != "/work/anthill/anthill-harness" {
		t.Errorf("Dir = %q", c.Dir)
	}
}

func TestBuildServeCommandOverrides(t *testing.T) {
	// PATH node too old, fallback is Node 24; flag beats env; explicit runs/port.
	o := serveFakes("/usr/bin/node", "v20.11.0", true, "v24.2.0", "/flag/h", "/env/h", "/work/anthill-harness")
	o.Root = "/work/anthill"
	o.HarnessDir = "/flag/h"
	o.EnvDir = "/env/h"
	o.Runs = "/data/runs"
	o.Port = 5123
	c, err := buildServeCommand(o)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if c.Path != "/home/u/.local/node/current/bin/node" {
		t.Errorf("Path = %q, want the fallback node", c.Path)
	}
	if c.Dir != "/flag/h" {
		t.Errorf("Dir = %q, want the --harness-dir", c.Dir)
	}
	a := joinArgs(c)
	if !strings.Contains(a, "--runs /data/runs") || !strings.Contains(a, "--port 5123") {
		t.Errorf("args %q lack overridden runs/port", a)
	}
	if strings.Contains(a, "4711") {
		t.Errorf("args %q still carry the default port", a)
	}
}

func TestBuildServeCommandEnvDir(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "", "/env/h", "/work/anthill-harness")
	o.Root = "/work/anthill"
	o.EnvDir = "/env/h"
	c, err := buildServeCommand(o)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if c.Dir != "/env/h" {
		t.Errorf("Dir = %q, want the ANTHILL_HARNESS_DIR value", c.Dir)
	}
}

func TestBuildServeCommandNoNode(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v18.19.0", false, "", "/work/anthill-harness")
	o.Root = "/work/anthill"
	_, err := buildServeCommand(o)
	if err == nil {
		t.Fatal("expected an error without a Node 24")
	}
	for _, want := range []string{"/usr/bin/node", "v18.19.0", "/home/u/.local/node/current/bin/node"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error %q does not name %q", err, want)
		}
	}
}

func TestBuildServeCommandNoNodeAnywhere(t *testing.T) {
	o := serveFakes("", "", false, "", "/work/anthill-harness")
	o.Root = "/work/anthill"
	_, err := buildServeCommand(o)
	if err == nil {
		t.Fatal("expected an error with no node at all")
	}
	if !strings.Contains(err.Error(), "/home/u/.local/node/current/bin/node") {
		t.Errorf("error %q does not name the fallback path", err)
	}
}

func TestBuildServeCommandNoHarnessDir(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "")
	o.Root = "/work/anthill"
	_, err := buildServeCommand(o)
	if err == nil {
		t.Fatal("expected an error without a harness directory")
	}
	for _, want := range []string{"/work/anthill-harness", "/work/anthill/anthill-harness"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error %q does not name candidate %q", err, want)
		}
	}
}

func TestBuildServeCommandHarnessDirFlagHasNoFallback(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "", "/work/anthill-harness")
	o.Root = "/work/anthill"
	o.HarnessDir = "/flag/missing"
	_, err := buildServeCommand(o)
	if err == nil {
		t.Fatal("expected an error: --harness-dir without src/cli.ts must not fall back")
	}
	if !strings.Contains(err.Error(), "/flag/missing") {
		t.Errorf("error %q does not name the flag path", err)
	}
}

func TestBuildServeCommandNoRoot(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "", "/work/anthill-harness")
	// no Root, no flag, no env: nothing to look in
	if _, err := buildServeCommand(o); err == nil {
		t.Fatal("expected an error with no root, flag or env")
	}
}

func TestBuildServeCommandRunsRequired(t *testing.T) {
	o := serveFakes("/usr/bin/node", "v24.1.0", false, "", "/work/anthill-harness")
	o.Root = "/work/anthill"
	prev := o.Exists
	o.Exists = func(p string) bool { return p != "/home/u/code/harness-runs" && prev(p) }
	if _, err := buildServeCommand(o); err == nil {
		t.Fatal("expected a usage error without --runs and without the default runs dir")
	}
}
