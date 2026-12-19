// Package bootstrap carries the install-time / integrity half of the anthill
// binary: the embedded per-project template and the logic that installs and
// verifies a consumer installation against it. The runtime schema-owner
// half (backlog/escalation) lives in internal/backlog and internal/escalation.
package bootstrap

import (
	"io/fs"
	"strings"
	"sync"
	"testing/fstest"

	anthill "github.com/Dwight-D/anthill"
)

// BootstrapDocURL is the canonical, fetchable BOOTSTRAP.md entrypoint that
// `bootstrap` prints. The doc is authoritative and fetched fresh, never
// embedded, so install instructions cannot drift from this binary.
const BootstrapDocURL = "https://raw.githubusercontent.com/Dwight-D/anthill/main/BOOTSTRAP.md"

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
// ".anthill/...", ".gitignore", "CLAUDE.template.md", etc.): the embedded
// template with dot- names mapped.
func TemplateFS() fs.FS {
	payloadOnce.Do(func() {
		m := fstest.MapFS{}
		src := anthill.Template()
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
			m[DotMap(p)] = &fstest.MapFile{Data: b, Mode: 0o644}
			return nil
		})
		if err != nil {
			panic(err) // unreachable: embedded filesystem
		}
		payloadFS = m
	})
	return payloadFS
}
