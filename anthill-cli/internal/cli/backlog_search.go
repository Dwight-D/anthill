package cli

import (
	"strings"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/backlog"
)

// searchFields are the table columns of `backlog search`.
var searchFields = []string{"id", "workstream", "status", "priority", "title"}

func (a *App) newBacklogSearch() *cobra.Command {
	return &cobra.Command{
		Use:   "search <keywords...>",
		Short: "Search items by keyword, best match first",
		Long: "Finds the live items that contain every keyword (case-insensitive substring) in\n" +
			"their title, value or description. Items are ranked by the best field a keyword\n" +
			"matches in: title, then value, then description; ties are ordered by id. Quote\n" +
			"words to search for a phrase. Archived items (done/, discarded/) are not searched.",
		Args: cobra.MinimumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if strings.TrimSpace(strings.Join(args, "")) == "" {
				return usageErr("search needs at least one non-blank keyword")
			}
			store, err := a.backlogStore()
			if err != nil {
				return err
			}
			items, err := store.LoadAll()
			if err != nil {
				return internalErr(err.Error())
			}
			found := backlog.Search(items, args)
			for _, it := range found {
				store.FillReview(it)
			}
			if a.json {
				return a.emitJSON(viewItems(found))
			}
			if len(found) == 0 {
				a.note("no items match")
				return nil
			}
			a.printItemTable(found, searchFields...)
			return nil
		},
	}
}
