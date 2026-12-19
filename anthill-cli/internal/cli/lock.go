package cli

import (
	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/lock"
)

func (a *App) lockStore() (*lock.Locks, error) {
	root, err := a.resolveRoot()
	if err != nil {
		return nil, err
	}
	return lock.New(root), nil
}

// newLockCommand builds `anthill lock`: the self-serve edit lock for a shared file.
func (a *App) newLockCommand() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "lock",
		Short: "Self-serve edit lock for a shared file (claim, release, list)",
		Long: "Locks live in .anthill/locks/<key>/holder, <key> being the path relative to the root with\n" +
			"'/' as '__'. A lock older than ANTHILL_LOCK_STALE_MIN minutes (default 30) is stale and\n" +
			"claim takes it over. claim exits 5 when another worker holds the file.",
	}
	cmd.AddCommand(a.newLockClaim(), a.newLockRelease(), a.newLockList())
	return cmd
}

func (a *App) newLockClaim() *cobra.Command {
	return &cobra.Command{
		Use:   "claim <file> <worker>",
		Short: "Take the edit lock on a file (exit 5 when held by another)",
		Args:  func(c *cobra.Command, args []string) error { return lockArgs(args) },
		RunE: func(cmd *cobra.Command, args []string) error {
			ls, err := a.lockStore()
			if err != nil {
				return err
			}
			res, err := ls.Claim(args[0], args[1])
			if err != nil {
				return internalErr(err.Error())
			}
			return a.lockResult(res, res.Outcome == lock.Held)
		},
	}
}

func (a *App) newLockRelease() *cobra.Command {
	return &cobra.Command{
		Use:   "release <file> <worker>",
		Short: "Return the edit lock on a file (exit 5 when held by another)",
		Args:  func(c *cobra.Command, args []string) error { return lockArgs(args) },
		RunE: func(cmd *cobra.Command, args []string) error {
			ls, err := a.lockStore()
			if err != nil {
				return err
			}
			res, err := ls.Release(args[0], args[1])
			if err != nil {
				return internalErr(err.Error())
			}
			return a.lockResult(res, res.Outcome == lock.NotReleas)
		},
	}
}

func lockArgs(args []string) error {
	if len(args) != 2 || args[0] == "" || args[1] == "" {
		return usageErr("usage: anthill lock claim|release <file> <worker>")
	}
	return nil
}

// lockResult prints the outcome on stdout and maps a refusal to exit 5.
func (a *App) lockResult(res *lock.Result, refused bool) error {
	if a.json {
		if err := a.emitJSON(res); err != nil {
			return err
		}
	} else {
		a.answer("%s", res.Describe())
	}
	if refused {
		return &Error{Exit: 5, Code: "conflict", Message: res.Describe()}
	}
	return nil
}

func (a *App) newLockList() *cobra.Command {
	return &cobra.Command{
		Use:   "list",
		Short: "List held locks: file, holder, age in minutes",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			ls, err := a.lockStore()
			if err != nil {
				return err
			}
			ents, err := ls.List()
			if err != nil {
				return internalErr(err.Error())
			}
			if a.json {
				return a.emitJSON(map[string]any{"locks": ents})
			}
			for _, e := range ents {
				h := e.Holder
				if h == "" {
					h = "unknown"
				}
				a.answer("%s  %s  %d min", e.File, h, e.AgeMin)
			}
			return nil
		},
	}
}
