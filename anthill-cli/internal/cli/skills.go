package cli

import (
	"os"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/skills"
)

// targetRoot resolves the install target for commands that write into a
// project: --root, else ANTHILL_ROOT, else the current directory (no walk-up).
func (a *App) targetRoot() (string, error) {
	if a.rootFlag != "" {
		return a.rootFlag, nil
	}
	if env := os.Getenv("ANTHILL_ROOT"); env != "" {
		return env, nil
	}
	cwd, err := os.Getwd()
	if err != nil {
		return "", internalErr(err.Error())
	}
	return cwd, nil
}

func (a *App) newSkillsCommand() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "skills",
		Short: "Install, remove or list project copies of the Anthill skills",
		Long: "skills manages project-copy mode: rendered copies of the plugin's project-mode " +
			"skills in .claude/skills/, recorded in .anthill/skills.json.",
	}
	cmd.AddCommand(a.newSkillsInstallCommand(), a.newSkillsRemoveCommand(), a.newSkillsListCommand())
	return cmd
}

func (a *App) newSkillsInstallCommand() *cobra.Command {
	var force, dryRun bool
	cmd := &cobra.Command{
		Use:   "install [--force] [--dry-run]",
		Short: "Write rendered copies of every project-mode skill into .claude/skills/",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := a.targetRoot()
			if err != nil {
				return err
			}
			res, err := a.runSkillsInstall(root, force, dryRun)
			if err != nil {
				return err
			}
			if len(res.Refused) > 0 {
				return conflictErr("skills with locally edited files were not installed (--force overwrites): " +
					strings.Join(res.Refused, ", "))
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&force, "force", false, "overwrite locally edited skill files")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "compute and print the outcome without writing")
	return cmd
}

// runSkillsInstall installs and prints the outcome; the caller maps Refused to
// the conflict exit.
func (a *App) runSkillsInstall(root string, force, dryRun bool) (*skills.InstallResult, error) {
	res, err := skills.Install(root, skills.Options{Force: force, DryRun: dryRun})
	if err != nil {
		return nil, internalErr(err.Error())
	}
	res.Written = orEmpty(res.Written)
	res.Unchanged = orEmpty(res.Unchanged)
	res.Refused = orEmpty(res.Refused)
	res.Skills = orEmpty(res.Skills)
	res.Removed = orEmpty(res.Removed)
	if a.json {
		if err := a.emitJSON(map[string]any{"root": root, "dry_run": dryRun, "install": res}); err != nil {
			return nil, err
		}
		return res, nil
	}
	a.printInstall(res, dryRun)
	return res, nil
}

func (a *App) printInstall(res *skills.InstallResult, dryRun bool) {
	prefix := ""
	if dryRun {
		prefix = "(dry-run) "
	}
	a.answer("%sskills install: %d skills, %d files written, %d unchanged, %d refused",
		prefix, len(res.Skills), len(res.Written), len(res.Unchanged), len(res.Refused))
	for _, p := range res.Written {
		a.answer("  + %s", p)
	}
	for _, p := range res.Removed {
		a.answer("  - %s (no longer part of the skill)", p)
	}
	for _, n := range res.Refused {
		a.answer("  ! %s (locally edited: not installed; --force overwrites)", n)
	}
}

func (a *App) newSkillsRemoveCommand() *cobra.Command {
	var dryRun bool
	cmd := &cobra.Command{
		Use:   "remove [--dry-run]",
		Short: "Delete the pristine project copies of every Anthill skill",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := a.targetRoot()
			if err != nil {
				return err
			}
			res, err := a.runSkillsRemove(root, dryRun)
			if err != nil {
				return err
			}
			if len(res.Kept) > 0 {
				return conflictErr("locally edited skill files stayed: " + strings.Join(res.Kept, ", "))
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "compute and print the outcome without deleting")
	return cmd
}

func (a *App) runSkillsRemove(root string, dryRun bool) (*skills.RemoveResult, error) {
	res, err := skills.Remove(root, skills.Options{DryRun: dryRun})
	if err != nil {
		return nil, internalErr(err.Error())
	}
	res.Removed = orEmpty(res.Removed)
	res.Kept = orEmpty(res.Kept)
	if a.json {
		if err := a.emitJSON(map[string]any{"root": root, "dry_run": dryRun, "remove": res}); err != nil {
			return nil, err
		}
		return res, nil
	}
	a.printRemove(res, dryRun)
	return res, nil
}

func (a *App) printRemove(res *skills.RemoveResult, dryRun bool) {
	prefix := ""
	if dryRun {
		prefix = "(dry-run) "
	}
	a.answer("%sskills remove: %d files removed, %d kept", prefix, len(res.Removed), len(res.Kept))
	for _, p := range res.Removed {
		a.answer("  - %s", p)
	}
	for _, p := range res.Kept {
		a.answer("  ! %s (not pristine: kept)", p)
	}
}

func (a *App) newSkillsListCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "list",
		Short: "List every Anthill skill with its install mode and state in this project",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := a.targetRoot()
			if err != nil {
				return err
			}
			rows, err := skills.List(root)
			if err != nil {
				return internalErr(err.Error())
			}
			if a.json {
				return a.emitJSON(map[string]any{"root": root, "skills": rows})
			}
			for _, r := range rows {
				a.answer("%-18s %-12s %s", r.Name, r.Mode, r.State)
			}
			return nil
		},
	}
}
