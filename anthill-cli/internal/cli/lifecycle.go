package cli

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/backlog"
	"github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap"
	"github.com/Dwight-D/anthill/anthill-cli/internal/skills"
	"github.com/Dwight-D/anthill/anthill-cli/internal/version"
)

// workstreamNameRe is the accepted shape of a --workstream name: a directory
// name under .anthill/backlog/.
var workstreamNameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)

type initView struct {
	Root          string   `json:"root"`
	DryRun        bool     `json:"dry_run"`
	Created       []string `json:"created"`
	Updated       []string `json:"updated"`
	Unchanged     []string `json:"unchanged"`
	Kept          []string `json:"kept"`
	LocallyEdited []string `json:"locally_edited"`
	Gitignore     string   `json:"gitignore"`
	KeyPrefix     string   `json:"key_prefix,omitempty"`
	Workstreams   []string `json:"workstreams"`
	InstalledWith string   `json:"installed_with,omitempty"`
}

func (a *App) newInitCommand() *cobra.Command {
	var extra []string
	var force, dryRun, withSkills bool
	var keyPrefix string
	cmd := &cobra.Command{
		Use:   "init [--key-prefix XXX] [--workstream W]... [--force] [--dry-run] [--skills]",
		Short: "Install or update the per-project Anthill template (.anthill/, .gitignore block)",
		Long: "init writes the per-project Anthill installation into the target (--root, else " +
			"ANTHILL_ROOT, else the current directory; no walk-up): the .anthill/ tree, the " +
			".gitignore framework block and, into a project that had no .anthill/, " +
			"CLAUDE.template.md. It writes no skills: they come from the anthill plugin, or " +
			"project copies via `anthill skills install`. It is idempotent: running it on an " +
			"existing installation is how a project takes template updates. Framework-invariant " +
			"files that are pristine legacy copies are updated; locally edited ones are kept " +
			"unless --force. Every other .anthill file is written when absent and never touched " +
			"afterwards.",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			target := a.rootFlag
			if target == "" {
				if env := os.Getenv("ANTHILL_ROOT"); env != "" {
					target = env
				} else {
					cwd, err := os.Getwd()
					if err != nil {
						return internalErr(err.Error())
					}
					target = cwd
				}
			}
			prefix := strings.ToUpper(strings.TrimSpace(keyPrefix))
			if prefix != "" && !backlog.ValidPrefix(prefix) {
				return usageErr("--key-prefix must be 2 to 5 letters (e.g. ANT)")
			}
			var streams []string
			for _, w := range extra {
				if w == "" {
					continue
				}
				if !workstreamNameRe.MatchString(w) || w == backlog.IntakeDir ||
					w == backlog.DoneDir || w == backlog.DiscardedDir || w == backlog.WorkDir {
					return usageErr("--workstream " + w + " is not a valid workstream name")
				}
				if !contains(streams, w) {
					streams = append(streams, w)
				}
			}
			res, err := bootstrap.Init(target, bootstrap.InitOptions{
				Force: force, DryRun: dryRun, KeyPrefix: prefix, Workstreams: streams,
			})
			if err != nil {
				return internalErr(err.Error())
			}
			var skillsRes *skills.InstallResult
			if withSkills {
				var serr error
				skillsRes, serr = skills.Install(target, skills.Options{Force: force, DryRun: dryRun})
				if serr != nil {
					return internalErr(serr.Error())
				}
			}
			refusedErr := func() error {
				if skillsRes != nil && len(skillsRes.Refused) > 0 {
					return conflictErr("skills with locally edited files were not installed (--force overwrites): " +
						strings.Join(skillsRes.Refused, ", "))
				}
				return nil
			}
			if a.json {
				if skillsRes != nil {
					if err := a.emitJSON(map[string]any{"init": initView{
						Root: target, DryRun: dryRun, Created: orEmpty(res.Created), Updated: orEmpty(res.Updated),
						Unchanged: orEmpty(res.Unchanged), Kept: orEmpty(res.Kept), LocallyEdited: orEmpty(res.LocallyEdited),
						Gitignore: res.Gitignore, KeyPrefix: res.KeyPrefix, Workstreams: orEmpty(res.Workstreams),
						InstalledWith: res.InstalledWith}, "skills": skillsRes}); err != nil {
						return err
					}
					return refusedErr()
				}
				return a.emitJSON(initView{
					Root:          target,
					DryRun:        dryRun,
					Created:       orEmpty(res.Created),
					Updated:       orEmpty(res.Updated),
					Unchanged:     orEmpty(res.Unchanged),
					Kept:          orEmpty(res.Kept),
					LocallyEdited: orEmpty(res.LocallyEdited),
					Gitignore:     res.Gitignore,
					KeyPrefix:     res.KeyPrefix,
					Workstreams:   orEmpty(res.Workstreams),
					InstalledWith: res.InstalledWith,
				})
			}
			a.printInitManifest(target, res, dryRun)
			if skillsRes != nil {
				a.printInstall(skillsRes, dryRun)
			}
			return refusedErr()
		},
	}
	cmd.Flags().StringArrayVar(&extra, "workstream", nil, "create an extra workstream and add it to sweep-order (repeatable)")
	cmd.Flags().BoolVar(&force, "force", false, "overwrite locally edited framework-invariant files")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "compute and print the manifest without writing anything")
	cmd.Flags().BoolVar(&withSkills, "skills", false, "also write project copies of the skills (anthill skills install)")
	cmd.Flags().StringVar(&keyPrefix, "key-prefix", "", "item key prefix, 2-5 letters (default: first three letters of the root dir name)")
	return cmd
}

func (a *App) printInitManifest(target string, r *bootstrap.InitResult, dryRun bool) {
	prefix := ""
	if dryRun {
		prefix = "(dry-run) "
	}
	a.answer("%sinit %s: %d created, %d updated, %d kept, %d locally edited, %d unchanged",
		prefix, target, len(r.Created), len(r.Updated), len(r.Kept), len(r.LocallyEdited), len(r.Unchanged))
	for _, p := range r.Created {
		a.answer("  + %s", p)
	}
	for _, p := range r.Updated {
		a.answer("  ~ %s (updated to the template)", p)
	}
	for _, p := range r.Kept {
		a.answer("  = %s (kept: project file differs from the template)", p)
	}
	for _, p := range r.LocallyEdited {
		a.answer("  ! %s (locally edited: kept; --force overwrites)", p)
	}
	switch r.Gitignore {
	case bootstrap.GitignoreSkipped:
		a.answer("  . .gitignore: skipped (%s)", r.GitignoreNote)
	default:
		a.answer("  . .gitignore: %s", r.Gitignore)
	}
	if r.KeyPrefix != "" {
		a.answer("  key-prefix: %s", r.KeyPrefix)
	}
	if r.InstalledWith != "" {
		a.answer("  installed-with: %s", r.InstalledWith)
	}
	a.answer("Skills: the anthill plugin (`/plugin marketplace add Dwight-D/anthill`, " +
		"`/plugin install anthill@anthill`), or `anthill skills install` for project copies.")
}

// severity classifies how an unhealthy check affects the doctor exit code.
type severity int

const (
	sevHard   severity = iota // unhealthy → fails doctor unconditionally
	sevStrict                 // unhealthy → fails only under --strict
	sevInfo                   // informational; never fails doctor
)

// checkResult is one doctor check. Section is "A" (install integrity) or "B"
// (runtime data integrity). The severity governs exit but is not serialized.
type checkResult struct {
	Section string `json:"section"`
	Name    string `json:"name"`
	OK      bool   `json:"ok"`
	Detail  string `json:"detail"`
	sev     severity
}

func (a *App) newDoctorCommand() *cobra.Command {
	var strict bool
	cmd := &cobra.Command{
		Use:   "doctor",
		Short: "Install-integrity + runtime data health check (read-only)",
		Long: "doctor reports two labeled sections: Section A checks install integrity " +
			"(expected .anthill/ structure, remaining derivation placeholders, framework-invariant " +
			"files against the template, project skill copies) and Section B checks " +
			"runtime data integrity (discoverable tree, config present, sweep order, backlog " +
			"and escalation validity). --strict also fails on remaining placeholders.",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			root, rerr := a.resolveRoot()
			if rerr != nil {
				checks := []checkResult{{"B", "discoverable", false, rerr.Error(), sevHard}}
				return a.reportDoctor(checks, nil, strict)
			}
			var checks []checkResult
			checks = append(checks, a.sectionAChecks(root)...)
			bChecks, violations := a.sectionBChecks(root)
			checks = append(checks, bChecks...)
			return a.reportDoctor(checks, violations, strict)
		},
	}
	cmd.Flags().BoolVar(&strict, "strict", false, "also fail on remaining template placeholders")
	return cmd
}

// sectionAChecks builds the install-integrity checks against the template.
func (a *App) sectionAChecks(root string) []checkResult {
	var checks []checkResult

	// structure — expected .anthill/ tree present.
	if missing, err := bootstrap.CheckStructure(root); err != nil {
		checks = append(checks, checkResult{"A", "structure", false, err.Error(), sevHard})
	} else if len(missing) == 0 {
		checks = append(checks, checkResult{"A", "structure", true, "expected .anthill/ tree present", sevHard})
	} else {
		checks = append(checks, checkResult{"A", "structure", false, "missing: " + strings.Join(missing, ", "), sevHard})
	}

	// derivation status — remaining template placeholders (info unless --strict).
	if undrived, err := bootstrap.DerivationStatus(root); err != nil {
		checks = append(checks, checkResult{"A", "derivation-status", false, err.Error(), sevHard})
	} else if len(undrived) == 0 {
		checks = append(checks, checkResult{"A", "derivation-status", true, "no remaining template placeholders", sevStrict})
	} else {
		checks = append(checks, checkResult{"A", "derivation-status", false,
			fmt.Sprintf("%d file(s) still hold template placeholders: %s", len(undrived), strings.Join(undrived, ", ")), sevStrict})
	}

	checks = append(checks, a.invariantFilesCheck(root))
	checks = append(checks, a.skillsCheck(root))
	checks = append(checks, a.skillsVersionCheck(root), a.pluginCheck(), a.legacyToolsCheck(root))
	return checks
}

// invariantFilesCheck compares the framework-invariant files with the template:
// a missing file or a pristine legacy copy is a strict finding ("run anthill
// init"); a locally edited file is informational.
func (a *App) invariantFilesCheck(root string) checkResult {
	res, err := bootstrap.CheckInvariantFiles(root)
	if err != nil {
		return checkResult{"A", "invariant-files", false, err.Error(), sevHard}
	}
	var stale, edited []string
	for _, r := range res {
		switch r.State {
		case bootstrap.InvariantMissing:
			stale = append(stale, r.Path+" (missing)")
		case bootstrap.InvariantLegacy:
			stale = append(stale, r.Path+" (older template version)")
		case bootstrap.InvariantEdited:
			edited = append(edited, r.Path)
		}
	}
	switch {
	case len(stale) > 0:
		detail := "out of date — run `anthill init`: " + strings.Join(stale, ", ")
		if len(edited) > 0 {
			detail += "; locally edited: " + strings.Join(edited, ", ")
		}
		return checkResult{"A", "invariant-files", false, detail, sevStrict}
	case len(edited) > 0:
		return checkResult{"A", "invariant-files", false, "locally edited: " + strings.Join(edited, ", "), sevInfo}
	}
	return checkResult{"A", "invariant-files", true,
		fmt.Sprintf("%d framework-invariant files match the template", len(res)), sevStrict}
}

// skillsCheck reports the project's Anthill skill copies. Without a manifest a
// legacy copy is a strict finding ("run anthill migrate") and a different skill
// that uses an Anthill name is informational.
func (a *App) skillsCheck(root string) checkResult {
	if m, found, err := skills.LoadManifest(root); err != nil {
		return checkResult{"A", "skills", false, "unreadable .anthill/skills.json: " + err.Error(), sevHard}
	} else if found {
		var bad []string
		for p, h := range m.Files {
			data, rerr := os.ReadFile(filepath.Join(root, filepath.FromSlash(p)))
			switch {
			case rerr != nil:
				bad = append(bad, p+" (missing)")
			case skills.Hash(data) != h:
				bad = append(bad, p+" (edited)")
			}
		}
		sort.Strings(bad)
		if len(bad) > 0 {
			return checkResult{"A", "skills", false,
				"project copies differ from .anthill/skills.json — run `anthill skills install`: " + strings.Join(bad, ", "), sevHard}
		}
		return checkResult{"A", "skills", true,
			fmt.Sprintf("%d project copy file(s) match .anthill/skills.json", len(m.Files)), sevHard}
	}
	copies, err := bootstrap.CheckSkillCopies(root)
	if err != nil {
		return checkResult{"A", "skills", false, err.Error(), sevHard}
	}
	var legacyCopies, others []string
	for _, c := range copies {
		if c.State == bootstrap.SkillLegacyCopy {
			legacyCopies = append(legacyCopies, c.Name)
		} else {
			others = append(others, c.Name)
		}
	}
	switch {
	case len(legacyCopies) > 0:
		return checkResult{"A", "skills", false,
			"legacy skill copies in .claude/skills — run `anthill migrate`: " + strings.Join(legacyCopies, ", "), sevStrict}
	case len(others) > 0:
		return checkResult{"A", "skills", false,
			"other skill(s) use an Anthill skill name: " + strings.Join(others, ", "), sevInfo}
	}
	return checkResult{"A", "skills", true, "no project skill copies (plugin mode)", sevHard}
}

// sectionBChecks builds the runtime data-integrity checks. It also returns the
// backlog violations behind the backlog-valid check: the same rule set and
// listing as `anthill backlog validate`.
func (a *App) sectionBChecks(root string) ([]checkResult, []backlog.Violation) {
	var violations []backlog.Violation
	var checks []checkResult
	checks = append(checks, checkResult{"B", "discoverable", true, root, sevHard})

	store := backlog.NewStore(root)
	cfg := filepath.Join(root, ".anthill", "backlog", "workstreams.md")
	if _, err := os.Stat(cfg); err == nil {
		checks = append(checks, checkResult{"B", "config-present", true, "workstreams.md found", sevHard})
	} else {
		checks = append(checks, checkResult{"B", "config-present", false, "missing workstreams.md", sevHard})
	}

	listed, err := store.ListedSweepOrder()
	if err != nil {
		checks = append(checks, checkResult{"B", "sweep-order", false, err.Error(), sevHard})
	} else {
		missing := []string{}
		for _, w := range listed {
			if ok, _ := store.IsWorkstream(w); !ok {
				missing = append(missing, w)
			}
		}
		if len(missing) == 0 {
			checks = append(checks, checkResult{"B", "sweep-order", true, "all sweep-order streams have dirs", sevHard})
		} else {
			checks = append(checks, checkResult{"B", "sweep-order", false, "no dir for: " + strings.Join(missing, ", "), sevHard})
		}
	}

	res, err := store.Validate(false)
	if err != nil {
		checks = append(checks, checkResult{"B", "backlog-valid", false, err.Error(), sevHard})
	} else {
		violations = res.Violations
		if res.OK {
			checks = append(checks, checkResult{"B", "backlog-valid", true, fmt.Sprintf("%d items clean", res.Checked), sevHard})
		} else {
			checks = append(checks, checkResult{"B", "backlog-valid", false,
				fmt.Sprintf("%d violation(s) in %d items (listed below; same rules as 'anthill backlog validate')", len(res.Violations), res.Checked), sevHard})
		}
		// change-type vocabulary: advisory only. An item using a change-type
		// outside the project's declared set warns but never fails doctor —
		// the vocabulary is the project's to own (declared in workstreams.md).
		if len(res.Warnings) == 0 {
			checks = append(checks, checkResult{"B", "change-type-vocab", true, "all change-types within declared vocabulary", sevInfo})
		} else {
			var ids []string
			for _, w := range res.Warnings {
				ids = append(ids, w.ID)
			}
			checks = append(checks, checkResult{"B", "change-type-vocab", false,
				fmt.Sprintf("%d item(s) use an undeclared change-type: %s", len(res.Warnings), strings.Join(ids, ", ")), sevInfo})
		}
	}

	estore, _ := a.escalationStore()
	problems, err := estore.ValidateWellFormed()
	if err != nil {
		checks = append(checks, checkResult{"B", "escalations-valid", false, err.Error(), sevHard})
	} else if len(problems) == 0 {
		checks = append(checks, checkResult{"B", "escalations-valid", true, "records well-formed", sevHard})
	} else {
		checks = append(checks, checkResult{"B", "escalations-valid", false, strings.Join(problems, "; "), sevHard})
	}

	unapplied, err := estore.UnappliedAnswered()
	if err != nil {
		checks = append(checks, checkResult{"B", "escalations-applied", false, err.Error(), sevHard})
	} else if len(unapplied) == 0 {
		checks = append(checks, checkResult{"B", "escalations-applied", true, "no answered-but-unapplied records", sevHard})
	} else {
		checks = append(checks, checkResult{"B", "escalations-applied", false, "answered but unapplied: " + strings.Join(unapplied, ", "), sevHard})
	}
	return checks, violations
}

func (a *App) reportDoctor(checks []checkResult, violations []backlog.Violation, strict bool) error {
	if violations == nil {
		violations = []backlog.Violation{}
	}
	fail := false
	for _, c := range checks {
		if c.OK {
			continue
		}
		switch c.sev {
		case sevHard:
			fail = true
		case sevStrict:
			if strict {
				fail = true
			}
		}
	}
	if a.json {
		if err := a.emitJSON(map[string]any{"ok": !fail, "checks": checks, "violations": violations}); err != nil {
			return err
		}
	} else {
		a.printDoctorSections(checks, violations, strict)
	}
	if fail {
		return &Error{Exit: 3, Code: "validation", Message: "doctor found integrity problems"}
	}
	return nil
}

// doctorMark renders a check's status label: "ok" when healthy, "FAIL" when it
// contributes to a non-zero exit, and "warn" when it is unhealthy but only
// informational (never fails, or fails only under --strict which is off here).
func doctorMark(c checkResult, strict bool) string {
	if c.OK {
		return "ok"
	}
	switch c.sev {
	case sevHard:
		return "FAIL"
	case sevStrict:
		if strict {
			return "FAIL"
		}
		return "warn"
	default: // sevInfo
		return "warn"
	}
}

// printDoctorSections renders the checks grouped under their two section headers.
func (a *App) printDoctorSections(checks []checkResult, violations []backlog.Violation, strict bool) {
	sections := []struct{ key, label string }{
		{"A", "Section A — install integrity"},
		{"B", "Section B — runtime data integrity"},
	}
	for _, sec := range sections {
		printed := false
		for _, c := range checks {
			if c.Section != sec.key {
				continue
			}
			if !printed {
				a.answer("%s", sec.label)
				printed = true
			}
			a.answer("  [%s] %s: %s", doctorMark(c, strict), c.Name, c.Detail)
			if c.Name == "backlog-valid" {
				for _, v := range violations {
					a.answer("      %s", v.String())
				}
			}
		}
	}
}

func (a *App) newValidateCommand() *cobra.Command {
	var strict bool
	cmd := &cobra.Command{
		Use:   "validate",
		Short: "Validate the whole tree (backlog + escalations)",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			store, err := a.backlogStore()
			if err != nil {
				return err
			}
			res, err := store.Validate(strict)
			if err != nil {
				return wrapStoreErr(err)
			}
			estore, _ := a.escalationStore()
			problems, eerr := estore.ValidateWellFormed()
			if eerr != nil {
				return internalErr(eerr.Error())
			}
			ok := res.OK && len(problems) == 0
			if a.json {
				if jerr := a.emitJSON(map[string]any{
					"ok":                  ok,
					"checked":             res.Checked,
					"violations":          res.Violations,
					"warnings":            res.Warnings,
					"escalation_problems": problems,
				}); jerr != nil {
					return jerr
				}
			} else {
				for _, v := range res.Violations {
					a.answer("%s", v.String())
				}
				for _, p := range problems {
					a.answer("escalation: %s", p)
				}
				// Warnings are advisory — printed regardless of ok, never affect exit.
				for _, w := range res.Warnings {
					a.answer("warn: %s", w.String())
				}
				if ok {
					a.note("ok: %d backlog items, escalations well-formed", res.Checked)
				}
			}
			if !ok {
				return validationErr("tree validation found violations")
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&strict, "strict", false, "promote warnings (change-type vocabulary) to violations")
	return cmd
}

func contains(s []string, v string) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// skillsVersionCheck compares the manifest version with the CLI version.
func (a *App) skillsVersionCheck(root string) checkResult {
	m, found, err := skills.LoadManifest(root)
	switch {
	case err != nil:
		return checkResult{"A", "skills-version", false, err.Error(), sevInfo}
	case !found:
		return checkResult{"A", "skills-version", true, "no project copies (no manifest)", sevInfo}
	case m.Version != version.Version:
		return checkResult{"A", "skills-version", false,
			fmt.Sprintf("project copies were installed with anthill %s, CLI is %s — run `anthill skills install`", m.Version, version.Version), sevInfo}
	}
	return checkResult{"A", "skills-version", true, "project copies match CLI version " + version.Version, sevInfo}
}

// pluginCheck reports the anthill plugin records of the user's Claude Code
// installation ($CLAUDE_CONFIG_DIR/plugins/installed_plugins.json).
func (a *App) pluginCheck() checkResult {
	dir := os.Getenv("CLAUDE_CONFIG_DIR")
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return checkResult{"A", "plugin", true, "no home directory; plugin records not checked", sevInfo}
		}
		dir = filepath.Join(home, ".claude")
	}
	data, err := os.ReadFile(filepath.Join(dir, "plugins", "installed_plugins.json"))
	if err != nil {
		return checkResult{"A", "plugin", true, "no installed_plugins.json: anthill plugin not installed", sevInfo}
	}
	var doc struct {
		Plugins map[string][]struct {
			Scope   string `json:"scope"`
			Version string `json:"version"`
		} `json:"plugins"`
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return checkResult{"A", "plugin", false, "unreadable installed_plugins.json: " + err.Error(), sevInfo}
	}
	var ids []string
	for id := range doc.Plugins {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var found, problems []string
	for _, id := range ids {
		name, _, _ := strings.Cut(id, "@")
		switch name {
		case "anthill":
			for _, rec := range doc.Plugins[id] {
				found = append(found, fmt.Sprintf("%s scope=%s version=%s", id, rec.Scope, rec.Version))
				if rec.Version != version.Version {
					problems = append(problems, fmt.Sprintf("%s version %s differs from CLI %s", id, rec.Version, version.Version))
				}
			}
		case "anthill-claude":
			problems = append(problems, "leftover plugin "+id+" (replaced by anthill@anthill)")
		}
	}
	if len(found) == 0 && len(problems) == 0 {
		return checkResult{"A", "plugin", true, "anthill plugin not installed", sevInfo}
	}
	detail := strings.Join(found, "; ")
	if len(problems) > 0 {
		if detail != "" {
			detail += "; "
		}
		return checkResult{"A", "plugin", false, detail + strings.Join(problems, "; "), sevInfo}
	}
	return checkResult{"A", "plugin", true, detail, sevInfo}
}

// legacyToolsCheck flags the pre-0.16 tools/ scripts that `anthill migrate`
// removes.
func (a *App) legacyToolsCheck(root string) checkResult {
	var present []string
	for _, t := range legacyTools {
		if _, err := os.Stat(filepath.Join(root, filepath.FromSlash(t))); err == nil {
			present = append(present, t)
		}
	}
	if len(present) == 0 {
		return checkResult{"A", "legacy-tools", true, "no legacy tools/ scripts", sevInfo}
	}
	return checkResult{"A", "legacy-tools", false, "legacy script(s) — run `anthill migrate`: " + strings.Join(present, ", "), sevInfo}
}
