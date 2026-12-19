// Package legacy identifies files that the pre-0.16 anthill CLI installed
// verbatim. blobs.txt lists "<git blob sha1> <install path>" for every version
// of every such file; a file is a legacy blob when the git blob hash of its
// bytes, or of its bytes with CRLF normalised to LF, is listed for its path.
// A file that matches nothing is treated as locally edited by callers, so an
// unknown version is always kept, never deleted.
package legacy

import (
	"bytes"
	"crypto/sha1"
	_ "embed"
	"encoding/hex"
	"strconv"
	"strings"
	"sync"
)

//go:embed blobs.txt
var blobsTxt string

var (
	once  sync.Once
	table map[string]map[string]bool // install path -> set of blob hashes
)

func load() {
	table = map[string]map[string]bool{}
	for _, line := range strings.Split(blobsTxt, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		sum, path, ok := strings.Cut(line, " ")
		if !ok {
			continue
		}
		path = strings.TrimSpace(path)
		if table[path] == nil {
			table[path] = map[string]bool{}
		}
		table[path][sum] = true
	}
}

// BlobHash returns the git blob sha1 of data, as `git hash-object` prints it.
func BlobHash(data []byte) string {
	h := sha1.New()
	h.Write([]byte("blob " + strconv.Itoa(len(data)) + "\x00"))
	h.Write(data)
	return hex.EncodeToString(h.Sum(nil))
}

// Match reports whether data is a legacy blob of the install path p (slash
// separated, relative to the installation root): its git blob hash, or the
// hash of its CRLF-normalised form, is listed for p.
func Match(p string, data []byte) bool {
	once.Do(load)
	set := table[p]
	if len(set) == 0 {
		return false
	}
	if set[BlobHash(data)] {
		return true
	}
	if bytes.Contains(data, []byte("\r\n")) {
		return set[BlobHash(bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n")))]
	}
	return false
}

// Known reports whether p has any legacy blob listed.
func Known(p string) bool {
	once.Do(load)
	return len(table[p]) > 0
}

// Paths returns every install path that has a legacy blob listed, unsorted.
func Paths() []string {
	once.Do(load)
	out := make([]string, 0, len(table))
	for p := range table {
		out = append(out, p)
	}
	return out
}
