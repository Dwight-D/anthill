// Package lock implements the self-serve edit lock for a shared file: one
// directory per file under .anthill/locks/, created atomically with mkdir,
// holding the holder's name. The layout is shared with the legacy bash script.
package lock

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Dir is the lock directory relative to the installation root.
const Dir = ".anthill/locks"

// DefaultStaleMin is the stale threshold in minutes when ANTHILL_LOCK_STALE_MIN
// is unset or invalid.
const DefaultStaleMin = 30

const gitignore = "*\n!.gitignore\n"

// Outcome of a claim or release.
type Outcome string

const (
	Claimed   Outcome = "claimed"
	Already   Outcome = "already-yours"
	TookOver  Outcome = "took-over-stale"
	Held      Outcome = "held"
	Released  Outcome = "released"
	NotHeld   Outcome = "not-held"
	NotReleas Outcome = "held-by-other"
)

// Result describes a claim or release.
type Result struct {
	File    string  `json:"file"`
	Worker  string  `json:"worker"`
	Outcome Outcome `json:"outcome"`
	Holder  string  `json:"holder,omitempty"`  // current/previous holder when relevant
	AgeMin  int     `json:"age_min,omitempty"` // age of the lock found
}

// Entry is one held lock.
type Entry struct {
	File   string `json:"file"`
	Holder string `json:"holder"`
	AgeMin int    `json:"age_min"`
}

// Locks operates on the locks of one installation root.
type Locks struct {
	Root     string
	StaleMin int
	now      func() time.Time
}

// New returns Locks for root, reading ANTHILL_LOCK_STALE_MIN.
func New(root string) *Locks {
	stale := DefaultStaleMin
	if v := os.Getenv("ANTHILL_LOCK_STALE_MIN"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			stale = n
		}
	}
	return &Locks{Root: root, StaleMin: stale, now: time.Now}
}

func (l *Locks) dir() string { return filepath.Join(l.Root, filepath.FromSlash(Dir)) }

// Key encodes a file path: relative to the root, with "/" as "__". Backslashes
// and absolute paths inside the root are normalised.
func (l *Locks) Key(file string) string {
	p := strings.ReplaceAll(file, `\`, "/")
	roots := []string{strings.ReplaceAll(l.Root, `\`, "/")}
	if abs, err := filepath.Abs(l.Root); err == nil {
		roots = append(roots, filepath.ToSlash(abs))
		if ev, err := filepath.EvalSymlinks(abs); err == nil {
			roots = append(roots, filepath.ToSlash(ev))
		}
	}
	for _, r := range roots {
		r = strings.TrimRight(r, "/")
		if r != "" && strings.HasPrefix(p, r+"/") {
			p = p[len(r)+1:]
			break
		}
	}
	for strings.HasPrefix(p, "./") {
		p = p[2:]
	}
	return strings.ReplaceAll(p, "/", "__")
}

// fileOf is the inverse of Key for display.
func fileOf(key string) string { return strings.ReplaceAll(key, "__", "/") }

func (l *Locks) ageMin(dir string) (int, error) {
	fi, err := os.Stat(dir)
	if err != nil {
		return 0, err
	}
	d := l.now().Sub(fi.ModTime())
	if d < 0 {
		d = 0
	}
	return int(d / time.Minute), nil
}

func readHolder(dir string) string {
	b, err := os.ReadFile(filepath.Join(dir, "holder"))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func writeHolder(dir, worker string) error {
	return os.WriteFile(filepath.Join(dir, "holder"), []byte(worker+"\n"), 0o644)
}

func touch(dir string) {
	t := time.Now()
	_ = os.Chtimes(dir, t, t)
}

// Claim takes the lock on file for worker.
func (l *Locks) Claim(file, worker string) (*Result, error) {
	if err := os.MkdirAll(l.dir(), 0o755); err != nil {
		return nil, err
	}
	gi := filepath.Join(l.dir(), ".gitignore")
	if _, err := os.Stat(gi); err != nil {
		if err := os.WriteFile(gi, []byte(gitignore), 0o644); err != nil {
			return nil, err
		}
	}
	res := &Result{File: file, Worker: worker}
	d := filepath.Join(l.dir(), l.Key(file))
	err := os.Mkdir(d, 0o755)
	if err == nil {
		if err := writeHolder(d, worker); err != nil {
			return nil, err
		}
		res.Outcome = Claimed
		return res, nil
	}
	if !errors.Is(err, os.ErrExist) {
		return nil, err
	}
	holder := readHolder(d)
	res.Holder = holder
	if holder == worker {
		touch(d)
		res.Outcome = Already
		return res, nil
	}
	age, err := l.ageMin(d)
	if err != nil {
		return nil, err
	}
	res.AgeMin = age
	if age >= l.StaleMin {
		if err := writeHolder(d, worker); err != nil {
			return nil, err
		}
		touch(d)
		res.Outcome = TookOver
		return res, nil
	}
	res.Outcome = Held
	return res, nil
}

// Release returns the lock on file held by worker.
func (l *Locks) Release(file, worker string) (*Result, error) {
	res := &Result{File: file, Worker: worker}
	d := filepath.Join(l.dir(), l.Key(file))
	if fi, err := os.Stat(d); err != nil || !fi.IsDir() {
		res.Outcome = NotHeld
		return res, nil
	}
	holder := readHolder(d)
	res.Holder = holder
	if holder != worker {
		res.Outcome = NotReleas
		return res, nil
	}
	if err := os.RemoveAll(d); err != nil {
		return nil, err
	}
	res.Outcome = Released
	return res, nil
}

// List returns every held lock, sorted by file.
func (l *Locks) List() ([]Entry, error) {
	ents, err := os.ReadDir(l.dir())
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []Entry{}, nil
		}
		return nil, err
	}
	out := []Entry{}
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		d := filepath.Join(l.dir(), e.Name())
		age, err := l.ageMin(d)
		if err != nil {
			continue
		}
		out = append(out, Entry{File: fileOf(e.Name()), Holder: readHolder(d), AgeMin: age})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].File < out[j].File })
	return out, nil
}

// Describe renders a human line for a result.
func (r *Result) Describe() string {
	h := r.Holder
	if h == "" {
		h = "unknown"
	}
	switch r.Outcome {
	case Claimed:
		return fmt.Sprintf("claimed: %s by %s", r.File, r.Worker)
	case Already:
		return fmt.Sprintf("claimed: %s by %s (already yours)", r.File, r.Worker)
	case TookOver:
		return fmt.Sprintf("claimed: %s by %s (took over a stale lock of %s, %d min old)", r.File, r.Worker, h, r.AgeMin)
	case Held:
		return fmt.Sprintf("held: %s by %s for %d min", r.File, h, r.AgeMin)
	case Released:
		return fmt.Sprintf("released: %s", r.File)
	case NotHeld:
		return fmt.Sprintf("released: %s (was not held)", r.File)
	default:
		return fmt.Sprintf("held: %s by %s, not released", r.File, h)
	}
}
