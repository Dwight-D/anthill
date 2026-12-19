package skills

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func TestRenderRewritesInstalledSkillTokens(t *testing.T) {
	in := "use anthill:triage and `anthill:submit`, /anthill:triage."
	got := string(Render([]byte(in), map[string]bool{"triage": true, "submit": true}))
	want := "use triage and `submit`, /triage."
	if got != want {
		t.Fatalf("Render = %q, want %q", got, want)
	}
}

func TestRenderLeavesNonInstalledTokens(t *testing.T) {
	in := "anthill:task-loop anthill:coder anthill:explorer anthill:explore anthill:triage"
	got := string(Render([]byte(in), map[string]bool{"triage": true}))
	want := "anthill:task-loop anthill:coder anthill:explorer anthill:explore triage"
	if got != want {
		t.Fatalf("Render = %q, want %q", got, want)
	}
}

func TestRenderTokenBoundaries(t *testing.T) {
	in := "anthill:dispatch anthill:dispatch-receive anthill:dispatch."
	// both installed: each token rewritten by its full name.
	got := string(Render([]byte(in), map[string]bool{"dispatch": true, "dispatch-receive": true}))
	if want := "dispatch dispatch-receive dispatch."; got != want {
		t.Fatalf("both installed: %q, want %q", got, want)
	}
	// only dispatch installed: dispatch-receive is a different name, untouched.
	got = string(Render([]byte(in), map[string]bool{"dispatch": true}))
	if want := "dispatch anthill:dispatch-receive dispatch."; got != want {
		t.Fatalf("only dispatch: %q, want %q", got, want)
	}
	// only dispatch-receive installed: bare dispatch untouched.
	got = string(Render([]byte(in), map[string]bool{"dispatch-receive": true}))
	if want := "anthill:dispatch dispatch-receive anthill:dispatch."; got != want {
		t.Fatalf("only dispatch-receive: %q, want %q", got, want)
	}
}

func TestRenderNoTokensIsIdentity(t *testing.T) {
	in := "plain text, anthill: alone, and anthill:\n"
	if got := string(Render([]byte(in), map[string]bool{"triage": true})); got != in {
		t.Fatalf("Render changed text without tokens: %q", got)
	}
}

func TestHashIsSHA256Hex(t *testing.T) {
	const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	if got := Hash(nil); got != emptyHash {
		t.Fatalf("Hash(nil) = %s, want %s", got, emptyHash)
	}
	if Hash([]byte("a")) == Hash([]byte("b")) {
		t.Fatal("distinct inputs hash equal")
	}
}

func catalogModes(t *testing.T) map[string]string {
	t.Helper()
	cat, err := Catalog()
	if err != nil {
		t.Fatalf("Catalog: %v", err)
	}
	m := map[string]string{}
	for _, s := range cat {
		m[s.Name] = s.Mode
	}
	return m
}

func TestCatalogModes(t *testing.T) {
	m := catalogModes(t)
	if len(m) != 12 {
		t.Fatalf("catalog has %d skills, want 12: %v", len(m), m)
	}
	for _, n := range []string{"explore", "worker-explore"} {
		if m[n] != ModePluginOnly {
			t.Errorf("%s mode = %q, want plugin-only", n, m[n])
		}
	}
	for _, n := range []string{"triage", "supervisor", "dispatch", "dispatch-receive", "delegate", "autonomous", "submit", "expedite", "rehydrate"} {
		if m[n] != ModeProject {
			t.Errorf("%s mode = %q, want project", n, m[n])
		}
	}
}

func installedFrom(modes map[string]string) map[string]bool {
	set := map[string]bool{}
	for n, m := range modes {
		if m == ModeProject {
			set[n] = true
		}
	}
	return set
}

// TestRenderedShippedSkills: no rendered project skill file keeps an
// `anthill:<installed skill>` token, and every remaining `anthill:<x>` names an
// agent or workflow of the plugin (or a plugin-only skill, which stays
// plugin-qualified).
func TestRenderedShippedSkills(t *testing.T) {
	modes := catalogModes(t)
	installed := installedFrom(modes)
	plugin := filepath.Join("..", "..", "..", "anthill-claude")
	tokRe := regexp.MustCompile(`anthill:([a-z0-9-]+)`)

	known := func(x string) bool {
		if modes[x] == ModePluginOnly {
			return true
		}
		for _, p := range []string{
			filepath.Join(plugin, "agents", x+".md"),
			filepath.Join(plugin, "workflows", x+".js"),
		} {
			if _, err := os.Stat(p); err == nil {
				return true
			}
		}
		return false
	}

	n := 0
	for name := range installed {
		files, err := RenderSkill(name, installed)
		if err != nil {
			t.Fatalf("RenderSkill(%s): %v", name, err)
		}
		if len(files) == 0 {
			t.Fatalf("RenderSkill(%s) returned no files", name)
		}
		for _, f := range files {
			n++
			if !strings.HasPrefix(f.Path, ".claude/skills/"+name+"/") {
				t.Errorf("rendered path %q not under .claude/skills/%s/", f.Path, name)
			}
			for _, m := range tokRe.FindAllStringSubmatch(string(f.Data), -1) {
				if installed[m[1]] {
					t.Errorf("%s still holds token %s", f.Path, m[0])
				} else if !known(m[1]) {
					t.Errorf("%s holds %s, which is no agent, workflow or plugin-only skill", f.Path, m[0])
				}
			}
		}
	}
	if n == 0 {
		t.Fatal("no rendered files checked")
	}
}
