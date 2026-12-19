package bootstrap

import (
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	anthill "github.com/Dwight-D/anthill"

	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap/legacy"
)

// InvariantState classifies one framework-invariant file of an installation
// against the template.
type InvariantState string

const (
	// InvariantOK: present and identical to the template.
	InvariantOK InvariantState = "ok"
	// InvariantMissing: absent from the installation.
	InvariantMissing InvariantState = "missing"
	// InvariantLegacy: differs from the template and is a pristine legacy
	// copy (`anthill init` brings it up to date).
	InvariantLegacy InvariantState = "legacy"
	// InvariantEdited: differs from the template and matches no legacy blob
	// (a local edit; `anthill init` keeps it unless --force).
	InvariantEdited InvariantState = "edited"
)

// InvariantResult is one framework-invariant file's verdict.
type InvariantResult struct {
	Path  string
	State InvariantState
}

// CheckInvariantFiles compares every framework-invariant file under installDir
// with the template.
func CheckInvariantFiles(installDir string) ([]InvariantResult, error) {
	var out []InvariantResult
	for _, p := range FrameworkInvariantFiles() {
		tmpl, err := ReadTemplateFile(p)
		if err != nil {
			return nil, err
		}
		data, rerr := os.ReadFile(filepath.Join(installDir, filepath.FromSlash(p)))
		switch {
		case os.IsNotExist(rerr):
			out = append(out, InvariantResult{p, InvariantMissing})
		case rerr != nil:
			return nil, rerr
		case filesEqual(data, tmpl):
			out = append(out, InvariantResult{p, InvariantOK})
		case legacy.Match(p, data):
			out = append(out, InvariantResult{p, InvariantLegacy})
		default:
			out = append(out, InvariantResult{p, InvariantEdited})
		}
	}
	return out, nil
}

// retiredSkillNames are skill names the pre-0.16 CLI installed that the plugin
// no longer ships.
var retiredSkillNames = []string{"sync"}

// AnthillSkillNames returns every Anthill skill name, current and retired,
// sorted: the names a project's .claude/skills/ may hold an Anthill copy of.
func AnthillSkillNames() ([]string, error) {
	entries, err := fs.ReadDir(anthill.Skills(), ".")
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range entries {
		if e.IsDir() {
			names = append(names, e.Name())
		}
	}
	for _, r := range retiredSkillNames {
		found := false
		for _, n := range names {
			if n == r {
				found = true
			}
		}
		if !found {
			names = append(names, r)
		}
	}
	sort.Strings(names)
	return names, nil
}

// SkillCopyState classifies a skill directory found in a project's
// .claude/skills/ that carries an Anthill skill name.
type SkillCopyState string

const (
	// SkillLegacyCopy: at least one file of the directory is a legacy blob of
	// its install path (a copy made by the pre-0.16 CLI).
	SkillLegacyCopy SkillCopyState = "legacy copy"
	// SkillOther: no file matches a legacy blob; a different skill that uses
	// the name.
	SkillOther SkillCopyState = "other skill with this name"
)

// SkillCopyResult is one skill directory under .claude/skills/ bearing an
// Anthill skill name.
type SkillCopyResult struct {
	Name  string
	State SkillCopyState
}

// CheckSkillCopies lists the skill directories under installDir/.claude/skills
// whose name is an Anthill skill name, classified legacy copy or other skill.
// Names with no directory are not listed.
func CheckSkillCopies(installDir string) ([]SkillCopyResult, error) {
	names, err := AnthillSkillNames()
	if err != nil {
		return nil, err
	}
	var out []SkillCopyResult
	for _, name := range names {
		dir := filepath.Join(installDir, ".claude", "skills", name)
		info, serr := os.Stat(dir)
		if serr != nil || !info.IsDir() {
			continue
		}
		state := SkillOther
		werr := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				return nil
			}
			rel, _ := filepath.Rel(installDir, path)
			data, rerr := os.ReadFile(path)
			if rerr != nil {
				return rerr
			}
			if legacy.Match(filepath.ToSlash(rel), data) {
				state = SkillLegacyCopy
			}
			return nil
		})
		if werr != nil {
			return nil, werr
		}
		out = append(out, SkillCopyResult{name, state})
	}
	return out, nil
}

// CheckStructure returns the expected .anthill/ skeleton directories that are
// missing under installDir (empty slice when the tree is complete). It checks
// only the STABLE skeleton; the per-workstream backlog subdirectories
// (bugs/dev/process/product/…) are project-defined — a derivation renames the
// product stream and may add or drop others — so they are excluded here and
// validated instead by Section B's sweep-order check (every sweep-order name has
// a directory).
func CheckStructure(installDir string) ([]string, error) {
	dirs, err := PayloadDirs()
	if err != nil {
		return nil, err
	}
	const backlogPrefix = ".anthill/backlog/"
	var missing []string
	for _, d := range dirs {
		if !strings.HasPrefix(d, ".anthill/") && d != ".anthill" {
			continue
		}
		// Skip project-defined workstream dirs — direct children of
		// .anthill/backlog/ other than the fixed intake/ queue.
		if strings.HasPrefix(d, backlogPrefix) {
			rest := d[len(backlogPrefix):]
			if rest != "intake" && !strings.Contains(rest, "/") {
				continue
			}
		}
		info, err := os.Stat(filepath.Join(installDir, filepath.FromSlash(d)))
		if err != nil || !info.IsDir() {
			missing = append(missing, d)
		}
	}
	sort.Strings(missing)
	return missing, nil
}

// templateMarkers are the sentinel phrases the derivation session removes from a
// template file (the PROJECT-SPECIFIC / RUNTIME-ARTIFACT quote-blocks and the
// <YOUR PROJECT> name placeholder). Their presence — NOT the presence of any
// <angle-bracket> token — is what marks a file as un-derived. Legitimate
// angle-bracket content survives derivation: schema field descriptions
// (`<one line>`), record/filename templates (`<yyyy-mm-dd>-<slug>.md`), and the
// per-use worker-brief skeleton (`<files/folders>`) are permanent format
// documentation, not fill-ins, so they must not be flagged.
var templateMarkers = []string{
	"PROJECT-SPECIFIC",
	"RUNTIME ARTIFACT",
	"<YOUR PROJECT>",
}

// DerivationStatus returns the install-relative paths of .anthill/ markdown
// files that still hold an un-derived template quote-block (see templateMarkers)
// — i.e. remain un-derived. Informational: reported by doctor but only a hard
// failure under --strict.
func DerivationStatus(installDir string) ([]string, error) {
	anthillDir := filepath.Join(installDir, ".anthill")
	var undrived []string
	err := filepath.WalkDir(anthillDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		if d.IsDir() || !strings.HasSuffix(strings.ToLower(d.Name()), ".md") {
			return nil
		}
		data, rerr := os.ReadFile(path)
		if rerr != nil {
			return rerr
		}
		s := string(data)
		for _, marker := range templateMarkers {
			if strings.Contains(s, marker) {
				rel, _ := filepath.Rel(installDir, path)
				undrived = append(undrived, filepath.ToSlash(rel))
				break
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Strings(undrived)
	return undrived, nil
}
