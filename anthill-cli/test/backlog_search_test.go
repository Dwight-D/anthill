package e2e_test

import (
	"strings"
	"testing"
)

// seedSearch seeds items whose id order is the reverse of their rank for the
// keyword "widget", plus a two-digit key a string sort would misplace.
func seedSearch(t *testing.T) string {
	t.Helper()
	root := mkTree(t)
	item := func(n int, slug, title, value, desc string) {
		writeItem(t, root, "intake", n, slug, withField(newFields(title), "value", value),
			"## Description\n"+desc+"\n\n## Log\n- mentions logonly\n")
	}
	item(1, "in-desc", "Alpha", "Saves time", "The Widget breaks on resize")
	item(2, "in-value", "Beta", "Better WIDGET output", "Nothing here")
	item(3, "in-title", "Gamma widget", "Saves time", "Nothing here")
	item(10, "in-title-late", "Widget and resize", "Saves time", "Nothing here")
	item(11, "unrelated", "Delta", "Saves time", "Nothing here")
	return root
}

func searchIDs(t *testing.T, root string, keywords ...string) []string {
	t.Helper()
	r := runIn(t, root, append([]string{"--json", "backlog", "search"}, keywords...)...)
	wantExit(t, r, 0)
	var ids []string
	for _, o := range jsonArr(t, r.stdout) {
		ids = append(ids, o["id"].(string))
	}
	return ids
}

func TestBacklogSearchRankingAndCase(t *testing.T) {
	root := seedSearch(t)
	want := []string{key(3), key(10), key(2), key(1)}
	for _, kw := range []string{"widget", "WIDGET", "wIdGeT"} {
		wantIDs(t, searchIDs(t, root, kw), want...)
	}

	// The table lists the same items in the same order.
	r := runIn(t, root, "backlog", "search", "widget")
	wantExit(t, r, 0)
	lines := strings.Split(strings.TrimSpace(r.stdout), "\n")
	if len(lines) != len(want)+1 {
		t.Fatalf("table has %d lines, want a header and %d rows:\n%s", len(lines), len(want), r.stdout)
	}
	for i, id := range want {
		if got := strings.Fields(lines[i+1])[0]; got != id {
			t.Errorf("row %d = %s, want %s", i, got, id)
		}
	}
}

func TestBacklogSearchMultipleKeywords(t *testing.T) {
	root := seedSearch(t)
	// Every keyword must match, in any field and any order.
	wantIDs(t, searchIDs(t, root, "resize", "widget"), key(10), key(1))
	wantIDs(t, searchIDs(t, root, "gamma", "nothing"), key(3))
	wantIDs(t, searchIDs(t, root, "widget", "absent"))
	// A quoted phrase is one keyword.
	wantIDs(t, searchIDs(t, root, "widget breaks"), key(1))
}

func TestBacklogSearchNoMatch(t *testing.T) {
	root := seedSearch(t)
	r := runIn(t, root, "backlog", "search", "zebra")
	wantExit(t, r, 0)
	wantContains(t, r.stderr, "no items match", "stderr")

	r = runIn(t, root, "--json", "backlog", "search", "zebra")
	wantExit(t, r, 0)
	if strings.TrimSpace(r.stdout) != "[]" {
		t.Errorf("json = %q, want []", r.stdout)
	}

	// Other body sections are not part of the description.
	wantIDs(t, searchIDs(t, root, "logonly"))
}

func TestBacklogSearchNeedsKeyword(t *testing.T) {
	root := seedSearch(t)
	wantNonZero(t, runIn(t, root, "backlog", "search"))
	wantNonZero(t, runIn(t, root, "backlog", "search", " "))
}
