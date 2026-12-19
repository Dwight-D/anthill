// Package bootstrap carries the install-time / integrity half of the anthill
// binary: the embedded pinned framework template and the logic that scaffolds,
// verifies, and syncs a consumer install against it. The runtime schema-owner
// half (backlog/escalation) lives in internal/backlog and internal/escalation.
package bootstrap

import (
	"io/fs"
	"strings"
	"sync"
	"testing/fstest"

	anthill "github.com/Dwight-D/anthill"
)

// TemplateRef is the upstream framework-home commit the embedded template
// payload was vendored from. Stamped into a fresh install's
// .anthill/framework.md synced-through by `scaffold`, and compared by `sync`
// and `doctor`. Kept until the template-ref machinery retires.
const TemplateRef = "c15b186153f515664891b29c77fb55b39fecf1fb"

// TemplateRepo is the upstream framework home the payload is vendored from.
const TemplateRepo = "https://github.com/Dwight-D/anthill"

// BootstrapDocURL is the canonical, fetchable BOOTSTRAP.md entrypoint that
// `bootstrap` prints. The doc is authoritative and fetched fresh, never
// embedded, so install instructions cannot drift from this binary.
const BootstrapDocURL = "https://raw.githubusercontent.com/Dwight-D/anthill/main/BOOTSTRAP.md"

// frameworkSkills are the framework skills mounted into the payload at
// ".claude/skills/", in the order they are listed.
var frameworkSkills = []string{
	"autonomous", "delegate", "dispatch", "dispatch-receive", "expedite",
	"rehydrate", "submit", "supervisor", "sync", "triage",
}

// DotMap maps a stored template path to its install path: every slash-separated
// segment of the form "dot-X" becomes ".X".
func DotMap(p string) string {
	segs := strings.Split(p, "/")
	for i, s := range segs {
		if len(s) > len("dot-") && strings.HasPrefix(s, "dot-") {
			segs[i] = "." + s[len("dot-"):]
		}
	}
	return strings.Join(segs, "/")
}

var (
	payloadOnce sync.Once
	payloadFS   fs.FS
)

// TemplateFS returns the install payload rooted at its top (paths read
// ".claude/skills/...", ".anthill/...", "CLAUDE.template.md", etc.): the
// embedded template with dot- names mapped, plus the framework skills mounted
// at ".claude/skills/".
func TemplateFS() fs.FS {
	payloadOnce.Do(func() {
		m := fstest.MapFS{}
		add := func(src fs.FS, dst func(string) string) {
			err := fs.WalkDir(src, ".", func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return err
				}
				if d.IsDir() {
					return nil
				}
				b, err := fs.ReadFile(src, p)
				if err != nil {
					return err
				}
				m[dst(p)] = &fstest.MapFile{Data: b, Mode: 0o644}
				return nil
			})
			if err != nil {
				panic(err) // unreachable: embedded filesystem
			}
		}
		add(anthill.Template(), DotMap)
		skills := anthill.Skills()
		for _, name := range frameworkSkills {
			sub, err := fs.Sub(skills, name)
			if err != nil {
				panic(err)
			}
			add(sub, func(p string) string { return ".claude/skills/" + name + "/" + p })
		}
		payloadFS = m
	})
	return payloadFS
}
