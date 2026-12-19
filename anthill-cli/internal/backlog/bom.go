package backlog

import "bytes"

// StripBOM removes a leading UTF-8 byte-order mark from user-input file content.
func StripBOM(b []byte) []byte {
	return bytes.TrimPrefix(b, []byte{0xEF, 0xBB, 0xBF})
}
