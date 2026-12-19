// Package skills installs the plugin's skills into a project as rendered
// copies (project-copy mode): `anthill skills install|remove|list`. The
// canonical skill texts are the plugin's, embedded in the binary; a copy is the
// text with every `anthill:<installed skill>` token rewritten to the bare skill
// name. The rendered bytes are what a copy's integrity is checked against, via
// the manifest .anthill/skills.json.
package skills

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"

	anthill "github.com/Dwight-D/anthill"

	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap"
	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap/legacy"
	"github.com/Dwight-D/anthill/anthill-cli/internal/version"
)

// Install modes declared by a SKILL.md under metadata.anthill-install.
const (
	ModeProject    = "project"
	ModePluginOnly = "plugin-only"
	// ModeRetired marks a skill name the pre-0.16 CLI installed that the plugin
	// no longer ships.
	ModeRetired = "retired"
)

// List states of one skill in a project.
const (
	StatePlugin       = "plugin"
	StateCopy         = "project copy"
	StateCopyEdited   = "project copy, edited"
	StateLegacy       = "legacy copy"
	StateOtherWithNam = "other skill with this name"
)

// ManifestRelPath is the install-relative path of the manifest.
const ManifestRelPath = ".anthill/skills.json"

const frameworkRelPath = ".anthill/framework.md"

// Skill is one skill of the plugin.
type Skill struct {
	Name string `json:"name"`
	Mode string `json:"mode"`
}

// Catalog returns every skill the plugin ships with its install mode, sorted
// by name. A SKILL.md without the metadata key is plugin-only.
func Catalog() ([]Skill, error) {
	src := anthill.Skills()
	entries, err := fs.ReadDir(src, ".")
	if err != nil {
		return nil, err
	}
	var out []Skill
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		data, err := fs.ReadFile(src, e.Name()+"/SKILL.md")
		if err != nil {
			continue
		}
		out = append(out, Skill{Name: e.Name(), Mode: installMode(data)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

// installMode reads metadata.anthill-install from the SKILL.md frontmatter.
func installMode(data []byte) string {
	lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
	if len(lines) == 0 || strings.TrimSpace(lines[0]) != "---" {
		return ModePluginOnly
	}
	for _, ln := range lines[1:] {
		if strings.TrimSpace(ln) == "---" {
			break
		}
		t := strings.TrimSpace(ln)
		if v, ok := strings.CutPrefix(t, "anthill-install:"); ok {
			v = strings.TrimSpace(v)
			if i := strings.Index(v, "#"); i >= 0 {
				v = strings.TrimSpace(v[:i])
			}
			if v == ModeProject {
				return ModeProject
			}
			return ModePluginOnly
		}
	}
	return ModePluginOnly
}

func isNameByte(c byte) bool {
	return c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-'
}

// Render rewrites every token `anthill:<name>` (name = the full run of
// [a-z0-9-] after the colon) to `<name>` when name is in installed. Every
// other token is left unchanged.
func Render(data []byte, installed map[string]bool) []byte {
	const tok = "anthill:"
	s := string(data)
	var b strings.Builder
	b.Grow(len(s))
	i := 0
	for i < len(s) {
		j := strings.Index(s[i:], tok)
		if j < 0 {
			b.WriteString(s[i:])
			break
		}
		j += i
		b.WriteString(s[i:j])
		k := j + len(tok)
		e := k
		for e < len(s) && isNameByte(s[e]) {
			e++
		}
		if e > k && installed[s[k:e]] {
			b.WriteString(s[k:e])
		} else {
			b.WriteString(s[j:e])
		}
		i = e
	}
	return []byte(b.String())
}

// installedSet returns the set of project-mode skill names.
func installedSet(cat []Skill) map[string]bool {
	set := map[string]bool{}
	for _, s := range cat {
		if s.Mode == ModeProject {
			set[s.Name] = true
		}
	}
	return set
}

// RenderedFile is one file of a rendered skill.
type RenderedFile struct {
	Path string // install-relative, slash-separated: .claude/skills/<skill>/<rel>
	Data []byte
}

// RenderSkill returns every file of the skill directory, rendered, sorted by path.
func RenderSkill(name string, installed map[string]bool) ([]RenderedFile, error) {
	src := anthill.Skills()
	var out []RenderedFile
	err := fs.WalkDir(src, name, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		data, err := fs.ReadFile(src, p)
		if err != nil {
			return err
		}
		out = append(out, RenderedFile{Path: path.Join(".claude/skills", p), Data: Render(data, installed)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out, nil
}

// Hash returns the sha256 hex digest of data.
func Hash(data []byte) string {
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])
}

// Manifest is .anthill/skills.json.
type Manifest struct {
	Version string            `json:"version"`
	Files   map[string]string `json:"files"`
}

// LoadManifest reads the manifest of the project at root. found is false when
// the file does not exist.
func LoadManifest(root string) (m *Manifest, found bool, err error) {
	data, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(ManifestRelPath)))
	if os.IsNotExist(err) {
		return &Manifest{Files: map[string]string{}}, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	m = &Manifest{}
	if err := json.Unmarshal(data, m); err != nil {
		return nil, true, err
	}
	if m.Files == nil {
		m.Files = map[string]string{}
	}
	return m, true, nil
}

func saveManifest(root string, m *Manifest) error {
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	return bootstrap.WriteFile(filepath.Join(root, filepath.FromSlash(ManifestRelPath)), append(data, '\n'))
}

// pristine reports whether existing bytes at install path p are an unedited
// Anthill copy: the manifest hash matches, or a legacy blob matches.
func pristine(m *Manifest, p string, existing []byte) bool {
	if h, ok := m.Files[p]; ok && h == Hash(existing) {
		return true
	}
	return legacy.Match(p, existing)
}

// Options are the inputs of Install and Remove.
type Options struct {
	Force  bool // Install: overwrite edited files
	DryRun bool
}

// InstallResult is the outcome of Install (on a dry run, of what it would do).
type InstallResult struct {
	Written   []string `json:"written"`   // files created or overwritten
	Unchanged []string `json:"unchanged"` // files identical to the rendering
	Refused   []string `json:"refused"`   // skills not installed because a file is edited
	Skills    []string `json:"skills"`    // skills installed or already current
	Removed   []string `json:"removed"`   // stale pristine files of an installed skill deleted
}

// Install writes every project-mode skill into root/.claude/skills, rendered,
// records the manifest and stamps framework.md. A skill with an edited file is
// refused as a whole (unless Force); the others are processed regardless.
func Install(root string, opt Options) (*InstallResult, error) {
	cat, err := Catalog()
	if err != nil {
		return nil, err
	}
	installed := installedSet(cat)
	m, _, err := LoadManifest(root)
	if err != nil {
		return nil, err
	}
	newM := &Manifest{Version: version.Version, Files: map[string]string{}}
	for k, v := range m.Files {
		newM.Files[k] = v
	}
	res := &InstallResult{}
	for _, s := range cat {
		if s.Mode != ModeProject {
			continue
		}
		files, err := RenderSkill(s.Name, installed)
		if err != nil {
			return nil, err
		}
		type action struct {
			f     RenderedFile
			write bool
		}
		var acts []action
		refused := false
		for _, f := range files {
			dest := filepath.Join(root, filepath.FromSlash(f.Path))
			existing, rerr := os.ReadFile(dest)
			switch {
			case rerr != nil && !os.IsNotExist(rerr):
				return nil, rerr
			case rerr != nil:
				acts = append(acts, action{f, true})
			case string(existing) == string(f.Data):
				acts = append(acts, action{f, false})
			case opt.Force || pristine(m, f.Path, existing):
				acts = append(acts, action{f, true})
			default:
				refused = true
			}
		}
		if refused {
			res.Refused = append(res.Refused, s.Name)
			continue
		}
		res.Skills = append(res.Skills, s.Name)
		want := map[string]bool{}
		for _, a := range acts {
			want[a.f.Path] = true
			newM.Files[a.f.Path] = Hash(a.f.Data)
			if !a.write {
				res.Unchanged = append(res.Unchanged, a.f.Path)
				continue
			}
			res.Written = append(res.Written, a.f.Path)
			if !opt.DryRun {
				if err := bootstrap.WriteFile(filepath.Join(root, filepath.FromSlash(a.f.Path)), a.f.Data); err != nil {
					return nil, err
				}
			}
		}
		// Files of this skill the manifest lists that the rendering no longer has.
		prefix := ".claude/skills/" + s.Name + "/"
		for p, h := range m.Files {
			if !strings.HasPrefix(p, prefix) || want[p] {
				continue
			}
			delete(newM.Files, p)
			full := filepath.Join(root, filepath.FromSlash(p))
			if data, err := os.ReadFile(full); err == nil && Hash(data) == h {
				res.Removed = append(res.Removed, p)
				if !opt.DryRun {
					_ = os.Remove(full)
				}
			}
		}
	}
	if !opt.DryRun {
		if err := saveManifest(root, newM); err != nil {
			return nil, err
		}
		if err := stamp(root, "project copy, anthill "+version.Version+" ("+today()+")"); err != nil {
			return nil, err
		}
	}
	return res, nil
}

func today() string { return time.Now().UTC().Format("2006-01-02") }

// stamp sets the skills bullet of framework.md when the file and bullet exist.
func stamp(root, value string) error {
	fpath := filepath.Join(root, filepath.FromSlash(frameworkRelPath))
	content, err := os.ReadFile(fpath)
	if err != nil {
		return nil
	}
	if out, ok := bootstrap.StampMarker(content, bootstrap.SkillsMarker, value); ok {
		return bootstrap.WriteFile(fpath, out)
	}
	return nil
}

// RemoveResult is the outcome of Remove.
type RemoveResult struct {
	Removed []string `json:"removed"` // pristine files deleted
	Kept    []string `json:"kept"`    // files that stayed because they are not pristine
}

// Remove deletes every pristine copy (manifest hash or legacy blob match) of
// every Anthill skill name, current or retired, removes emptied directories
// and the manifest, and stamps framework.md `skills: plugin`. Files that are
// not pristine stay and are listed in Kept.
func Remove(root string, opt Options) (*RemoveResult, error) {
	names, err := bootstrap.AnthillSkillNames()
	if err != nil {
		return nil, err
	}
	m, _, err := LoadManifest(root)
	if err != nil {
		return nil, err
	}
	res := &RemoveResult{}
	for _, name := range names {
		dir := filepath.Join(root, ".claude", "skills", name)
		info, serr := os.Stat(dir)
		if serr != nil || !info.IsDir() {
			continue
		}
		werr := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				return nil
			}
			rel, _ := filepath.Rel(root, p)
			rel = filepath.ToSlash(rel)
			data, rerr := os.ReadFile(p)
			if rerr != nil {
				return rerr
			}
			if pristine(m, rel, data) {
				res.Removed = append(res.Removed, rel)
				if !opt.DryRun {
					return os.Remove(p)
				}
			} else {
				res.Kept = append(res.Kept, rel)
			}
			return nil
		})
		if werr != nil {
			return nil, werr
		}
		if !opt.DryRun {
			removeEmptyDirs(dir)
		}
	}
	if !opt.DryRun {
		_ = os.Remove(filepath.Join(root, ".claude", "skills"))
		_ = os.Remove(filepath.Join(root, ".claude"))
		_ = os.Remove(filepath.Join(root, filepath.FromSlash(ManifestRelPath)))
		if err := stamp(root, "plugin"); err != nil {
			return nil, err
		}
	}
	return res, nil
}

// removeEmptyDirs removes dir and its subdirectories that hold no files.
func removeEmptyDirs(dir string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		if e.IsDir() {
			removeEmptyDirs(filepath.Join(dir, e.Name()))
		}
	}
	_ = os.Remove(dir)
}

// Row is one line of List.
type Row struct {
	Name  string `json:"name"`
	Mode  string `json:"mode"`
	State string `json:"state"`
}

// List returns one row per Anthill skill (current and retired), sorted by name.
func List(root string) ([]Row, error) {
	cat, err := Catalog()
	if err != nil {
		return nil, err
	}
	mode := map[string]string{}
	for _, s := range cat {
		mode[s.Name] = s.Mode
	}
	names, err := bootstrap.AnthillSkillNames()
	if err != nil {
		return nil, err
	}
	m, _, err := LoadManifest(root)
	if err != nil {
		return nil, err
	}
	var rows []Row
	for _, name := range names {
		md, ok := mode[name]
		if !ok {
			md = ModeRetired
		}
		state, err := skillState(root, m, name)
		if err != nil {
			return nil, err
		}
		rows = append(rows, Row{Name: name, Mode: md, State: state})
	}
	return rows, nil
}

func skillState(root string, m *Manifest, name string) (string, error) {
	dir := filepath.Join(root, ".claude", "skills", name)
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() {
		return StatePlugin, nil
	}
	prefix := ".claude/skills/" + name + "/"
	listed, matched, legacyHit, files := 0, 0, false, 0
	werr := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		files++
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		data, rerr := os.ReadFile(p)
		if rerr != nil {
			return rerr
		}
		if h, ok := m.Files[rel]; ok {
			listed++
			if h == Hash(data) {
				matched++
			}
		}
		if legacy.Match(rel, data) {
			legacyHit = true
		}
		return nil
	})
	if werr != nil {
		return "", werr
	}
	missing := 0
	for p := range m.Files {
		if strings.HasPrefix(p, prefix) {
			if _, err := os.Stat(filepath.Join(root, filepath.FromSlash(p))); err != nil {
				missing++
			}
		}
	}
	switch {
	case listed > 0 && matched == listed && missing == 0 && files == listed:
		return StateCopy, nil
	case listed > 0:
		return StateCopyEdited, nil
	case legacyHit:
		return StateLegacy, nil
	}
	return StateOtherWithNam, nil
}
