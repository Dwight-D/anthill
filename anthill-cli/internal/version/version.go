// Package version exposes the Anthill CLI build version.
package version

import (
	"encoding/json"

	anthill "github.com/Dwight-D/anthill"
)

// Version is the semantic version of the anthill CLI. It is the "version"
// field of the plugin manifest embedded in the binary: the CLI and the plugin
// share one version.
var Version = fromManifest(anthill.PluginManifest)

func fromManifest(manifest []byte) string {
	var m struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(manifest, &m); err != nil || m.Version == "" {
		return "0.0.0"
	}
	return m.Version
}

// String returns a human-readable version string for the anthill CLI.
func String() string {
	return "anthill " + Version
}
