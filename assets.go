// Package anthill carries the non-Go assets the anthill binary embeds: the
// plugin's skills, the per-project template, and the plugin manifest. It sits
// at the module root because go:embed patterns cannot leave the embedding
// package's directory.
package anthill

import (
	"embed"
	"io/fs"
)

// skillsFS embeds the plugin's skills. The `all:` prefix includes dotfiles.
//
//go:embed all:anthill-claude/skills
var skillsFS embed.FS

// templateFS embeds the per-project template, stored with dot- names.
//
//go:embed all:anthill-fw/template
var templateFS embed.FS

// PluginManifest is the plugin's plugin.json; its "version" field is the
// version of the CLI and the plugin.
//
//go:embed anthill-claude/.claude-plugin/plugin.json
var PluginManifest []byte

// Skills returns the plugin's skills directory, rooted so paths read
// "<skill>/SKILL.md".
func Skills() fs.FS {
	sub, err := fs.Sub(skillsFS, "anthill-claude/skills")
	if err != nil {
		panic(err) // unreachable: compile-time embedded directory
	}
	return sub
}

// Template returns the per-project template as stored (dot- names), rooted at
// the template directory.
func Template() fs.FS {
	sub, err := fs.Sub(templateFS, "anthill-fw/template")
	if err != nil {
		panic(err) // unreachable: compile-time embedded directory
	}
	return sub
}
