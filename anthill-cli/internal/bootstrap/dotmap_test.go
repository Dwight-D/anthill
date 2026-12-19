package bootstrap

import (
	"io/fs"
	"testing"
)

func TestDotMap(t *testing.T) {
	cases := map[string]string{
		"dot-anthill":                  ".anthill",
		"dot-gitignore":                ".gitignore",
		"dot-anthill/backlog/dot-keep": ".anthill/backlog/.keep",
		"dot-anthill/dot-x/dot-y/f.md": ".anthill/.x/.y/f.md",
		"CLAUDE.template.md":           "CLAUDE.template.md",
		"tools/supervise.sh":           "tools/supervise.sh",
		"dot-":                         "dot-",
		"a/dot-/b":                     "a/dot-/b",
		"adot-x":                       "adot-x",
		"x/notdot-y":                   "x/notdot-y",
		"dot-anthill/dot-":             ".anthill/dot-",
		"already/.hidden":              "already/.hidden",
	}
	for in, want := range cases {
		if got := DotMap(in); got != want {
			t.Errorf("DotMap(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTemplateFSPayloadPaths(t *testing.T) {
	fsys := TemplateFS()
	for _, p := range []string{".anthill", ".gitignore", ".claude/skills/autonomous/SKILL.md", ".claude/skills/sync/SKILL.md"} {
		if _, err := fs.Stat(fsys, p); err != nil {
			t.Errorf("payload missing %s: %v", p, err)
		}
	}
	_ = fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err == nil && len(p) >= 4 && (p == "dot-anthill" || p == "dot-gitignore") {
			t.Errorf("payload has unmapped path %s", p)
		}
		return nil
	})
}
