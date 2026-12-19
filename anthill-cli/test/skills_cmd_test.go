package e2e_test

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Tests for `anthill skills install|remove|list` and `init --skills`
// (spec docs/specs/monorepo-plugin-install.md A6.1, A6.2).

func skSHA(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

func skManifestPath(root string) string { return filepath.Join(root, ".anthill", "skills.json") }

type skManifest struct {
	Version string            `json:"version"`
	Files   map[string]string `json:"files"`
}

func skReadManifest(t *testing.T, root string) skManifest {
	t.Helper()
	var m skManifest
	if err := json.Unmarshal([]byte(readAll(t, skManifestPath(root))), &m); err != nil {
		t.Fatalf("decode manifest: %v", err)
	}
	return m
}

func skCopyTree(t *testing.T, src, dst string) {
	t.Helper()
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		if rel == "." {
			return nil
		}
		// dot- prefixed path segments map to dotted names.
		segs := strings.Split(filepath.ToSlash(rel), "/")
		for i, s := range segs {
			if strings.HasPrefix(s, "dot-") {
				segs[i] = "." + strings.TrimPrefix(s, "dot-")
			}
		}
		out := filepath.Join(dst, filepath.Join(segs...))
		if d.IsDir() {
			return os.MkdirAll(out, 0o755)
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
			return err
		}
		return os.WriteFile(out, data, 0o644)
	})
	if err != nil {
		t.Fatalf("copy %s: %v", src, err)
	}
}

// legacyInstall returns a git repo holding the pre-0.16 install fixture.
func legacyInstall(t *testing.T) string {
	t.Helper()
	dir := newGitRepo(t)
	skCopyTree(t, filepath.Join("testdata", "legacy-install"), dir)
	return dir
}

func skInstalled(t *testing.T) string {
	t.Helper()
	dir := scaffoldFresh(t)
	wantExit(t, runIn(t, dir, "skills", "install"), 0)
	return dir
}

func TestSkillsInstallFresh(t *testing.T) {
	dir := scaffoldFresh(t)
	r := runIn(t, dir, "skills", "install")
	wantExit(t, r, 0)

	for _, s := range []string{"triage", "supervisor", "dispatch", "dispatch-receive", "delegate"} {
		wantFilePresent(t, skillPath(dir, s))
	}
	// plugin-only skills are not installed.
	wantFileGone(t, skillPath(dir, "explore"))
	wantFileGone(t, skillPath(dir, "worker-explore"))

	// Rendered: no plugin-qualified token of an installed skill remains.
	sup := readAll(t, skillPath(dir, "supervisor"))
	if strings.Contains(sup, "anthill:dispatch") || strings.Contains(sup, "anthill:submit") {
		t.Fatalf("rendered supervisor still holds plugin-qualified installed-skill tokens")
	}
	del := readAll(t, skillPath(dir, "delegate"))
	wantContains(t, del, "anthill:task-loop", "rendered delegate skill (workflow token untouched)")

	// Manifest.
	m := skReadManifest(t, dir)
	if m.Version == "" {
		t.Fatalf("manifest version empty")
	}
	rel := ".claude/skills/triage/SKILL.md"
	if got := m.Files[rel]; got != skSHA([]byte(readAll(t, skillPath(dir, "triage")))) {
		t.Fatalf("manifest hash of %s = %q, want sha256 of the file", rel, got)
	}
	for p := range m.Files {
		if strings.Contains(p, "explore") {
			t.Fatalf("manifest lists plugin-only skill file %s", p)
		}
	}

	// framework.md stamp.
	wantContains(t, readAll(t, frameworkPath(dir)), "**skills:** project copy", "framework.md")
}

func TestSkillsInstallJSON(t *testing.T) {
	dir := scaffoldFresh(t)
	r := runIn(t, dir, "--json", "skills", "install")
	wantExit(t, r, 0)
	obj := jsonObj(t, r.stdout)
	inst, ok := obj["install"].(map[string]any)
	if !ok {
		t.Fatalf("no install object: %s", r.stdout)
	}
	if w := jsonStrings(inst["written"]); len(w) == 0 {
		t.Fatalf("install.written empty on fresh install: %s", r.stdout)
	}
}

func TestSkillsInstallIdempotent(t *testing.T) {
	dir := skInstalled(t)
	before := readAll(t, skillPath(dir, "triage"))
	mBefore := readAll(t, skManifestPath(dir))

	r := runIn(t, dir, "--json", "skills", "install")
	wantExit(t, r, 0)
	inst := jsonObj(t, r.stdout)["install"].(map[string]any)
	if w := jsonStrings(inst["written"]); len(w) != 0 {
		t.Fatalf("second install wrote files: %v", w)
	}
	if readAll(t, skillPath(dir, "triage")) != before {
		t.Fatalf("second install changed triage skill")
	}
	if readAll(t, skManifestPath(dir)) != mBefore {
		t.Fatalf("second install changed the manifest")
	}
}

func TestSkillsInstallUpgradesManifestPristineCopy(t *testing.T) {
	dir := skInstalled(t)
	want := readAll(t, skillPath(dir, "triage"))

	// An older rendering: content differs from the current one but its hash is
	// the one the manifest records.
	old := []byte("older rendering of triage\n")
	writeRaw(t, skillPath(dir, "triage"), string(old))
	m := skReadManifest(t, dir)
	m.Files[".claude/skills/triage/SKILL.md"] = skSHA(old)
	b, _ := json.Marshal(m)
	writeRaw(t, skManifestPath(dir), string(b))

	wantExit(t, runIn(t, dir, "skills", "install"), 0)
	if got := readAll(t, skillPath(dir, "triage")); got != want {
		t.Fatalf("manifest-pristine copy not upgraded:\n%s", got)
	}
}

func TestSkillsInstallRefusesEditedSkill(t *testing.T) {
	dir := skInstalled(t)
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")
	edited := readAll(t, skillPath(dir, "triage"))
	// A different skill is missing and must still be restored.
	if err := os.Remove(skillPath(dir, "delegate")); err != nil {
		t.Fatal(err)
	}

	r := runIn(t, dir, "--json", "skills", "install")
	wantExit(t, r, 5)
	inst := jsonObj(t, r.stdout)["install"].(map[string]any)
	if !listContains(jsonStrings(inst["refused"]), "triage") {
		t.Fatalf("triage not listed as refused: %s", r.stdout)
	}
	if readAll(t, skillPath(dir, "triage")) != edited {
		t.Fatalf("edited skill was overwritten")
	}
	wantFilePresent(t, skillPath(dir, "delegate"))
}

func TestSkillsInstallForceOverwritesEdited(t *testing.T) {
	dir := skInstalled(t)
	want := readAll(t, skillPath(dir, "triage"))
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")

	wantExit(t, runIn(t, dir, "skills", "install", "--force"), 0)
	if readAll(t, skillPath(dir, "triage")) != want {
		t.Fatalf("--force did not restore the rendered skill")
	}
}

func TestSkillsInstallDryRunWritesNothing(t *testing.T) {
	dir := scaffoldFresh(t)
	wantExit(t, runIn(t, dir, "skills", "install", "--dry-run"), 0)
	wantFileGone(t, skillPath(dir, "triage"))
	wantFileGone(t, skManifestPath(dir))
}

func TestSkillsInstallOverwritesPristineLegacyCopy(t *testing.T) {
	dir := legacyInstall(t)
	wantExit(t, runIn(t, dir, "skills", "install"), 0)
	wantFilePresent(t, skManifestPath(dir))
	wantFilePresent(t, skillPath(dir, "triage"))
}

func TestSkillsRemovePristine(t *testing.T) {
	dir := skInstalled(t)
	r := runIn(t, dir, "skills", "remove")
	wantExit(t, r, 0)
	wantFileGone(t, skillPath(dir, "triage"))
	wantFileGone(t, skManifestPath(dir))
	if _, err := os.Stat(filepath.Join(dir, ".claude", "skills")); err == nil {
		t.Fatalf(".claude/skills not removed once empty")
	}
	wantContains(t, readAll(t, frameworkPath(dir)), "**skills:** plugin", "framework.md")
}

func TestSkillsRemoveKeepsEditedExit5(t *testing.T) {
	dir := skInstalled(t)
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")

	r := runIn(t, dir, "--json", "skills", "remove")
	wantExit(t, r, 5)
	wantFilePresent(t, skillPath(dir, "triage"))
	wantFileGone(t, skillPath(dir, "delegate"))
	rem := jsonObj(t, r.stdout)["remove"].(map[string]any)
	if !listContains(jsonStrings(rem["kept"]), "triage") {
		t.Fatalf("triage not listed as kept: %s", r.stdout)
	}
}

func TestSkillsRemoveLegacySyncCopy(t *testing.T) {
	dir := legacyInstall(t)
	wantFilePresent(t, skillPath(dir, "sync"))
	wantExit(t, runIn(t, dir, "skills", "remove"), 0)
	wantFileGone(t, skillPath(dir, "sync"))
	wantFileGone(t, skillPath(dir, "triage"))
}

func TestSkillsRemoveDryRun(t *testing.T) {
	dir := skInstalled(t)
	wantExit(t, runIn(t, dir, "skills", "remove", "--dry-run"), 0)
	wantFilePresent(t, skillPath(dir, "triage"))
	wantFilePresent(t, skManifestPath(dir))
}

func skListRows(t *testing.T, dir string) map[string]map[string]any {
	t.Helper()
	r := runIn(t, dir, "--json", "skills", "list")
	wantExit(t, r, 0)
	raw, ok := jsonObj(t, r.stdout)["skills"].([]any)
	if !ok {
		t.Fatalf("no skills array: %s", r.stdout)
	}
	rows := map[string]map[string]any{}
	for _, e := range raw {
		m := e.(map[string]any)
		rows[m["name"].(string)], _ = m, true
	}
	return rows
}

func TestSkillsList(t *testing.T) {
	dir := scaffoldFresh(t)
	rows := skListRows(t, dir)
	for _, n := range []string{"triage", "explore"} {
		if rows[n] == nil {
			t.Fatalf("no row for %s", n)
		}
	}
	if rows["triage"]["state"] != "plugin" {
		t.Fatalf("fresh state = %v, want plugin", rows["triage"]["state"])
	}
	if rows["explore"]["mode"] != "plugin-only" || rows["triage"]["mode"] != "project" {
		t.Fatalf("modes wrong: %v %v", rows["explore"], rows["triage"])
	}

	wantExit(t, runIn(t, dir, "skills", "install"), 0)
	if st := skListRows(t, dir)["triage"]["state"]; st != "project copy" {
		t.Fatalf("after install state = %v, want project copy", st)
	}
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")
	if st := skListRows(t, dir)["triage"]["state"]; st != "project copy, edited" {
		t.Fatalf("after edit state = %v, want project copy, edited", st)
	}
}

func TestSkillsListLegacyAndOther(t *testing.T) {
	dir := legacyInstall(t)
	if st := skListRows(t, dir)["triage"]["state"]; st != "legacy copy" {
		t.Fatalf("legacy state = %v, want legacy copy", st)
	}
	dir2 := scaffoldFresh(t)
	if err := os.MkdirAll(filepath.Dir(skillPath(dir2, "triage")), 0o755); err != nil {
		t.Fatal(err)
	}
	writeRaw(t, skillPath(dir2, "triage"), "my own triage skill\n")
	if st := skListRows(t, dir2)["triage"]["state"]; st != "other skill with this name" {
		t.Fatalf("foreign state = %v", st)
	}
}

func TestInitSkillsFlag(t *testing.T) {
	dir := newGitRepo(t)
	wantExit(t, runInDir(t, dir, "init", "--skills"), 0)
	wantFilePresent(t, skillPath(dir, "triage"))
	wantFilePresent(t, skManifestPath(dir))

	plain := newGitRepo(t)
	wantExit(t, runInDir(t, plain, "init"), 0)
	wantFileGone(t, skillPath(plain, "triage"))
	wantFileGone(t, skManifestPath(plain))
}

func TestInitSkillsRefusalExit5(t *testing.T) {
	dir := skInstalled(t)
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")
	wantExit(t, runInDir(t, dir, "init", "--skills"), 5)
}
