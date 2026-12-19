package e2e_test

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Tests for `anthill migrate` (spec A6.3) on the legacy-install fixture
// (testdata/legacy-install, the c15b186 payload with dot- names).

func mgToolPath(root, name string) string { return filepath.Join(root, "tools", name) }

func TestMigrateWithoutAnthillDirExit4(t *testing.T) {
	dir := newGitRepo(t)
	wantExit(t, runIn(t, dir, "migrate"), 4)
}

func TestMigrateLegacyFixture(t *testing.T) {
	dir := legacyInstall(t)
	claudeBefore := readAll(t, filepath.Join(dir, "CLAUDE.md"))

	r := runIn(t, dir, "migrate")
	wantExit(t, r, 0)

	// Skills and tools removed.
	for _, s := range []string{"triage", "sync", "supervisor", "dispatch"} {
		wantFileGone(t, skillPath(dir, s))
	}
	wantFileGone(t, mgToolPath(dir, "filelock.sh"))
	wantFileGone(t, mgToolPath(dir, "supervise.sh"))
	wantFileGone(t, mgToolPath(dir, "supervise.ps1"))
	if _, err := os.Stat(filepath.Join(dir, "tools")); err == nil {
		t.Fatalf("empty tools/ not removed")
	}
	wantFileGone(t, skManifestPath(dir))

	// framework.md converted.
	fw := readAll(t, frameworkPath(dir))
	if regexp.MustCompile(`(?m)^- \*\*synced-through`).MatchString(fw) {
		t.Fatalf("framework.md still holds a synced-through bullet:\n%s", fw)
	}
	wantContains(t, fw, "**installed-with:**", "framework.md")
	wantContains(t, fw, "**skills:** plugin", "framework.md")

	// References listed, never edited.
	for _, ref := range []string{"CLAUDE.md:3", "CLAUDE.md:4", "CLAUDE.md:5", "CLAUDE.md:6"} {
		wantContains(t, r.stdout, ref, "migrate output")
	}
	if strings.Contains(r.stdout, "CLAUDE.md:7") {
		t.Fatalf("line without a reference listed:\n%s", r.stdout)
	}
	if readAll(t, filepath.Join(dir, "CLAUDE.md")) != claudeBefore {
		t.Fatalf("migrate edited CLAUDE.md")
	}
}

func TestMigrateIdempotent(t *testing.T) {
	dir := legacyInstall(t)
	wantExit(t, runIn(t, dir, "migrate"), 0)
	fw := readAll(t, frameworkPath(dir))

	wantExit(t, runIn(t, dir, "migrate"), 0)
	if readAll(t, frameworkPath(dir)) != fw {
		t.Fatalf("second migrate changed framework.md")
	}
	wantFileGone(t, skillPath(dir, "triage"))
}

func TestMigrateKeepsEditedExit5(t *testing.T) {
	dir := legacyInstall(t)
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")
	appendJunk(t, mgToolPath(dir, "filelock.sh"), "# LOCAL EDIT")

	r := runIn(t, dir, "migrate")
	wantExit(t, r, 5)
	wantFilePresent(t, skillPath(dir, "triage"))
	wantFilePresent(t, mgToolPath(dir, "filelock.sh"))
	// pristine ones are gone.
	wantFileGone(t, skillPath(dir, "supervisor"))
	wantFileGone(t, mgToolPath(dir, "supervise.sh"))
	wantContains(t, r.stdout, "triage", "migrate output")
	wantContains(t, r.stdout, "filelock.sh", "migrate output")
}

func TestMigrateKeepSkills(t *testing.T) {
	dir := legacyInstall(t)
	r := runIn(t, dir, "migrate", "--keep-skills")
	wantExit(t, r, 0)

	wantFilePresent(t, skManifestPath(dir))
	wantFilePresent(t, skillPath(dir, "triage"))
	sup := readAll(t, skillPath(dir, "supervisor"))
	if strings.Contains(sup, "anthill:dispatch") {
		t.Fatalf("kept skill is not re-rendered")
	}
	// tools still removed.
	wantFileGone(t, mgToolPath(dir, "filelock.sh"))
	wantContains(t, readAll(t, frameworkPath(dir)), "**skills:** project copy", "framework.md")
}

func TestMigrateRepoWithManifestKeepsAndRerenders(t *testing.T) {
	dir := legacyInstall(t)
	wantExit(t, runIn(t, dir, "skills", "install"), 0)
	want := readAll(t, skillPath(dir, "triage"))

	// An older manifest-pristine copy of triage.
	old := []byte("older rendering of triage\n")
	writeRaw(t, skillPath(dir, "triage"), string(old))
	m := skReadManifest(t, dir)
	m.Files[".claude/skills/triage/SKILL.md"] = skSHA(old)
	writeManifest(t, dir, m)

	wantExit(t, runIn(t, dir, "migrate"), 0)
	wantFilePresent(t, skManifestPath(dir))
	wantFilePresent(t, skillPath(dir, "supervisor"))
	if got := readAll(t, skillPath(dir, "triage")); got != want {
		t.Fatalf("copy not re-rendered:\n%s", got)
	}
}

func writeManifest(t *testing.T, dir string, m skManifest) {
	t.Helper()
	var b strings.Builder
	b.WriteString("{\"version\": \"" + m.Version + "\", \"files\": {")
	first := true
	for p, h := range m.Files {
		if !first {
			b.WriteString(",")
		}
		first = false
		b.WriteString("\"" + p + "\": \"" + h + "\"")
	}
	b.WriteString("}}\n")
	writeRaw(t, skManifestPath(dir), b.String())
}

func TestMigrateDryRunWritesNothing(t *testing.T) {
	dir := legacyInstall(t)
	fw := readAll(t, frameworkPath(dir))
	wantExit(t, runIn(t, dir, "migrate", "--dry-run"), 0)
	wantFilePresent(t, skillPath(dir, "triage"))
	wantFilePresent(t, mgToolPath(dir, "filelock.sh"))
	if readAll(t, frameworkPath(dir)) != fw {
		t.Fatalf("dry-run changed framework.md")
	}
}
