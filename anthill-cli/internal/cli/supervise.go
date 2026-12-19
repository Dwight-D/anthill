package cli

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/spf13/cobra"
)

// superviseSlash picks the supervisor invocation: the bare project copy when
// the project holds one, otherwise the plugin skill.
func superviseSlash(root string) string {
	if _, err := os.Stat(filepath.Join(root, ".claude", "skills", "supervisor", "SKILL.md")); err == nil {
		return "/supervisor"
	}
	return "/anthill:supervisor"
}

// newSuperviseCommand builds `anthill supervise`: launch an unattended
// supervisor session from the installation root.
func (a *App) newSuperviseCommand() *cobra.Command {
	var dryRun bool
	var autocompact string
	cmd := &cobra.Command{
		Use:   "supervise [--dry-run] [--autocompact 200k] <mission...>",
		Short: "Launch an unattended supervisor session (bypass permissions, remote control)",
		Long: "Runs `claude --permission-mode bypassPermissions --autocompact <value> --remote-control\n" +
			"\"<slash> <mission>\"` from the installation root with ANTHILL_SUPERVISOR=1, inheriting stdio,\n" +
			"and exits with claude's exit code. <slash> is /supervisor when the project has\n" +
			".claude/skills/supervisor/SKILL.md, else /anthill:supervisor. claude not on PATH exits 6.",
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := a.resolveRoot()
			if err != nil {
				return err
			}
			if abs, aerr := filepath.Abs(root); aerr == nil {
				root = abs
			}
			prompt := strings.TrimSpace(superviseSlash(root) + " " + strings.Join(args, " "))
			argv := []string{"claude", "--permission-mode", "bypassPermissions",
				"--autocompact", autocompact, "--remote-control", prompt}
			env := map[string]string{"ANTHILL_SUPERVISOR": "1"}
			if dryRun {
				if a.json {
					return a.emitJSON(map[string]any{"argv": argv, "cwd": root, "env": env})
				}
				a.answer("cwd: %s", root)
				a.answer("env: ANTHILL_SUPERVISOR=1")
				a.answer("argv: %s", strings.Join(quoteAll(argv), " "))
				return nil
			}
			path, lerr := exec.LookPath("claude")
			if lerr != nil {
				return preconditionErr("claude is not on PATH")
			}
			c := exec.Command(path, argv[1:]...)
			c.Dir = root
			c.Env = append(os.Environ(), "ANTHILL_SUPERVISOR=1")
			c.Stdin, c.Stdout, c.Stderr = os.Stdin, os.Stdout, os.Stderr
			if rerr := c.Run(); rerr != nil {
				var ee *exec.ExitError
				if errors.As(rerr, &ee) {
					return &Error{Exit: ee.ExitCode(), Code: "error", Message: "claude exited with code " + strconv.Itoa(ee.ExitCode())}
				}
				return internalErr(rerr.Error())
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "print the argv, cwd and env additions without launching")
	cmd.Flags().StringVar(&autocompact, "autocompact", "200k", "autocompact window passed to claude")
	return cmd
}

func quoteAll(in []string) []string {
	out := make([]string, len(in))
	for i, s := range in {
		if s == "" || strings.ContainsAny(s, " \t\"'") {
			s = `"` + strings.ReplaceAll(s, `"`, `\"`) + `"`
		}
		out[i] = s
	}
	return out
}
