package version

import (
	"encoding/json"
	"regexp"
	"strings"
	"testing"

	anthill "github.com/Dwight-D/anthill"
)

func TestStringContainsVersion(t *testing.T) {
	got := String()
	if !strings.Contains(got, Version) {
		t.Fatalf("String() = %q, want it to contain Version %q", got, Version)
	}
}

func TestVersionEqualsPluginManifest(t *testing.T) {
	var m struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(anthill.PluginManifest, &m); err != nil {
		t.Fatalf("plugin manifest does not parse: %v", err)
	}
	if m.Version == "" {
		t.Fatal("plugin manifest has no version")
	}
	if Version != m.Version {
		t.Fatalf("Version = %q, manifest version = %q", Version, m.Version)
	}
}

func TestVersionIsSemver(t *testing.T) {
	re := regexp.MustCompile(`^\d+\.\d+\.\d+$`)
	if !re.MatchString(Version) {
		t.Fatalf("Version = %q, want MAJOR.MINOR.PATCH", Version)
	}
	if Version == "0.0.0" {
		t.Fatal("Version is the unparseable-manifest fallback 0.0.0")
	}
}

func TestStringFormat(t *testing.T) {
	if got, want := String(), "anthill "+Version; got != want {
		t.Fatalf("String() = %q, want %q", got, want)
	}
}
