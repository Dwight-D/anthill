package anthill

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// expectedSkills is the wave-1 skill set (thirteen); twelve once `sync` is
// deleted in wave 3.
var expectedSkills = []string{
	"autonomous", "delegate", "dispatch", "dispatch-receive", "expedite",
	"explore", "rehydrate", "session-profile", "submit", "supervisor",
	"sync", "triage", "worker-explore",
}

func TestSkillsHoldSkillMD(t *testing.T) {
	skills := Skills()
	for _, name := range expectedSkills {
		b, err := fs.ReadFile(skills, name+"/SKILL.md")
		if err != nil {
			t.Errorf("skill %s: %v", name, err)
			continue
		}
		if len(b) == 0 {
			t.Errorf("skill %s: empty SKILL.md", name)
		}
	}
}

func TestTemplateHasNoDotSegments(t *testing.T) {
	n := 0
	err := fs.WalkDir(Template(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		n++
		if p == "." {
			return nil
		}
		for _, seg := range strings.Split(p, "/") {
			if strings.HasPrefix(seg, ".") {
				t.Errorf("template path %q has dot segment %q", p, seg)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if n < 2 {
		t.Fatalf("template is empty (%d entries)", n)
	}
}

func TestPluginManifestSemver(t *testing.T) {
	var m struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(PluginManifest, &m); err != nil {
		t.Fatalf("plugin.json does not parse: %v", err)
	}
	if !regexp.MustCompile(`^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$`).MatchString(m.Version) {
		t.Fatalf("version %q is not semver", m.Version)
	}
}

func TestRepositoryTreeLayout(t *testing.T) {
	root, err := os.Getwd() // the module root: assets.go lives here
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "assets.go")); err != nil {
		t.Fatalf("not at module root: %v", err)
	}
	rootAnthill := filepath.Join(root, ".anthill")
	rootSkills := filepath.Join(root, ".claude", "skills")
	testdata := filepath.ToSlash(filepath.Join("anthill-cli", "test", "testdata")) + "/"
	err = filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			return nil
		}
		switch d.Name() {
		case ".git", "node_modules", "anthill-factory":
			return filepath.SkipDir
		}
		if p == rootAnthill {
			return filepath.SkipDir
		}
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		if d.Name() == ".anthill" && !strings.HasPrefix(rel, testdata) {
			t.Errorf("stray .anthill directory: %s", rel)
		}
		if strings.HasSuffix(rel, ".claude/skills") && p != rootSkills {
			t.Errorf("stray .claude/skills directory: %s", rel)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
