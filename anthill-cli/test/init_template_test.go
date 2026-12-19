package e2e_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const readmeRel = ".anthill/README.md"

// legacyReadmeFixture is a pristine pre-0.16 copy of .anthill/README.md.
func legacyReadmeFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "internal", "bootstrap", "testdata", "legacy-anthill-README.md"))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// TestInitTemplateFreshManifest covers spec A6.1: a fresh install writes the
// template (no skills, no tools) and reports it in the --json manifest.
func TestInitTemplateFreshManifest(t *testing.T) {
	dir := newGitRepo(t)
	r := runInDir(t, dir, "--json", "init", "--key-prefix", "TST")
	wantExit(t, r, 0)
	obj := jsonObj(t, r.stdout)
	for _, k := range []string{"root", "dry_run", "created", "updated", "unchanged", "kept", "locally_edited", "gitignore", "workstreams"} {
		wantHasKey(t, obj, k)
	}
	wantListContains(t, obj, "created", ".anthill/backlog/workstreams.md")
	wantListContains(t, obj, "created", "CLAUDE.template.md")
	if obj["gitignore"] != "created" {
		t.Fatalf("gitignore = %v, want created", obj["gitignore"])
	}
	if obj["key_prefix"] != "TST" {
		t.Fatalf("key_prefix = %v, want TST", obj["key_prefix"])
	}
	if iw, _ := obj["installed_with"].(string); !strings.HasPrefix(iw, "anthill ") {
		t.Fatalf("installed_with = %q", iw)
	}
	for _, p := range []string{
		filepath.Join(dir, ".anthill", "README.md"),
		claudeTemplatePath(dir),
		filepath.Join(dir, ".gitignore"),
	} {
		wantFilePresent(t, p)
	}
	if fileExists(t, filepath.Join(dir, ".claude")) {
		t.Fatal("init wrote .claude/ (skills are not installed by init)")
	}
	if fileExists(t, filepath.Join(dir, "tools")) {
		t.Fatal("init wrote tools/")
	}
	wantContains(t, readAll(t, frameworkPath(dir)), "- **installed-with:** anthill ", "framework.md")
}

// TestInitTemplateHumanPointer: the closing output points at the plugin.
func TestInitTemplateHumanPointer(t *testing.T) {
	r := runInDir(t, newGitRepo(t), "init")
	wantExit(t, r, 0)
	wantContains(t, strings.ToLower(r.stdout+r.stderr), "plugin", "init output")
}

// TestInitTemplateIdempotent: re-running changes nothing on disk.
func TestInitTemplateIdempotent(t *testing.T) {
	dir := scaffoldFresh(t)
	before := snapshotTree(t, dir)
	r := runInDir(t, dir, "--json", "init")
	wantExit(t, r, 0)
	obj := jsonObj(t, r.stdout)
	if c := jsonStrings(obj["created"]); len(c) != 0 {
		t.Fatalf("re-run created: %v", c)
	}
	if u := jsonStrings(obj["updated"]); len(u) != 0 {
		t.Fatalf("re-run updated: %v", u)
	}
	if len(jsonStrings(obj["unchanged"])) == 0 {
		t.Fatal("re-run reported nothing unchanged")
	}
	if snapshotTree(t, dir) != before {
		t.Fatal("re-run changed the tree")
	}
}

// TestInitTemplateKeepsDerivedFile: a derived file is kept, even with --force.
func TestInitTemplateKeepsDerivedFile(t *testing.T) {
	dir := scaffoldFresh(t)
	p := filepath.Join(dir, ".anthill", "resources.md")
	writeRaw(t, p, "my resources\n")
	for _, args := range [][]string{{"--json", "init"}, {"--json", "init", "--force"}} {
		r := runInDir(t, dir, args...)
		wantExit(t, r, 0)
		wantListContains(t, jsonObj(t, r.stdout), "kept", ".anthill/resources.md")
		if got := readAll(t, p); got != "my resources\n" {
			t.Fatalf("%v modified a derived file: %q", args, got)
		}
	}
}

// TestInitTemplateInvariantLegacyUpdated: a pristine legacy copy of an
// invariant file is updated to the template.
func TestInitTemplateInvariantLegacyUpdated(t *testing.T) {
	dir := scaffoldFresh(t)
	p := filepath.Join(dir, filepath.FromSlash(readmeRel))
	tmpl := readAll(t, p)
	legacy := legacyReadmeFixture(t)
	if legacy == tmpl {
		t.Fatal("precondition: legacy fixture equals the template")
	}
	writeRaw(t, p, legacy)
	r := runInDir(t, dir, "--json", "init")
	wantExit(t, r, 0)
	wantListContains(t, jsonObj(t, r.stdout), "updated", readmeRel)
	if got := readAll(t, p); got != tmpl {
		t.Fatal("legacy invariant file not brought up to the template")
	}
}

// TestInitTemplateInvariantEditedKeptUnlessForce: an edited invariant file is
// kept and reported (exit 0); --force overwrites it.
func TestInitTemplateInvariantEditedKeptUnlessForce(t *testing.T) {
	dir := scaffoldFresh(t)
	p := filepath.Join(dir, filepath.FromSlash(readmeRel))
	tmpl := readAll(t, p)
	writeRaw(t, p, "my edit\n")

	r := runInDir(t, dir, "--json", "init")
	wantExit(t, r, 0)
	wantListContains(t, jsonObj(t, r.stdout), "locally_edited", readmeRel)
	if got := readAll(t, p); got != "my edit\n" {
		t.Fatalf("edited invariant file modified: %q", got)
	}

	r = runInDir(t, dir, "--json", "init", "--force")
	wantExit(t, r, 0)
	wantListContains(t, jsonObj(t, r.stdout), "updated", readmeRel)
	if got := readAll(t, p); got != tmpl {
		t.Fatal("--force did not restore the template")
	}
}

// TestInitTemplateDryRun writes nothing.
func TestInitTemplateDryRun(t *testing.T) {
	dir := newGitRepo(t)
	before := snapshotTree(t, dir)
	r := runInDir(t, dir, "--json", "init", "--dry-run")
	wantExit(t, r, 0)
	obj := jsonObj(t, r.stdout)
	if obj["dry_run"] != true {
		t.Fatalf("dry_run = %v", obj["dry_run"])
	}
	wantListContains(t, obj, "created", ".anthill/README.md")
	if snapshotTree(t, dir) != before {
		t.Fatal("--dry-run modified the tree")
	}
}

// TestInitTemplateGitignoreOldMarkerReplaced: the block between the earlier
// scaffold markers is replaced in place; the project's own rules survive.
func TestInitTemplateGitignoreOldMarkerReplaced(t *testing.T) {
	dir := newGitRepo(t)
	gi := filepath.Join(dir, ".gitignore")
	writeRaw(t, gi, "/node_modules\n# >>> anthill scaffold (framework ignore rules) >>>\nSTALE-RULE\n# <<< anthill scaffold <<<\n*.log\n")
	r := runInDir(t, dir, "--json", "init")
	wantExit(t, r, 0)
	if jsonObj(t, r.stdout)["gitignore"] != "updated" {
		t.Fatalf("gitignore outcome = %v, want updated", jsonObj(t, r.stdout)["gitignore"])
	}
	got := readAll(t, gi)
	if strings.Contains(got, "STALE-RULE") || strings.Contains(got, "anthill scaffold") {
		t.Fatalf("old block not replaced:\n%s", got)
	}
	for _, want := range []string{"/node_modules", "*.log", "# >>> anthill (framework ignore rules) >>>", ".DS_Store"} {
		wantContains(t, got, want, ".gitignore")
	}
	before := snapshotTree(t, dir)
	wantExit(t, runInDir(t, dir, "init"), 0)
	if snapshotTree(t, dir) != before {
		t.Fatal("second init changed the tree")
	}
}

// TestInitTemplateAppendsExistingGitignore: an existing .gitignore gets the
// block appended, its own rules preserved.
func TestInitTemplateAppendsExistingGitignore(t *testing.T) {
	dir := newGitRepo(t)
	writeRaw(t, filepath.Join(dir, ".gitignore"), "/node_modules\n*.log\n")
	wantExit(t, runInDir(t, dir, "init"), 0)
	gi := readAll(t, filepath.Join(dir, ".gitignore"))
	if !strings.Contains(gi, "/node_modules") || !strings.Contains(gi, "*.log") || !strings.Contains(gi, ".DS_Store") {
		t.Fatalf(".gitignore not merged:\n%s", gi)
	}
}

// TestInitTemplateOutsideGit: .gitignore is skipped with a note; exit 0.
func TestInitTemplateOutsideGit(t *testing.T) {
	dir := t.TempDir()
	r := runInDir(t, dir, "--json", "init")
	wantExit(t, r, 0)
	if jsonObj(t, r.stdout)["gitignore"] != "skipped" {
		t.Fatalf("gitignore = %v, want skipped", jsonObj(t, r.stdout)["gitignore"])
	}
	if fileExists(t, filepath.Join(dir, ".gitignore")) {
		t.Fatal(".gitignore written outside a git repo")
	}
	wantFilePresent(t, filepath.Join(dir, ".anthill", "README.md"))
}

// TestInitTemplateClaudeTemplateOnlyFresh: CLAUDE.template.md is written only
// when .anthill/ did not exist.
func TestInitTemplateClaudeTemplateOnlyFresh(t *testing.T) {
	dir := scaffoldFresh(t)
	wantFilePresent(t, claudeTemplatePath(dir))
	if err := os.Remove(claudeTemplatePath(dir)); err != nil {
		t.Fatal(err)
	}
	wantExit(t, runInDir(t, dir, "init"), 0)
	if fileExists(t, claudeTemplatePath(dir)) {
		t.Fatal("re-run resurrected CLAUDE.template.md")
	}
}

// TestInitTemplateInvalidPrefixExit2.
func TestInitTemplateInvalidPrefixExit2(t *testing.T) {
	dir := newGitRepo(t)
	wantExit(t, runInDir(t, dir, "init", "--key-prefix", "X"), 2)
	wantExit(t, runInDir(t, dir, "init", "--key-prefix", "TOOLONGPREFIX"), 2)
	wantExit(t, runInDir(t, dir, "init", "--workstream", "bad/name"), 2)
}

// TestRetiredStubsExit2: scaffold and sync are hidden and exit 2 with a
// pointer to the replacement.
func TestRetiredStubsExit2(t *testing.T) {
	dir := newGitRepo(t)
	r := runInDir(t, dir, "scaffold")
	wantExit(t, r, 2)
	wantContains(t, r.stderr, "anthill init", "scaffold stderr")
	r = runInDir(t, dir, "sync")
	wantExit(t, r, 2)
	wantContains(t, r.stderr, "anthill migrate", "sync stderr")
	if entries, _ := os.ReadDir(dir); len(entries) != 1 { // only .git
		t.Fatalf("retired stubs wrote files: %v", entries)
	}
	help := run(t, "--help")
	if strings.Contains(help.stdout, "scaffold") || strings.Contains(help.stdout, "\n  sync") {
		t.Fatalf("retired commands are listed in help:\n%s", help.stdout)
	}
}

// ---- local helpers -----------------------------------------------------------

// snapshotTree returns a stable fingerprint of every file under root (excluding
// .git), so a test can assert a command left the tree unchanged.
func snapshotTree(t *testing.T, root string) string {
	t.Helper()
	var b strings.Builder
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		if rel == ".git" || strings.HasPrefix(rel, ".git"+string(os.PathSeparator)) {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if info.IsDir() {
			b.WriteString("D:" + filepath.ToSlash(rel) + "\n")
			return nil
		}
		data, rerr := os.ReadFile(path)
		if rerr != nil {
			return rerr
		}
		b.WriteString("F:" + filepath.ToSlash(rel) + ":" + string(data) + "\n")
		return nil
	})
	if err != nil {
		t.Fatalf("walk %s: %v", root, err)
	}
	return b.String()
}
