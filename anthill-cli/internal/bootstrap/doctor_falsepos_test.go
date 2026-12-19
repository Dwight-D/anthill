package bootstrap

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestCheckStructureIgnoresWorkstreamRename covers the structure check exemption:
// a derivation renames the product workstream (and may add/drop others), so
// per-workstream backlog dirs must not be required — only the stable skeleton.
func TestCheckStructureIgnoresWorkstreamRename(t *testing.T) {
	mk := func(root string, rels ...string) {
		for _, d := range rels {
			if err := os.MkdirAll(filepath.Join(root, filepath.FromSlash(d)), 0o755); err != nil {
				t.Fatal(err)
			}
		}
	}

	// Stable skeleton + a RENAMED workstream (cli, not product).
	ok := t.TempDir()
	mk(ok,
		".anthill/backlog/intake",
		".anthill/backlog/cli",
		".anthill/backlog/bugs",
		".anthill/dispatch",
		".anthill/escalations",
		".anthill/supervisor/scratchpad",
		".anthill/task-loop",
	)
	if missing, err := CheckStructure(ok); err != nil {
		t.Fatal(err)
	} else if len(missing) != 0 {
		t.Fatalf("structure flagged a renamed-workstream install: %v", missing)
	}

	// A missing STABLE dir (escalations) must still be reported.
	bad := t.TempDir()
	mk(bad, ".anthill/backlog/intake", ".anthill/backlog/cli", ".anthill/supervisor/scratchpad")
	missing, err := CheckStructure(bad)
	if err != nil {
		t.Fatal(err)
	}
	var sawEsc bool
	for _, m := range missing {
		if strings.Contains(m, "escalations") {
			sawEsc = true
		}
	}
	if !sawEsc {
		t.Fatalf("missing stable dir .anthill/escalations was not reported: %v", missing)
	}
}
