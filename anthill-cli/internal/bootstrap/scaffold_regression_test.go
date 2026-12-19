package bootstrap

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestMergeGitignore covers the merge that lets init coexist with an install
// target's pre-existing .gitignore: the consumer's rules are preserved, the
// framework block is added under sentinel markers, and a second merge is a
// no-op (idempotent via the marker).
func TestMergeGitignore(t *testing.T) {
	tmpl := []byte("# OS cruft\n.DS_Store\n*.swp\n")

	fresh := mergeGitignore(nil, tmpl)
	if !strings.Contains(string(fresh), gitignoreMarkerStart) || !strings.Contains(string(fresh), ".DS_Store") {
		t.Fatalf("merge into empty did not produce the framework block:\n%s", fresh)
	}

	existing := []byte("/node_modules\n*.log\n")
	merged := mergeGitignore(existing, tmpl)
	for _, want := range []string{"/node_modules", "*.log", gitignoreMarkerStart, ".DS_Store", gitignoreMarkerEnd} {
		if !strings.Contains(string(merged), want) {
			t.Fatalf("merged .gitignore missing %q:\n%s", want, merged)
		}
	}

	if again := mergeGitignore(merged, tmpl); string(again) != string(merged) {
		t.Fatalf("second merge was not a no-op:\n%s", again)
	}
}

// TestMergeGitignoreReplacesBlock: a changed template replaces the existing
// block in place (current markers), and the earlier scaffold markers are
// recognised as the same block.
func TestMergeGitignoreReplacesBlock(t *testing.T) {
	newTmpl := []byte("new-rule\n")

	cur := []byte("keep-me\n" + gitignoreMarkerStart + "\nold-rule\n" + gitignoreMarkerEnd + "\ntail-rule\n")
	got := string(mergeGitignore(cur, newTmpl))
	if strings.Contains(got, "old-rule") || !strings.Contains(got, "new-rule") ||
		!strings.Contains(got, "keep-me") || !strings.Contains(got, "tail-rule") {
		t.Fatalf("current-marker block not replaced in place:\n%s", got)
	}

	old := []byte("keep-me\n# >>> anthill scaffold (framework ignore rules) >>>\nold-rule\n# <<< anthill scaffold <<<\ntail-rule\n")
	got = string(mergeGitignore(old, newTmpl))
	if strings.Contains(got, "old-rule") || strings.Contains(got, "anthill scaffold") ||
		!strings.Contains(got, gitignoreMarkerStart) || !strings.Contains(got, "new-rule") ||
		!strings.Contains(got, "keep-me") || !strings.Contains(got, "tail-rule") {
		t.Fatalf("old-marker block not replaced:\n%s", got)
	}
	if strings.Count(got, "new-rule") != 1 {
		t.Fatalf("block duplicated:\n%s", got)
	}
}

// TestInitGitignoreOutcomes: created in a git repo, unchanged on re-run,
// skipped with a note outside a git repo.
func TestInitGitignoreOutcomes(t *testing.T) {
	repo := t.TempDir()
	if err := os.MkdirAll(filepath.Join(repo, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	res := mustInit(t, repo, InitOptions{})
	if res.Gitignore != GitignoreCreated {
		t.Fatalf("Gitignore = %q, want created", res.Gitignore)
	}
	if got, _ := os.ReadFile(filepath.Join(repo, ".gitignore")); !strings.Contains(string(got), gitignoreMarkerStart) {
		t.Fatalf(".gitignore lacks the framework block:\n%s", got)
	}
	if res2 := mustInit(t, repo, InitOptions{}); res2.Gitignore != GitignoreUnchanged {
		t.Fatalf("re-run Gitignore = %q, want unchanged", res2.Gitignore)
	}

	plain := t.TempDir()
	res3 := mustInit(t, plain, InitOptions{})
	if res3.Gitignore != GitignoreSkipped || res3.GitignoreNote == "" {
		t.Fatalf("outside git: Gitignore=%q note=%q", res3.Gitignore, res3.GitignoreNote)
	}
	if _, err := os.Stat(filepath.Join(plain, ".gitignore")); !os.IsNotExist(err) {
		t.Fatal(".gitignore written outside a git repo")
	}
}
