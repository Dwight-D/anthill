package bootstrap

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Dwight-D/anthill/anthill-cli/internal/backlog"
	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap/legacy"
	"github.com/Dwight-D/anthill/anthill-cli/internal/version"
)

// claudeTemplateRelPath is the derive source for the project's CLAUDE.md. It is
// consumed by the derivation session and legitimately removed afterwards, so it
// is written only into a project that had no .anthill/ before the run.
const claudeTemplateRelPath = "CLAUDE.template.md"

// gitignoreRelPath is the install path of the project's .gitignore, into which
// the framework block is merged.
const gitignoreRelPath = ".gitignore"

// Marker lines wrapping the framework's ignore rules inside a project's
// .gitignore. The earlier scaffold markers are recognised as the same block.
const (
	gitignoreMarkerStart    = "# >>> anthill (framework ignore rules) >>>"
	gitignoreMarkerEnd      = "# <<< anthill <<<"
	gitignoreOldMarkerStart = "# >>> anthill scaffold (framework ignore rules) >>>"
	gitignoreOldMarkerEnd   = "# <<< anthill scaffold <<<"
)

// Gitignore outcomes reported by Init.
const (
	GitignoreCreated   = "created"
	GitignoreUpdated   = "updated"
	GitignoreUnchanged = "unchanged"
	GitignoreSkipped   = "skipped"
)

// InitOptions are the inputs of Init.
type InitOptions struct {
	// Force overwrites a locally edited framework-invariant file.
	Force bool
	// DryRun computes the manifest and writes nothing.
	DryRun bool
	// KeyPrefix fills workstreams.md's key-prefix placeholder; "" derives it
	// from the directory name. It must already be valid (2-5 uppercase letters).
	KeyPrefix string
	// Workstreams are extra workstreams to create and append to sweep-order.
	Workstreams []string
}

// InitResult is the manifest of an Init run (on a dry run, of what it would do).
// Paths are install-relative and slash-separated.
type InitResult struct {
	Created       []string // written because absent
	Updated       []string // framework-invariant files brought up to the template
	Unchanged     []string // present and identical to the template
	Kept          []string // derived files that differ from the template, never touched
	LocallyEdited []string // framework-invariant files kept because locally edited
	Gitignore     string   // Gitignore* outcome
	GitignoreNote string   // set when the .gitignore step was skipped
	KeyPrefix     string   // the key prefix filled in ("" when workstreams.md already had one)
	Workstreams   []string // workstreams created
	InstalledWith string   // the value stamped into framework.md installed-with ("" when not stamped)
}

// Init writes the per-project template into target: the .anthill/ tree, the
// .gitignore block and, into a project without .anthill/, CLAUDE.template.md.
// Skills and tools/ are not part of it. It is idempotent: running it on an
// existing installation is how a project takes template updates.
//
// Per file: framework-invariant files (FrameworkInvariantFiles) are written
// when absent, skipped when identical, overwritten when they match a legacy
// blob of their path (or under Force) and otherwise kept and reported as
// locally edited; every other .anthill file is written when absent and never
// touched afterwards.
func Init(target string, opt InitOptions) (*InitResult, error) {
	res := &InitResult{Gitignore: GitignoreSkipped}
	_, statErr := os.Stat(filepath.Join(target, ".anthill"))
	existed := statErr == nil

	files, err := PayloadFiles()
	if err != nil {
		return nil, err
	}
	for _, p := range files {
		switch {
		case p == claudeTemplateRelPath, strings.HasPrefix(p, ".anthill/"):
		default:
			continue // .gitignore is merged below; tools/ is not installed
		}
		tmpl, err := ReadTemplateFile(p)
		if err != nil {
			return nil, err
		}
		dest := filepath.Join(target, filepath.FromSlash(p))
		existing, rerr := os.ReadFile(dest)
		write := false
		switch {
		case rerr != nil && !os.IsNotExist(rerr):
			return nil, rerr
		case rerr != nil: // absent
			if p == claudeTemplateRelPath && existed {
				continue
			}
			res.Created = append(res.Created, p)
			write = true
		case filesEqual(existing, tmpl):
			res.Unchanged = append(res.Unchanged, p)
		case !IsFrameworkInvariant(p):
			res.Kept = append(res.Kept, p)
		case opt.Force || legacy.Match(p, existing):
			res.Updated = append(res.Updated, p)
			write = true
		default:
			res.LocallyEdited = append(res.LocallyEdited, p)
		}
		if write && !opt.DryRun {
			if err := atomicWrite(dest, tmpl, 0o644); err != nil {
				return nil, err
			}
		}
	}

	if err := initGitignore(target, opt.DryRun, res); err != nil {
		return nil, err
	}

	// key-prefix: fill the template placeholder, never replace a real prefix.
	if !opt.DryRun {
		store := backlog.NewStore(target)
		if have, err := store.KeyPrefix(); err == nil && have == "" {
			prefix := opt.KeyPrefix
			if prefix == "" {
				prefix = backlog.DefaultKeyPrefix(target)
			}
			if err := store.StampKeyPrefix(prefix); err != nil {
				return nil, err
			}
			res.KeyPrefix = prefix
		}
	}

	// workstreams
	for _, w := range opt.Workstreams {
		if w == "" {
			continue
		}
		keep := filepath.Join(target, ".anthill", "backlog", w, ".gitkeep")
		rel := ".anthill/backlog/" + w + "/.gitkeep"
		if _, err := os.Stat(keep); err != nil {
			res.Workstreams = append(res.Workstreams, w)
			if !opt.DryRun {
				if err := atomicWrite(keep, nil, 0o644); err != nil {
					return nil, err
				}
			}
			res.Created = append(res.Created, rel)
		}
		if !opt.DryRun {
			if err := backlog.NewStore(target).AppendSweepOrder(w); err != nil {
				return nil, err
			}
		}
	}

	// provenance stamp
	stamp := "anthill " + version.Version
	fpath := filepath.Join(target, filepath.FromSlash(frameworkRelPath))
	if content, err := os.ReadFile(fpath); err == nil {
		if cur, found := ReadMarker(content, InstalledWithMarker); found {
			if strings.HasPrefix(cur, stamp+" ") || cur == stamp {
				res.InstalledWith = cur
			} else {
				value := stamp + " (" + time.Now().UTC().Format("2006-01-02") + ")"
				res.InstalledWith = value
				if !opt.DryRun {
					if out, ok := StampMarker(content, InstalledWithMarker, value); ok {
						if err := atomicWrite(fpath, out, 0o644); err != nil {
							return nil, err
						}
					}
				}
			}
		}
	}
	return res, nil
}

// initGitignore merges the framework block into target/.gitignore.
func initGitignore(target string, dryRun bool, res *InitResult) error {
	if !InsideGitRepo(target) {
		res.Gitignore = GitignoreSkipped
		res.GitignoreNote = "not inside a git repository; .gitignore not written"
		return nil
	}
	tmpl, err := ReadTemplateFile(gitignoreRelPath)
	if err != nil {
		return err
	}
	dest := filepath.Join(target, gitignoreRelPath)
	existing, rerr := os.ReadFile(dest)
	if rerr != nil && !os.IsNotExist(rerr) {
		return rerr
	}
	content := mergeGitignore(existing, tmpl)
	switch {
	case rerr != nil:
		res.Gitignore = GitignoreCreated
	case bytes.Equal(content, existing):
		res.Gitignore = GitignoreUnchanged
	default:
		res.Gitignore = GitignoreUpdated
	}
	if res.Gitignore != GitignoreUnchanged && !dryRun {
		return atomicWrite(dest, content, 0o644)
	}
	return nil
}

// mergeGitignore returns existing with the framework block in place: the block
// between a start and end marker (current or earlier scaffold form) is
// replaced, and the block is appended when no complete pair exists. An absent
// or blank existing yields just the block.
func mergeGitignore(existing, tmpl []byte) []byte {
	nl := "\n"
	if bytes.Contains(existing, []byte("\r\n")) {
		nl = "\r\n"
	}
	block := gitignoreMarkerStart + "\n" +
		string(bytes.TrimRight(bytes.ReplaceAll(tmpl, []byte("\r\n"), []byte("\n")), "\n")) + "\n" +
		gitignoreMarkerEnd
	if nl != "\n" {
		block = strings.ReplaceAll(block, "\n", nl)
	}
	if len(bytes.TrimSpace(existing)) == 0 {
		return []byte(block + nl)
	}
	endIdx, endLen := -1, 0
	for _, m := range []string{gitignoreMarkerEnd, gitignoreOldMarkerEnd} {
		if i := bytes.Index(existing, []byte(m)); i >= 0 && (endIdx < 0 || i < endIdx) {
			endIdx, endLen = i, len(m)
		}
	}
	if endIdx >= 0 {
		startIdx := -1
		for _, m := range []string{gitignoreMarkerStart, gitignoreOldMarkerStart} {
			if i := bytes.LastIndex(existing[:endIdx], []byte(m)); i > startIdx {
				startIdx = i
			}
		}
		if startIdx >= 0 {
			out := make([]byte, 0, len(existing)+len(block))
			out = append(out, existing[:startIdx]...)
			out = append(out, block...)
			out = append(out, existing[endIdx+endLen:]...)
			return out
		}
	}
	out := make([]byte, 0, len(existing)+len(block)+4)
	out = append(out, existing...)
	if !bytes.HasSuffix(existing, []byte("\n")) {
		out = append(out, nl...)
	}
	out = append(out, nl...) // blank line separating the project's rules from ours
	out = append(out, block...)
	out = append(out, nl...)
	return out
}
