package backlog

import (
	"sort"
	"strings"
)

// Search ranks: the best field any keyword matches in, best first.
const (
	searchTitle = iota
	searchValue
	searchDescription
	searchNone
)

// Search returns the items that contain every keyword, as a case-insensitive
// substring, in their title, value or description (keywords may match in
// different fields). Items are ranked by the best field any keyword matches
// in, title before value before description; ties are ordered by id. Blank
// keywords are ignored; with none left nothing matches.
func Search(items []*Item, keywords []string) []*Item {
	var needles []string
	for _, k := range keywords {
		if k = strings.ToLower(strings.TrimSpace(k)); k != "" {
			needles = append(needles, k)
		}
	}
	if len(needles) == 0 {
		return nil
	}
	ranks := map[*Item]int{}
	var out []*Item
	for _, it := range items {
		if r := searchRank(it, needles); r != searchNone {
			ranks[it] = r
			out = append(out, it)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if ranks[out[i]] != ranks[out[j]] {
			return ranks[out[i]] < ranks[out[j]]
		}
		return idLess(out[i], out[j])
	})
	return out
}

// searchRank is the best field rank over the lower-cased needles, or
// searchNone when a needle matches in no field.
func searchRank(it *Item, needles []string) int {
	fields := [...]string{
		searchTitle:       strings.ToLower(it.Title),
		searchValue:       strings.ToLower(it.Value),
		searchDescription: strings.ToLower(it.description()),
	}
	best := searchNone
	for _, n := range needles {
		rank := searchNone
		for r, text := range fields {
			if strings.Contains(text, n) {
				rank = r
				break
			}
		}
		if rank == searchNone {
			return searchNone
		}
		best = min(best, rank)
	}
	return best
}

// description is the body's "## Description" section, or the whole body when
// it has no such section.
func (it *Item) description() string {
	if d, ok := it.Sections()["Description"]; ok {
		return d
	}
	return it.Body
}
