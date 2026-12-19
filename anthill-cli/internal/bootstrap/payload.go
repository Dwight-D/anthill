package bootstrap

import (
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"sort"
)

// PayloadFiles returns every regular file in the embedded template payload as a
// sorted list of slash-separated install paths rooted at the payload top (e.g.
// ".anthill/README.md", "CLAUDE.template.md"). Directories are not included;
// empty payload directories are represented by their .gitkeep / .gitignore
// marker files.
func PayloadFiles() ([]string, error) {
	tfs := TemplateFS()
	var files []string
	err := fs.WalkDir(tfs, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		files = append(files, p)
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	return files, nil
}

// PayloadDirs returns every directory in the embedded payload (excluding the
// "." root) as sorted slash paths. Used by doctor's structure check.
func PayloadDirs() ([]string, error) {
	tfs := TemplateFS()
	var dirs []string
	err := fs.WalkDir(tfs, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && p != "." {
			dirs = append(dirs, p)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Strings(dirs)
	return dirs, nil
}

// ReadTemplateFile returns the pristine bytes of the payload file at slash-path
// p (rooted at the payload top).
func ReadTemplateFile(p string) ([]byte, error) {
	return fs.ReadFile(TemplateFS(), p)
}

// frameworkInvariantFiles are the template paths whose content is identical in
// every installation: framework-owned, free of per-project fill-ins, and
// stateless. `anthill init` brings them up to the template when they are
// pristine legacy copies and keeps them when locally edited. The list is a
// curated allowlist: runtime-state files (CHANGELOG.md, LOG.md, decisions.md,
// agenda.md) and the inert .gitkeep / .gitignore markers are never in it.
var frameworkInvariantFiles = []string{
	".anthill/README.md",
	".anthill/backlog/README.md",
	".anthill/dispatch/README.md",
	".anthill/escalations/README.md",
	".anthill/supervisor/brief-template.md",
	".anthill/supervisor/scratchpad/README.md",
}

// FrameworkInvariantFiles returns the framework-invariant install paths,
// sorted.
func FrameworkInvariantFiles() []string {
	out := append([]string(nil), frameworkInvariantFiles...)
	sort.Strings(out)
	return out
}

// IsFrameworkInvariant reports whether the install path p is a
// framework-invariant file.
func IsFrameworkInvariant(p string) bool {
	for _, f := range frameworkInvariantFiles {
		if f == p {
			return true
		}
	}
	return false
}

// InsideGitRepo reports whether dir (or any ancestor) contains a ".git" entry
// (a directory for a normal repo, or a file for a worktree/submodule).
func InsideGitRepo(dir string) bool {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return false
	}
	for {
		if _, err := os.Stat(filepath.Join(abs, ".git")); err == nil {
			return true
		}
		parent := filepath.Dir(abs)
		if parent == abs {
			return false
		}
		abs = parent
	}
}

// filesEqual reports whether two byte slices are identical.
func filesEqual(a, b []byte) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// atomicWrite writes data to path via a temp file + rename in the same
// directory, creating parent directories as needed. On Windows, rename fails if
// the destination exists, so an existing target is removed first.
func atomicWrite(path string, data []byte, perm os.FileMode) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".anthill-init-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	// Best-effort mode set (a no-op meaningful only on Unix).
	_ = os.Chmod(tmpName, perm)
	if runtime.GOOS == "windows" {
		_ = os.Remove(path)
	}
	return os.Rename(tmpName, path)
}
