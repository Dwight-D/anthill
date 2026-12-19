package e2e_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestDoctorCleanScaffoldHealthy covers `anthill doctor` on a clean init
// (spec §4.4): healthy, exit 0, --json { ok:true, checks:[...] } with BOTH
// Section A (install integrity) and Section B (runtime data integrity) present.
func TestDoctorCleanScaffoldHealthy(t *testing.T) {
	dir := scaffoldFresh(t)

	r := runIn(t, dir, "--json", "doctor")
	wantExit(t, r, 0)
	obj := jsonObj(t, r.stdout)
	if obj["ok"] != true {
		t.Fatalf("clean scaffold doctor ok = %v, want true\n%s", obj["ok"], r.stdout)
	}
	checks := doctorChecks(t, r.stdout)
	if !hasSection(checks, "A") {
		t.Fatalf("no check labeled Section A\n%s", r.stdout)
	}
	if !hasSection(checks, "B") {
		t.Fatalf("no check labeled Section B\n%s", r.stdout)
	}
}

// TestDoctorEditedInvariantFileInfo covers invariant-files (spec A6.4): a
// locally edited framework-invariant file is informational, exit 0 even under
// --strict, and the check names the file.
func TestDoctorEditedInvariantFileInfo(t *testing.T) {
	dir := scaffoldFresh(t)
	appendJunk(t, filepath.Join(dir, ".anthill", "README.md"), "LOCAL EDIT")

	for _, args := range [][]string{{"--json", "doctor"}, {"--json", "doctor", "--strict"}} {
		r := runIn(t, dir, args...)
		// --strict still fails on un-derived placeholders; isolate the check itself.
		checks := doctorChecks(t, r.stdout)
		c, found := findMentioning(checks, "invariant")
		if !found {
			t.Fatalf("no invariant-files check reported\n%s", r.stdout)
		}
		if !strings.Contains(checkText(c), ".anthill/readme.md") {
			t.Fatalf("invariant-files check does not name the edited file: %v", c)
		}
		if sev, _ := c["severity"].(string); sev != "" && sev != "info" {
			t.Fatalf("edited invariant file severity = %q, want info", sev)
		}
	}
	wantExit(t, runIn(t, dir, "doctor"), 0)
}

// TestDoctorLegacyInvariantFileStrict covers invariant-files: a pristine legacy
// copy is a strict finding ("run anthill init"): plain doctor exits 0,
// --strict exits 3.
func TestDoctorLegacyInvariantFileStrict(t *testing.T) {
	dir := scaffoldFresh(t)
	writeRaw(t, filepath.Join(dir, ".anthill", "README.md"), legacyReadmeFixture(t))

	wantExit(t, runIn(t, dir, "doctor"), 0)
	r := runIn(t, dir, "--json", "doctor", "--strict")
	wantExit(t, r, 3)
	c, found := findFailingMentioning(doctorChecks(t, r.stdout), "anthill init")
	if !found {
		t.Fatalf("no failing check pointing at `anthill init`\n%s", r.stdout)
	}
	if !strings.Contains(checkText(c), "invariant") {
		t.Fatalf("failing check is not invariant-files: %v", c)
	}
}

// TestDoctorMissingInvariantFileStrict: a missing invariant file is a strict
// finding.
func TestDoctorMissingInvariantFileStrict(t *testing.T) {
	dir := scaffoldFresh(t)
	if err := os.Remove(filepath.Join(dir, ".anthill", "dispatch", "README.md")); err != nil {
		t.Fatal(err)
	}
	wantExit(t, runIn(t, dir, "doctor"), 0)
	wantExit(t, runIn(t, dir, "doctor", "--strict"), 3)
}

// TestDoctorSkillsPluginMode covers the skills check without a manifest: a
// clean install reports it ok; a project skill that uses an Anthill name but
// is not a legacy copy is informational (exit 0).
func TestDoctorSkillsPluginMode(t *testing.T) {
	dir := scaffoldFresh(t)
	r := runIn(t, dir, "--json", "doctor")
	wantExit(t, r, 0)
	c, found := findMentioning(doctorChecks(t, r.stdout), "skills")
	if !found {
		t.Fatalf("no skills check reported\n%s", r.stdout)
	}
	if ok, _ := c["ok"].(bool); !ok {
		t.Fatalf("skills check not ok on a clean install: %v", c)
	}

	if err := os.MkdirAll(filepath.Dir(skillPath(dir, "triage")), 0o755); err != nil {
		t.Fatal(err)
	}
	writeRaw(t, skillPath(dir, "triage"), "my own triage skill\n")
	wantExit(t, runIn(t, dir, "doctor"), 0)
	wantExit(t, runIn(t, dir, "doctor", "--strict"), 3) // placeholders only; see derivation test
}

// TestDoctorNoSyncStatus: there is no synced-through machinery to check.
func TestDoctorNoSyncStatus(t *testing.T) {
	dir := scaffoldFresh(t)
	r := runIn(t, dir, "--json", "doctor")
	if c, found := findMentioning(doctorChecks(t, r.stdout), "sync-status"); found {
		t.Fatalf("doctor still reports sync-status: %v", c)
	}
}

// TestDoctorDerivationPlaceholders covers derivation-status (spec §4.4 Section
// A): a fresh scaffold still holds template placeholders. Plain doctor may pass
// (informational), but doctor --strict exits 3 on remaining placeholders.
func TestDoctorDerivationPlaceholders(t *testing.T) {
	dir := scaffoldFresh(t)

	// Plain: placeholders are informational, not a hard failure.
	wantExit(t, runIn(t, dir, "doctor"), 0)

	// Strict: remaining placeholders are a failure.
	r := runIn(t, dir, "--json", "doctor", "--strict")
	wantExit(t, r, 3)
	checks := doctorChecks(t, r.stdout)
	if !anyFailingMentioning(checks, "deriv", "placeholder", "template") {
		t.Fatalf("no failing derivation-status check under --strict\n%s", r.stdout)
	}
}

// anyFailingMentioning reports whether some ok==false check mentions any of subs.
func anyFailingMentioning(checks []map[string]any, subs ...string) bool {
	for _, sub := range subs {
		if _, ok := findFailingMentioning(checks, sub); ok {
			return true
		}
	}
	return false
}
