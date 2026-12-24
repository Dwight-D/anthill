package cli

import (
	"context"
	"errors"
	"fmt"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
	"github.com/Dwight-D/anthill/anthill-cli/internal/tui"
)

const defaultHarnessURL = "http://127.0.0.1:4711"

// runWatchProgram runs the watch view. A seam var so tests need no terminal.
var runWatchProgram = func(m tui.WatchModel) error {
	_, err := tea.NewProgram(m, tea.WithAltScreen()).Run()
	return err
}

// newHarnessCommand builds `anthill harness`: viewers of harness runs. Both
// read the inspector server (`anthill-harness serve`) and need no .anthill/.
func (a *App) newHarnessCommand() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "harness",
		Short: "Watch and summarise harness runs (needs harness serve)",
		Long: "harness reads a run of the Anthill harness through its inspector server.\n" +
			"Start the server first, in anthill-harness/: npm run harness -- serve --runs <root>",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error { return cmd.Help() },
	}
	cmd.AddCommand(a.newHarnessWatchCommand(), a.newHarnessSummaryCommand())
	return cmd
}

func (a *App) newHarnessWatchCommand() *cobra.Command {
	var url string
	cmd := &cobra.Command{
		Use:   "watch [run]",
		Short: "Full-screen live view of a harness run",
		Long: "watch shows a harness run as the web view does: the run strip, the stack of\n" +
			"open frames with their rows and rivals, the time strip, and what came back,\n" +
			"needs a person and alerts. It updates live from the server's event stream and\n" +
			"falls back to polling every 2s. run is a key, a name or a run id; by default\n" +
			"the newest live run, else the newest.\n\n" +
			"Needs the inspector server. Start it in anthill-harness/:\n" +
			"  npm run harness -- serve --runs <root>\n\n" +
			"Keys: up/down (j/k) select or scroll, pgup/pgdown scroll, enter opens the\n" +
			"selected frame's detail, esc closes, r picks another run, ? help, q quits.\n" +
			"Requires an interactive terminal; use `harness summary` otherwise.",
		Args: cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if a.json {
				return usageErr("harness watch needs an interactive terminal; use anthill harness summary")
			}
			c, err := newHarnessClient(url)
			if err != nil {
				return err
			}
			ctx, cancel := context.WithTimeout(cmd.Context(), 15*time.Second)
			defer cancel()
			first, ferr := c.View(ctx, runArg(args))
			if ferr != nil {
				return harnessErr(ferr)
			}
			if !isInteractive() {
				return usageErr("harness watch needs an interactive terminal; use anthill harness summary")
			}
			if err := runWatchProgram(tui.NewWatch(c, first)); err != nil {
				return internalErr(err.Error())
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&url, "url", defaultHarnessURL, "inspector server URL")
	return cmd
}

func (a *App) newHarnessSummaryCommand() *cobra.Command {
	var url string
	cmd := &cobra.Command{
		Use:   "summary [run]",
		Short: "Print a harness run's text summary",
		Long: "summary prints the server's plain-text summary of a run (the newest live\n" +
			"run, else the newest, when run is omitted); with --json, the server's JSON.\n\n" +
			"Needs the inspector server. Start it in anthill-harness/:\n" +
			"  npm run harness -- serve --runs <root>",
		Args: cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			c, err := newHarnessClient(url)
			if err != nil {
				return err
			}
			ctx, cancel := context.WithTimeout(cmd.Context(), 15*time.Second)
			defer cancel()
			if a.json {
				raw, serr := c.SummaryJSON(ctx, runArg(args))
				if serr != nil {
					return harnessErr(serr)
				}
				fmt.Fprint(a.out, string(raw))
				if len(raw) == 0 || raw[len(raw)-1] != '\n' {
					fmt.Fprintln(a.out)
				}
				return nil
			}
			text, serr := c.SummaryText(ctx, runArg(args))
			if serr != nil {
				return harnessErr(serr)
			}
			fmt.Fprint(a.out, text)
			if text == "" || text[len(text)-1] != '\n' {
				fmt.Fprintln(a.out)
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&url, "url", defaultHarnessURL, "inspector server URL")
	return cmd
}

func runArg(args []string) string {
	if len(args) > 0 {
		return args[0]
	}
	return ""
}

func newHarnessClient(url string) (*inspector.Client, error) {
	c, err := inspector.New(url)
	if err != nil {
		return nil, usageErr(err.Error())
	}
	return c, nil
}

// harnessErr maps a client error to the CLI's exit classes.
func harnessErr(err error) *Error {
	var ue *inspector.UnreachableError
	if errors.As(err, &ue) {
		return &Error{Exit: 1, Code: "unreachable", Message: ue.Error()}
	}
	var ae *inspector.APIError
	if errors.As(err, &ae) {
		if ae.Code == "unknown_run" || ae.Code == "unknown_frame" {
			return notFoundErr(ae.Message, "")
		}
	}
	return internalErr(err.Error())
}
