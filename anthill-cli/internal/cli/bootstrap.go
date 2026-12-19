package cli

import (
	"os/exec"
	"runtime"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap"
	"github.com/Dwight-D/anthill/anthill-cli/internal/version"
)

// bootstrapPreamble is the compact, agent-directed instruction printed alongside
// the canonical BOOTSTRAP.md entrypoint.
const bootstrapPreamble = "You are installing Anthill. Read this document, run `anthill init`, " +
	"then drive the derivation session with the user."

type bootstrapView struct {
	Entrypoint string `json:"entrypoint"`
	Preamble   string `json:"preamble"`
}

func (a *App) newBootstrapCommand() *cobra.Command {
	var open bool
	cmd := &cobra.Command{
		Use:   "bootstrap",
		Short: "Print the Anthill install entrypoint (or open it in a browser)",
		Long: "bootstrap is the headline entrypoint: it prints the canonical, fetchable " +
			"BOOTSTRAP.md URL plus a short agent-directed preamble. It has zero side effects " +
			"and is safe to run in any directory, in or out of a repository.",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			url := bootstrap.BootstrapDocURL
			if open {
				if err := openURL(url); err != nil {
					return internalErr("could not open a browser for " + url + ": " + err.Error())
				}
				a.note("opened %s", url)
				return nil
			}
			if a.json {
				return a.emitJSON(bootstrapView{Entrypoint: url, Preamble: bootstrapPreamble})
			}
			a.answer("%s", url)
			a.answer("")
			a.answer("%s", bootstrapPreamble)
			return nil
		},
	}
	cmd.Flags().BoolVar(&open, "open", false, "open the entrypoint URL in the platform browser instead of printing it")
	return cmd
}

// openURL launches the platform browser on url without waiting.
func openURL(url string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("cmd", "/c", "start", "", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		return exec.Command("xdg-open", url).Start()
	}
}

// retiredCommand builds a hidden command that only reports where its
// functionality moved (exit 2).
func retiredCommand(use, message string) *cobra.Command {
	return &cobra.Command{
		Use:                use,
		Hidden:             true,
		DisableFlagParsing: true,
		Args:               cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			return usageErr(message)
		},
	}
}

func (a *App) newScaffoldCommand() *cobra.Command {
	return retiredCommand("scaffold",
		"`anthill scaffold` is `anthill init`; skills come from the plugin or `anthill skills install`")
}

func (a *App) newSyncCommand() *cobra.Command {
	return retiredCommand("sync",
		"`anthill sync` is `anthill init` plus a plugin update; to convert an older install run `anthill migrate`")
}

type versionView struct {
	Version string `json:"version"`
}

func (a *App) newVersionCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "version",
		Short: "Print the anthill CLI version",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			if a.json {
				return a.emitJSON(versionView{Version: version.Version})
			}
			a.answer("%s", version.String())
			return nil
		},
	}
}

// orEmpty returns a non-nil slice so JSON encodes [] rather than null.
func orEmpty(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
