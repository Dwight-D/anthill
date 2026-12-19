package backlog

import (
	"bytes"
	"testing"
)

func TestStripBOM(t *testing.T) {
	bom := []byte{0xEF, 0xBB, 0xBF}
	cases := map[string]struct{ in, want []byte }{
		"leading bom":    {append(append([]byte{}, bom...), "- a\n- b\n"...), []byte("- a\n- b\n")},
		"no bom":         {[]byte("- a\n"), []byte("- a\n")},
		"empty":          {[]byte{}, []byte{}},
		"nil":            {nil, nil},
		"only bom":       {bom, []byte{}},
		"inner bom kept": {append([]byte("a"), bom...), append([]byte("a"), bom...)},
		"double bom":     {append(append([]byte{}, append(bom, bom...)...), 'x'), append(append([]byte{}, bom...), 'x')},
	}
	for name, c := range cases {
		got := StripBOM(c.in)
		if !bytes.Equal(got, c.want) {
			t.Errorf("%s: got %q want %q", name, got, c.want)
		}
	}
}
