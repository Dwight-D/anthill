package e2e_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Doctor checks skills, skills-version, plugin, legacy-tools (spec A6.4).

func dsCheck(t *testing.T, r result, name string) map[string]any {
	t.Helper()
	for _, c := range doctorChecks(t, r.stdout) {
		if c["name"] == name {
			return c
		}
	}
	t.Fatalf("no %q check in doctor output\n%s", name, r.stdout)
	return nil
}

func dsOK(c map[string]any) bool { ok, _ := c["ok"].(bool); return ok }

func dsCLIVersion(t *testing.T) string {
	t.Helper()
	r := run(t, "--json", "version")
	wantExit(t, r, 0)
	v, _ := jsonObj(t, r.stdout)["version"].(string)
	if v == "" {
		t.Fatalf("no version: %s", r.stdout)
	}
	return v
}

func dsPluginsFile(t *testing.T, plugins map[string][]map[string]string) string {
	t.Helper()
	cfg := t.TempDir()
	if err := os.MkdirAll(filepath.Join(cfg, "plugins"), 0o755); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(map[string]any{"version": 2, "plugins": plugins})
	writeRaw(t, filepath.Join(cfg, "plugins", "installed_plugins.json"), string(b))
	return cfg
}

func TestDoctorSkillsManifestHealthy(t *testing.T) {
	dir := skInstalled(t)
	r := runIn(t, dir, "--json", "doctor")
	wantExit(t, r, 0)
	if c := dsCheck(t, r, "skills"); !dsOK(c) {
		t.Fatalf("skills check not ok with a matching manifest: %v", c)
	}
	if c := dsCheck(t, r, "skills-version"); !dsOK(c) {
		t.Fatalf("skills-version not ok: %v", c)
	}
}

func TestDoctorSkillsManifestEditedIsHard(t *testing.T) {
	dir := skInstalled(t)
	appendJunk(t, skillPath(dir, "triage"), "LOCAL EDIT")
	r := runIn(t, dir, "--json", "doctor")
	wantExit(t, r, 3)
	c := dsCheck(t, r, "skills")
	if dsOK(c) || !strings.Contains(checkText(c), "triage") {
		t.Fatalf("skills check should fail naming triage: %v", c)
	}
}

func TestDoctorSkillsManifestMissingFileIsHard(t *testing.T) {
	dir := skInstalled(t)
	if err := os.Remove(skillPath(dir, "triage")); err != nil {
		t.Fatal(err)
	}
	wantExit(t, runIn(t, dir, "doctor"), 3)
}

func TestDoctorSkillsVersionSkewInfo(t *testing.T) {
	dir := skInstalled(t)
	m := skReadManifest(t, dir)
	m.Version = "0.0.1"
	writeManifest(t, dir, m)
	r := runIn(t, dir, "--json", "doctor", "--strict")
	c := dsCheck(t, r, "skills-version")
	if dsOK(c) {
		t.Fatalf("skills-version ok despite version skew: %v", c)
	}
	// info only: a plain doctor exits 0.
	wantExit(t, runIn(t, dir, "doctor"), 0)
}

func TestDoctorLegacySkillsStrictMigrate(t *testing.T) {
	dir := legacyInstall(t)
	wantExit(t, runIn(t, dir, "doctor"), 0)
	r := runIn(t, dir, "--json", "doctor", "--strict")
	wantExit(t, r, 3)
	c := dsCheck(t, r, "skills")
	if dsOK(c) || !strings.Contains(checkText(c), "anthill migrate") {
		t.Fatalf("skills check should point at `anthill migrate`: %v", c)
	}
}

func TestDoctorLegacyToolsInfo(t *testing.T) {
	dir := legacyInstall(t)
	r := runIn(t, dir, "--json", "doctor")
	c := dsCheck(t, r, "legacy-tools")
	if dsOK(c) || !strings.Contains(checkText(c), "filelock.sh") {
		t.Fatalf("legacy-tools should flag tools/filelock.sh: %v", c)
	}
	clean := scaffoldFresh(t)
	if c := dsCheck(t, runIn(t, clean, "--json", "doctor"), "legacy-tools"); !dsOK(c) {
		t.Fatalf("legacy-tools not ok on a clean install: %v", c)
	}
}

func TestDoctorPluginRecords(t *testing.T) {
	dir := scaffoldFresh(t)
	cur := dsCLIVersion(t)

	// Matching version: ok, reports scope and version.
	cfg := dsPluginsFile(t, map[string][]map[string]string{
		"anthill@anthill": {{"scope": "user", "version": cur}},
	})
	r := runEnv(t, dir, []string{"CLAUDE_CONFIG_DIR=" + cfg}, "--json", "doctor")
	wantExit(t, r, 0)
	c := dsCheck(t, r, "plugin")
	if !dsOK(c) {
		t.Fatalf("plugin check not ok on matching version: %v", c)
	}
	text := checkText(c)
	if !strings.Contains(text, "user") || !strings.Contains(text, cur) {
		t.Fatalf("plugin check lacks scope/version: %v", c)
	}

	// Version mismatch: flagged, still exit 0 (info).
	cfg = dsPluginsFile(t, map[string][]map[string]string{
		"anthill@anthill": {{"scope": "user", "version": "0.0.1"}},
	})
	r = runEnv(t, dir, []string{"CLAUDE_CONFIG_DIR=" + cfg}, "--json", "doctor")
	wantExit(t, r, 0)
	if c := dsCheck(t, r, "plugin"); dsOK(c) {
		t.Fatalf("plugin check ok despite version mismatch: %v", c)
	}

	// Leftover anthill-claude record flagged.
	cfg = dsPluginsFile(t, map[string][]map[string]string{
		"anthill@anthill":        {{"scope": "user", "version": cur}},
		"anthill-claude@anthill": {{"scope": "user", "version": "0.15.0"}},
	})
	r = runEnv(t, dir, []string{"CLAUDE_CONFIG_DIR=" + cfg}, "--json", "doctor")
	c = dsCheck(t, r, "plugin")
	if dsOK(c) || !strings.Contains(checkText(c), "anthill-claude") {
		t.Fatalf("leftover anthill-claude not flagged: %v", c)
	}
}

func TestDoctorPluginAbsentFileIsInfo(t *testing.T) {
	dir := scaffoldFresh(t)
	cfg := t.TempDir()
	r := runEnv(t, dir, []string{"CLAUDE_CONFIG_DIR=" + cfg}, "--json", "doctor", "--strict")
	if c := dsCheck(t, r, "plugin"); c == nil {
		t.Fatal("no plugin check")
	}
	wantExit(t, runEnv(t, dir, []string{"CLAUDE_CONFIG_DIR=" + cfg}, "doctor"), 0)
}
