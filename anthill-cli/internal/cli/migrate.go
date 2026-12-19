package cli

import (
	"bufio"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap"
	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap/legacy"
	"github.com/Dwight-D/anthill/anthill-cli/internal/skills"
	"github.com/Dwight-D/anthill/anthill-cli/internal/version"
)

// legacyTools are the scripts the pre-0.16 CLI installed under tools/.
var legacyTools = []string{"tools/filelock.sh", "tools/supervise.ps1", "tools/supervise.sh"}

// referenceNeedles are the strings `migrate` lists for review.
var referenceNeedles = []string{"tools/filelock.sh", "tools/supervise", "anthill sync", "anthill scaffold", ".claude/skills/"}

type migrateView struct {
	Root             string                `json:"root"`
	DryRun           bool                  `json:"dry_run"`
	SkillsMode       string                `json:"skills_mode"`
	SkillsInstall    *skills.InstallResult `json:"skills_install,omitempty"`
	SkillsRemove     *skills.RemoveResult  `json:"skills_remove,omitempty"`
	ToolsRemoved     []string              `json:"tools_removed"`
	ToolsKept        []string              `json:"tools_kept"`
	FrameworkMd      string                `json:"framework_md"`
	Init             *initView             `json:"init"`
	ReviewReferences []string              `json:"references_to_review"`
}

func (a *App) newMigrateCommand() *cobra.Command {
	var keep, dryRun bool
	cmd := &cobra.Command{
		Use:   "migrate [--keep-skills] [--dry-run]",
		Short: "Convert an installation made by anthill before 0.16.0",
		Long: "migrate converts skill copies, tools/ scripts and synced-through provenance of an " +
			"installation made by an earlier anthill: pristine skill copies and tools are removed " +
			"(or, with --keep-skills or an existing .anthill/skills.json, skills are re-rendered as " +
			"project copies), framework.md provenance is converted, `anthill init` runs, and lines " +
			"that mention retired mechanisms are listed for review. Idempotent. Exit 5 when " +
			"something was kept because of local edits.",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, err := a.targetRoot()
			if err != nil {
				return err
			}
			if info, serr := os.Stat(filepath.Join(root, ".anthill")); serr != nil || !info.IsDir() {
				return notFoundErr("no .anthill/ directory in "+root+"; nothing to migrate (use `anthill init`)", "")
			}
			return a.runMigrate(root, keep, dryRun)
		},
	}
	cmd.Flags().BoolVar(&keep, "keep-skills", false, "convert skill copies to rendered project copies instead of removing them")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "compute and print the outcome without writing")
	return cmd
}

func (a *App) runMigrate(root string, keep, dryRun bool) error {
	v := &migrateView{Root: root, DryRun: dryRun, ToolsRemoved: []string{}, ToolsKept: []string{}}
	kept := false

	// Provenance first, so the skills step finds the bullets to stamp.
	fpath := filepath.Join(root, ".anthill", "framework.md")
	if content, err := os.ReadFile(fpath); err == nil {
		iw := "anthill " + version.Version + " (" + time.Now().UTC().Format("2006-01-02") + ")"
		if out, ok := bootstrap.ConvertSyncedThrough(content, iw, "plugin"); ok {
			v.FrameworkMd = "converted"
			if !dryRun {
				if err := bootstrap.WriteFile(fpath, out); err != nil {
					return internalErr(err.Error())
				}
			}
		} else {
			v.FrameworkMd = "unchanged"
		}
	} else {
		v.FrameworkMd = "absent"
	}

	// Skills.
	_, hasManifest, err := skills.LoadManifest(root)
	if err != nil {
		return internalErr(err.Error())
	}
	if hasManifest || keep {
		v.SkillsMode = "project copies"
		res, err := skills.Install(root, skills.Options{DryRun: dryRun})
		if err != nil {
			return internalErr(err.Error())
		}
		v.SkillsInstall = res
		if len(res.Refused) > 0 {
			kept = true
		}
	} else {
		v.SkillsMode = "plugin"
		res, err := skills.Remove(root, skills.Options{DryRun: dryRun})
		if err != nil {
			return internalErr(err.Error())
		}
		v.SkillsRemove = res
		if len(res.Kept) > 0 {
			kept = true
		}
	}

	// Tools.
	for _, t := range legacyTools {
		full := filepath.Join(root, filepath.FromSlash(t))
		data, err := os.ReadFile(full)
		if err != nil {
			continue
		}
		if legacy.Match(t, data) {
			v.ToolsRemoved = append(v.ToolsRemoved, t)
			if !dryRun {
				if err := os.Remove(full); err != nil {
					return internalErr(err.Error())
				}
			}
		} else {
			v.ToolsKept = append(v.ToolsKept, t)
			kept = true
		}
	}
	if !dryRun {
		_ = os.Remove(filepath.Join(root, "tools")) // only when empty
	}

	// Init.
	ires, err := bootstrap.Init(root, bootstrap.InitOptions{DryRun: dryRun})
	if err != nil {
		return internalErr(err.Error())
	}
	v.Init = &initView{
		Root: root, DryRun: dryRun,
		Created: orEmpty(ires.Created), Updated: orEmpty(ires.Updated), Unchanged: orEmpty(ires.Unchanged),
		Kept: orEmpty(ires.Kept), LocallyEdited: orEmpty(ires.LocallyEdited), Gitignore: ires.Gitignore,
		KeyPrefix: ires.KeyPrefix, Workstreams: orEmpty(ires.Workstreams), InstalledWith: ires.InstalledWith,
	}
	if len(ires.LocallyEdited) > 0 {
		kept = true
	}

	v.ReviewReferences = findReferences(root)

	if a.json {
		if err := a.emitJSON(v); err != nil {
			return err
		}
	} else {
		a.printMigrate(v)
	}
	if kept {
		return conflictErr("migrate kept files because of local edits")
	}
	return nil
}

func (a *App) printMigrate(v *migrateView) {
	prefix := ""
	if v.DryRun {
		prefix = "(dry-run) "
	}
	a.answer("%smigrate %s", prefix, v.Root)
	a.answer("  framework.md: %s", v.FrameworkMd)
	a.answer("  skills: %s", v.SkillsMode)
	if v.SkillsInstall != nil {
		a.printInstall(v.SkillsInstall, v.DryRun)
	}
	if v.SkillsRemove != nil {
		a.printRemove(v.SkillsRemove, v.DryRun)
	}
	for _, t := range v.ToolsRemoved {
		a.answer("  - %s", t)
	}
	for _, t := range v.ToolsKept {
		a.answer("  ! %s (locally edited: kept)", t)
	}
	a.printInitManifest(v.Root, &bootstrap.InitResult{
		Created: v.Init.Created, Updated: v.Init.Updated, Unchanged: v.Init.Unchanged, Kept: v.Init.Kept,
		LocallyEdited: v.Init.LocallyEdited, Gitignore: v.Init.Gitignore, KeyPrefix: v.Init.KeyPrefix,
		InstalledWith: v.Init.InstalledWith,
	}, v.DryRun)
	if len(v.ReviewReferences) > 0 {
		a.answer("references to review:")
		for _, r := range v.ReviewReferences {
			a.answer("  %s", r)
		}
	}
}

// findReferences lists file:line of every line in CLAUDE.md and .anthill/**/*.md
// that mentions a retired mechanism. It never edits.
func findReferences(root string) []string {
	out := []string{}
	scan := func(path string) {
		f, err := os.Open(path)
		if err != nil {
			return
		}
		defer f.Close()
		rel, _ := filepath.Rel(root, path)
		rel = filepath.ToSlash(rel)
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 1024*1024), 16*1024*1024)
		n := 0
		for sc.Scan() {
			n++
			for _, needle := range referenceNeedles {
				if strings.Contains(sc.Text(), needle) {
					out = append(out, rel+":"+strconv.Itoa(n))
					break
				}
			}
		}
	}
	scan(filepath.Join(root, "CLAUDE.md"))
	_ = filepath.WalkDir(filepath.Join(root, ".anthill"), func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(strings.ToLower(d.Name()), ".md") {
			return nil
		}
		scan(p)
		return nil
	})
	return out
}
