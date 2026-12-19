package bootstrap

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const legacyReadmePath = ".anthill/README.md"

func mustReadTemplate(t *testing.T, p string) []byte {
	t.Helper()
	b, err := ReadTemplateFile(p)
	if err != nil {
		t.Fatalf("ReadTemplateFile(%q): %v", p, err)
	}
	return b
}

// legacyReadme returns a pristine pre-0.16 copy of .anthill/README.md (a blob
// listed in legacy/blobs.txt for that path).
func legacyReadme(t *testing.T) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("testdata", "legacy-anthill-README.md"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func contains(s []string, v string) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

func mustInit(t *testing.T, dir string, opt InitOptions) *InitResult {
	t.Helper()
	res, err := Init(dir, opt)
	if err != nil {
		t.Fatalf("Init: %v", err)
	}
	return res
}

// TestStampMarkerAndRead covers the generic provenance-bullet stamp: the
// placeholder collapses to one stamped line, the value reads back, a pristine
// placeholder reads as empty, re-stamping replaces, an absent marker is
// reported.
func TestStampMarkerAndRead(t *testing.T) {
	content := mustReadTemplate(t, ".anthill/framework.md")

	stamped, ok := StampMarker(content, InstalledWithMarker, "anthill 9.9.9 (2026-07-20)")
	if !ok {
		t.Fatal("StampMarker: installed-with marker not found in template")
	}
	if !strings.Contains(string(stamped), "- **installed-with:** anthill 9.9.9 (2026-07-20)") {
		t.Fatalf("stamped line missing; got:\n%s", stamped)
	}
	if v, found := ReadMarker(stamped, InstalledWithMarker); !found || v != "anthill 9.9.9 (2026-07-20)" {
		t.Fatalf("ReadMarker = %q, %v", v, found)
	}
	if v, found := ReadMarker(content, InstalledWithMarker); !found || v != "" {
		t.Fatalf("pristine ReadMarker = %q, %v; want empty, found", v, found)
	}

	stamped2, ok := StampMarker(stamped, InstalledWithMarker, "anthill 9.9.10 (2026-07-21)")
	if !ok {
		t.Fatal("re-stamp: marker not found")
	}
	if got := strings.Count(string(stamped2), InstalledWithMarker); got != 1 {
		t.Fatalf("installed-with appears %d times after re-stamp, want 1", got)
	}

	// The skills bullet stamps independently.
	both, ok := StampMarker(stamped2, SkillsMarker, "plugin")
	if !ok || !strings.Contains(string(both), "- **skills:** plugin") {
		t.Fatalf("skills stamp failed: ok=%v\n%s", ok, both)
	}
	if !strings.Contains(string(both), "- **installed-with:** anthill 9.9.10") {
		t.Fatal("skills stamp disturbed installed-with")
	}

	// Absent marker: unchanged, false.
	out, ok := StampMarker([]byte("no bullets here\n"), SkillsMarker, "x")
	if ok || string(out) != "no bullets here\n" {
		t.Fatalf("absent marker: ok=%v out=%q", ok, out)
	}

	// CRLF is preserved.
	crlf := strings.ReplaceAll(string(content), "\n", "\r\n")
	sc, ok := StampMarker([]byte(crlf), InstalledWithMarker, "v")
	if !ok || strings.Contains(strings.ReplaceAll(string(sc), "\r\n", ""), "\n") {
		t.Fatalf("CRLF stamp mixed newline styles (ok=%v)", ok)
	}
}

// TestInitFreshInstall covers the manifest of a first run: the template is
// created, no skills or tools are installed, framework.md is stamped.
func TestInitFreshInstall(t *testing.T) {
	dir := t.TempDir()
	res := mustInit(t, dir, InitOptions{KeyPrefix: "ABC"})
	if len(res.Created) == 0 {
		t.Fatal("fresh install created nothing")
	}
	if len(res.Updated) != 0 || len(res.Kept) != 0 || len(res.LocallyEdited) != 0 {
		t.Fatalf("fresh install: updated=%v kept=%v edited=%v", res.Updated, res.Kept, res.LocallyEdited)
	}
	for _, p := range []string{".anthill/README.md", ".anthill/backlog/workstreams.md", "CLAUDE.template.md"} {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(p))); err != nil {
			t.Errorf("%s not installed: %v", p, err)
		}
	}
	for _, p := range res.Created {
		if strings.HasPrefix(p, ".claude/") || strings.HasPrefix(p, "tools/") {
			t.Errorf("init installed %q; skills and tools are not part of init", p)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, ".claude")); !os.IsNotExist(err) {
		t.Error(".claude/ exists after init; no skills must be written")
	}
	if _, err := os.Stat(filepath.Join(dir, "tools")); !os.IsNotExist(err) {
		t.Error("tools/ exists after init")
	}
	if res.KeyPrefix != "ABC" {
		t.Errorf("KeyPrefix = %q, want ABC", res.KeyPrefix)
	}
	fw, _ := os.ReadFile(filepath.Join(dir, filepath.FromSlash(frameworkRelPath)))
	v, found := ReadMarker(fw, InstalledWithMarker)
	if !found || !strings.HasPrefix(v, "anthill ") {
		t.Fatalf("installed-with not stamped: %q found=%v", v, found)
	}
	if res.InstalledWith != v {
		t.Errorf("InstalledWith = %q, want %q", res.InstalledWith, v)
	}
}

// TestInitIdempotent: a second run writes nothing and reports every file
// unchanged; framework.md keeps its stamp and counts as kept (derived).
func TestInitIdempotent(t *testing.T) {
	dir := t.TempDir()
	mustInit(t, dir, InitOptions{KeyPrefix: "ABC"})
	fwPath := filepath.Join(dir, filepath.FromSlash(frameworkRelPath))
	before, _ := os.ReadFile(fwPath)
	res := mustInit(t, dir, InitOptions{KeyPrefix: "ZZZ"})
	if len(res.Created) != 0 || len(res.Updated) != 0 || len(res.LocallyEdited) != 0 {
		t.Fatalf("re-run: created=%v updated=%v edited=%v", res.Created, res.Updated, res.LocallyEdited)
	}
	if res.KeyPrefix != "" {
		t.Errorf("re-run replaced a real key prefix: %q", res.KeyPrefix)
	}
	after, _ := os.ReadFile(fwPath)
	if string(before) != string(after) {
		t.Error("re-run rewrote framework.md")
	}
}

// TestInitKeepsDerivedFile: a derived (specific-tier) file that differs from
// the template is kept untouched and reported kept, even with Force.
func TestInitKeepsDerivedFile(t *testing.T) {
	for _, force := range []bool{false, true} {
		dir := t.TempDir()
		mustInit(t, dir, InitOptions{})
		p := filepath.Join(dir, filepath.FromSlash(".anthill/autonomy.md"))
		if err := os.WriteFile(p, []byte("derived\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		res := mustInit(t, dir, InitOptions{Force: force})
		if !contains(res.Kept, ".anthill/autonomy.md") {
			t.Fatalf("force=%v: derived file not reported kept: %v", force, res.Kept)
		}
		if got, _ := os.ReadFile(p); string(got) != "derived\n" {
			t.Fatalf("force=%v: derived file modified: %q", force, got)
		}
	}
}

// TestInitPartialApply: a derived file that differs does not stop the rest of
// the template from installing; reported lists match the disk.
func TestInitPartialApply(t *testing.T) {
	dir := t.TempDir()
	derived := filepath.Join(dir, filepath.FromSlash(".anthill/backlog/workstreams.md"))
	if err := os.MkdirAll(filepath.Dir(derived), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(derived, []byte("derived\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	res := mustInit(t, dir, InitOptions{})
	if !contains(res.Kept, ".anthill/backlog/workstreams.md") {
		t.Fatalf("derived file not kept: %v", res.Kept)
	}
	if len(res.Created) == 0 {
		t.Fatal("partial apply installed nothing")
	}
	for _, p := range res.Created {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(p))); err != nil {
			t.Fatalf("reported %q created but not on disk: %v", p, err)
		}
	}
	if got, _ := os.ReadFile(derived); string(got) != "derived\n" {
		t.Fatalf("derived file modified: %q", got)
	}
}

// TestInitInvariantLegacyUpdated: a pristine legacy copy of a
// framework-invariant file (raw or CRLF-normalised) is brought up to the
// template and reported updated.
func TestInitInvariantLegacyUpdated(t *testing.T) {
	legacy := legacyReadme(t)
	tmpl := mustReadTemplate(t, legacyReadmePath)
	variants := map[string][]byte{
		"raw":  legacy,
		"crlf": []byte(strings.ReplaceAll(string(legacy), "\n", "\r\n")),
	}
	for name, content := range variants {
		dir := t.TempDir()
		mustInit(t, dir, InitOptions{})
		p := filepath.Join(dir, filepath.FromSlash(legacyReadmePath))
		if err := os.WriteFile(p, content, 0o644); err != nil {
			t.Fatal(err)
		}
		res := mustInit(t, dir, InitOptions{})
		if !contains(res.Updated, legacyReadmePath) {
			t.Fatalf("%s: legacy copy not updated; updated=%v edited=%v", name, res.Updated, res.LocallyEdited)
		}
		if got, _ := os.ReadFile(p); string(got) != string(tmpl) {
			t.Fatalf("%s: file not brought up to the template", name)
		}
	}
}

// TestInitInvariantEditedKeptUnlessForce: an invariant file matching no
// legacy blob is kept and reported locally edited; Force overwrites it; a
// dry run writes nothing.
func TestInitInvariantEditedKeptUnlessForce(t *testing.T) {
	dir := t.TempDir()
	mustInit(t, dir, InitOptions{})
	p := filepath.Join(dir, filepath.FromSlash(legacyReadmePath))
	const edit = "my local edit\n"
	if err := os.WriteFile(p, []byte(edit), 0o644); err != nil {
		t.Fatal(err)
	}

	res := mustInit(t, dir, InitOptions{})
	if !contains(res.LocallyEdited, legacyReadmePath) || contains(res.Updated, legacyReadmePath) {
		t.Fatalf("edited invariant: edited=%v updated=%v", res.LocallyEdited, res.Updated)
	}
	if got, _ := os.ReadFile(p); string(got) != edit {
		t.Fatal("edited invariant file was modified without Force")
	}

	dry := mustInit(t, dir, InitOptions{Force: true, DryRun: true})
	if !contains(dry.Updated, legacyReadmePath) {
		t.Fatalf("dry-run Force should report the file updated: %v", dry.Updated)
	}
	if got, _ := os.ReadFile(p); string(got) != edit {
		t.Fatal("dry run wrote")
	}

	forced := mustInit(t, dir, InitOptions{Force: true})
	if !contains(forced.Updated, legacyReadmePath) {
		t.Fatalf("Force did not update: %v", forced.Updated)
	}
	if got, _ := os.ReadFile(p); string(got) != string(mustReadTemplate(t, legacyReadmePath)) {
		t.Fatal("Force did not restore the template")
	}
}

// TestInitDryRunWritesNothing.
func TestInitDryRunWritesNothing(t *testing.T) {
	dir := t.TempDir()
	res := mustInit(t, dir, InitOptions{DryRun: true, Workstreams: []string{"extra"}})
	if len(res.Created) == 0 {
		t.Fatal("dry run reported nothing to create")
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 0 {
		t.Fatalf("dry run wrote %d entries", len(entries))
	}
}

// TestInitClaudeTemplateOnlyOnFreshInstall: CLAUDE.template.md is written only
// when .anthill/ did not exist before the run.
func TestInitClaudeTemplateOnlyOnFreshInstall(t *testing.T) {
	dir := t.TempDir()
	mustInit(t, dir, InitOptions{})
	ct := filepath.Join(dir, "CLAUDE.template.md")
	if _, err := os.Stat(ct); err != nil {
		t.Fatalf("fresh install did not write CLAUDE.template.md: %v", err)
	}
	if err := os.Remove(ct); err != nil {
		t.Fatal(err)
	}
	res := mustInit(t, dir, InitOptions{})
	if _, err := os.Stat(ct); !os.IsNotExist(err) {
		t.Fatal("re-run resurrected CLAUDE.template.md")
	}
	if contains(res.Created, "CLAUDE.template.md") {
		t.Fatalf("re-run reported CLAUDE.template.md created: %v", res.Created)
	}
}

// TestInitWorkstreams: --workstream creates the directory and appends to
// the workstreams.md sweep-order once.
func TestInitWorkstreams(t *testing.T) {
	dir := t.TempDir()
	mustInit(t, dir, InitOptions{Workstreams: []string{"newstream"}})
	mustInit(t, dir, InitOptions{Workstreams: []string{"newstream"}})
	if _, err := os.Stat(filepath.Join(dir, ".anthill", "backlog", "newstream", ".gitkeep")); err != nil {
		t.Fatalf("workstream dir missing: %v", err)
	}
	so, err := os.ReadFile(filepath.Join(dir, ".anthill", "backlog", "workstreams.md"))
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(so), "newstream"); n != 1 { // sweep-order line only
		t.Fatalf("workstreams.md lists newstream %d times, want 1:\n%s", n, so)
	}
}

// TestFrameworkInvariantFilesAreValid guards the invariant allowlist: every
// path is a payload member and free of derivation markers.
func TestFrameworkInvariantFilesAreValid(t *testing.T) {
	payload, err := PayloadFiles()
	if err != nil {
		t.Fatal(err)
	}
	inPayload := map[string]bool{}
	for _, p := range payload {
		inPayload[p] = true
	}
	if n := len(FrameworkInvariantFiles()); n != 6 {
		t.Errorf("framework-invariant list has %d files, want 6", n)
	}
	for _, p := range FrameworkInvariantFiles() {
		if !inPayload[p] {
			t.Errorf("framework-invariant file %q is not a payload member", p)
			continue
		}
		if !IsFrameworkInvariant(p) {
			t.Errorf("IsFrameworkInvariant(%q) = false", p)
		}
		if !strings.HasPrefix(p, ".anthill/") {
			t.Errorf("%q is outside .anthill/", p)
		}
		data := mustReadTemplate(t, p)
		for _, m := range templateMarkers {
			if strings.Contains(string(data), m) {
				t.Errorf("framework-invariant file %q carries derivation marker %q", p, m)
			}
		}
	}
	if IsFrameworkInvariant(".anthill/framework.md") {
		t.Error("framework.md must not be invariant")
	}
}

// TestCheckInvariantFilesStates covers ok / missing / legacy / edited.
func TestCheckInvariantFilesStates(t *testing.T) {
	dir := t.TempDir()
	mustInit(t, dir, InitOptions{})
	state := func() map[string]InvariantState {
		rs, err := CheckInvariantFiles(dir)
		if err != nil {
			t.Fatal(err)
		}
		m := map[string]InvariantState{}
		for _, r := range rs {
			m[r.Path] = r.State
		}
		return m
	}
	if st := state()[legacyReadmePath]; st != InvariantOK {
		t.Fatalf("fresh state = %v, want ok", st)
	}
	p := filepath.Join(dir, filepath.FromSlash(legacyReadmePath))
	if err := os.WriteFile(p, legacyReadme(t), 0o644); err != nil {
		t.Fatal(err)
	}
	if st := state()[legacyReadmePath]; st != InvariantLegacy {
		t.Fatalf("legacy state = %v, want legacy", st)
	}
	if err := os.WriteFile(p, []byte("edited\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if st := state()[legacyReadmePath]; st != InvariantEdited {
		t.Fatalf("edited state = %v, want edited", st)
	}
	if err := os.Remove(p); err != nil {
		t.Fatal(err)
	}
	if st := state()[legacyReadmePath]; st != InvariantMissing {
		t.Fatalf("missing state = %v, want missing", st)
	}
}

// TestCheckSkillCopies: a directory under .claude/skills/ with an Anthill
// skill name is a legacy copy when a file matches a legacy blob, else another
// skill; the retired name sync is still an Anthill skill name (A6.2), so
// leftover sync copies are recognised.
func TestCheckSkillCopies(t *testing.T) {
	names, err := AnthillSkillNames()
	if err != nil {
		t.Fatal(err)
	}
	if !contains(names, "sync") {
		t.Errorf("AnthillSkillNames lacks the retired skill name sync: %v", names)
	}
	if !contains(names, "triage") {
		t.Fatalf("AnthillSkillNames lacks triage: %v", names)
	}
	dir := t.TempDir()
	other := filepath.Join(dir, ".claude", "skills", "triage")
	if err := os.MkdirAll(other, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(other, "SKILL.md"), []byte("my own skill\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	rs, err := CheckSkillCopies(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(rs) != 1 || rs[0].Name != "triage" || rs[0].State != SkillOther {
		t.Fatalf("CheckSkillCopies = %+v, want triage as other skill", rs)
	}
}
