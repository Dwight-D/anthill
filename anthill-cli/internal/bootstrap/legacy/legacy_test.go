package legacy

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const readmePath = ".anthill/README.md"

func fixture(t *testing.T) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "testdata", "legacy-anthill-README.md"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// BlobHash is git's blob sha1: the empty blob has a well-known hash.
func TestBlobHashKnownVectors(t *testing.T) {
	if got := BlobHash(nil); got != "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391" {
		t.Fatalf("empty blob hash = %s", got)
	}
	if got := BlobHash([]byte("hello\n")); got != "ce013625030ba8dba906f756967f9e9ca394464a" {
		t.Fatalf("hello blob hash = %s", got)
	}
}

func TestMatchRaw(t *testing.T) {
	if !Match(readmePath, fixture(t)) {
		t.Fatal("pristine legacy README did not match")
	}
}

func TestMatchCRLFNormalised(t *testing.T) {
	crlf := []byte(strings.ReplaceAll(string(fixture(t)), "\n", "\r\n"))
	if BlobHash(crlf) == BlobHash(fixture(t)) {
		t.Fatal("precondition: CRLF variant must hash differently")
	}
	if !Match(readmePath, crlf) {
		t.Fatal("CRLF-normalised legacy README did not match")
	}
}

func TestMatchUnknownIsEdited(t *testing.T) {
	edited := append(fixture(t), []byte("one local line\n")...)
	if Match(readmePath, edited) {
		t.Fatal("edited content matched a legacy blob")
	}
	if Match(readmePath, nil) {
		t.Fatal("empty content matched")
	}
	if Match("no/such/path.md", fixture(t)) {
		t.Fatal("unlisted path matched")
	}
	// A blob listed for one path does not match another path.
	if Match(".anthill/backlog/README.md", fixture(t)) {
		t.Fatal("blob matched under a different path")
	}
}

func TestKnownAndPaths(t *testing.T) {
	if !Known(readmePath) || Known("no/such/path.md") {
		t.Fatal("Known wrong")
	}
	paths := Paths()
	have := map[string]bool{}
	for _, p := range paths {
		have[p] = true
	}
	// The six framework-invariant files and skills are covered by the table.
	for _, p := range []string{
		".anthill/README.md", ".anthill/backlog/README.md", ".anthill/dispatch/README.md",
		".anthill/escalations/README.md", ".anthill/supervisor/brief-template.md",
		".anthill/supervisor/scratchpad/README.md", ".claude/skills/triage/SKILL.md",
	} {
		if !have[p] {
			t.Errorf("legacy table lacks path %s", p)
		}
	}
}

// The table file lists 124 entries of "<40 hex> <path>".
func TestBlobsTableShape(t *testing.T) {
	b, err := os.ReadFile("blobs.txt")
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, ln := range strings.Split(string(b), "\n") {
		ln = strings.TrimSpace(ln)
		if ln == "" || strings.HasPrefix(ln, "#") {
			continue
		}
		n++
		sum, path, ok := strings.Cut(ln, " ")
		if !ok || len(sum) != 40 || strings.TrimSpace(path) == "" {
			t.Fatalf("malformed line %q", ln)
		}
	}
	if n != 124 {
		t.Fatalf("blobs.txt has %d entries, want 124", n)
	}
	if _, err := os.Stat("gen.sh"); err != nil {
		t.Fatalf("gen.sh missing: %v", err)
	}
}
