package cli

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

const defaultHarnessPort = 4711

// serveOpts are the inputs of buildServeCommand. The func fields are seams so
// unit tests need no real node or harness checkout.
type serveOpts struct {
	Root       string // directory containing .anthill ("" when none was found)
	HarnessDir string // --harness-dir
	EnvDir     string // ANTHILL_HARNESS_DIR
	Runs       string // --runs ("" = default)
	Port       int
	Home       string

	LookPath    func(string) (string, error)
	NodeVersion func(nodePath string) (string, error) // "v24.1.0"
	Exists      func(path string) bool
}

// serveCmd is the command line to run.
type serveCmd struct {
	Path string
	Args []string
	Dir  string
	Env  []string // extra environment: PATH prefix applied by the caller
	Runs string
}

var nodeMajorRe = regexp.MustCompile(`^v?(\d+)\.`)

func nodeMajor(v string) int {
	m := nodeMajorRe.FindStringSubmatch(strings.TrimSpace(v))
	if m == nil {
		return 0
	}
	n, _ := strconv.Atoi(m[1])
	return n
}

// findNode returns a Node >= 24: node on PATH, else ~/.local/node/current/bin/node.
func findNode(o serveOpts) (string, error) {
	var tried []string
	if p, err := o.LookPath("node"); err == nil {
		v, verr := o.NodeVersion(p)
		if verr == nil && nodeMajor(v) >= 24 {
			return p, nil
		}
		if verr != nil {
			tried = append(tried, fmt.Sprintf("node on PATH at %s (version unreadable: %v)", p, verr))
		} else {
			tried = append(tried, fmt.Sprintf("node on PATH at %s is %s", p, strings.TrimSpace(v)))
		}
	} else {
		tried = append(tried, "no node on PATH")
	}
	fb := filepath.Join(o.Home, ".local", "node", "current", "bin", "node")
	if o.Exists(fb) {
		v, verr := o.NodeVersion(fb)
		if verr == nil && nodeMajor(v) >= 24 {
			return fb, nil
		}
		if verr != nil {
			tried = append(tried, fmt.Sprintf("fallback %s (version unreadable: %v)", fb, verr))
		} else {
			tried = append(tried, fmt.Sprintf("fallback %s is %s", fb, strings.TrimSpace(v)))
		}
	} else {
		tried = append(tried, "fallback "+fb+" does not exist")
	}
	return "", &Error{Exit: 1, Code: "no_node",
		Message: "harness serve needs Node >= 24; looked for: " + strings.Join(tried, "; ")}
}

// findHarnessDir resolves the harness directory (must contain src/cli.ts).
func findHarnessDir(o serveOpts) (string, error) {
	var cands []string
	if o.HarnessDir != "" {
		cands = append(cands, o.HarnessDir)
	}
	if o.EnvDir != "" {
		cands = append(cands, o.EnvDir)
	}
	if o.Root != "" {
		cands = append(cands, filepath.Join(o.Root, "anthill-harness"),
			filepath.Join(filepath.Dir(o.Root), "anthill-harness"))
	}
	for _, c := range cands {
		if o.Exists(filepath.Join(c, "src", "cli.ts")) {
			return c, nil
		}
		if o.HarnessDir != "" && c == o.HarnessDir {
			break // an explicit flag is not silently replaced
		}
	}
	if len(cands) == 0 {
		cands = append(cands, "(none: no --harness-dir, no ANTHILL_HARNESS_DIR, no .anthill root)")
	}
	return "", &Error{Exit: 1, Code: "no_harness",
		Message: "harness directory not found; looked for src/cli.ts in: " + strings.Join(cands, ", ") +
			" (pass --harness-dir or set ANTHILL_HARNESS_DIR)"}
}

// buildServeCommand builds the node command line that starts the inspector.
func buildServeCommand(o serveOpts) (serveCmd, error) {
	dir, err := findHarnessDir(o)
	if err != nil {
		return serveCmd{}, err
	}
	node, err := findNode(o)
	if err != nil {
		return serveCmd{}, err
	}
	runs := o.Runs
	if runs == "" {
		def := filepath.Join(o.Home, "code", "harness-runs")
		if !o.Exists(def) {
			return serveCmd{}, usageErr("harness serve needs --runs <dir> (default " + def + " does not exist)")
		}
		runs = def
	}
	port := o.Port
	if port == 0 {
		port = defaultHarnessPort
	}
	return serveCmd{
		Path: node,
		Args: []string{"--import", "tsx", "src/cli.ts", "serve", "--runs", runs, "--port", strconv.Itoa(port)},
		Dir:  dir,
		Env:  []string{"PATH=" + filepath.Dir(node) + string(os.PathListSeparator) + os.Getenv("PATH")},
		Runs: runs,
	}, nil
}

// runServeProgram runs the built command in the foreground. A seam var for tests.
var runServeProgram = func(c serveCmd) error {
	cmd := exec.Command(c.Path, c.Args...)
	cmd.Dir = c.Dir
	cmd.Env = append(os.Environ(), c.Env...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}

func (a *App) newHarnessServeCommand() *cobra.Command {
	var runs, harnessDir string
	var port int
	cmd := &cobra.Command{
		Use:   "serve",
		Short: "Start the harness inspector server (this machine only)",
		Long: "serve starts the harness inspector server in the foreground, on 127.0.0.1\n" +
			"only, so `harness watch` and `harness summary` can read it. Stop it with ctrl-c.\n\n" +
			"--runs <dir>        the harness runs root (default ~/code/harness-runs when it exists)\n" +
			"--port <n>          port to listen on (default 4711)\n" +
			"--harness-dir <dir> the anthill-harness checkout; default: ANTHILL_HARNESS_DIR, then\n" +
			"                    anthill-harness/ in the .anthill root, then beside it\n\n" +
			"Node: needs Node >= 24; uses `node` on PATH when it is, else\n" +
			"~/.local/node/current/bin/node. When nothing usable is found the error names\n" +
			"what was looked for. If an inspector already answers on the port, serve says\n" +
			"so and exits 0.",
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			home, _ := os.UserHomeDir()
			root, _ := a.resolveRoot()
			if !cmd.Flags().Changed("port") {
				port = defaultHarnessPort
			}
			o := serveOpts{
				Root: root, HarnessDir: harnessDir, EnvDir: os.Getenv("ANTHILL_HARNESS_DIR"),
				Runs: runs, Port: port, Home: home,
				LookPath: exec.LookPath,
				NodeVersion: func(p string) (string, error) {
					out, err := exec.Command(p, "--version").Output()
					return string(out), err
				},
				Exists: func(p string) bool { _, err := os.Stat(p); return err == nil },
			}
			c, err := buildServeCommand(o)
			if err != nil {
				return err
			}
			if ic, ierr := inspector.New(fmt.Sprintf("http://127.0.0.1:%d", port)); ierr == nil {
				ctx, cancel := context.WithTimeout(cmd.Context(), 2*time.Second)
				_, lerr := ic.ListRuns(ctx)
				cancel()
				if lerr == nil {
					fmt.Fprintf(a.out, "an inspector is already serving on http://127.0.0.1:%d\n", port)
					return nil
				}
			}
			if err := runServeProgram(c); err != nil {
				if ee, ok := err.(*exec.ExitError); ok {
					return &Error{Exit: ee.ExitCode(), Code: "serve_failed", Message: "harness server exited: " + err.Error()}
				}
				return internalErr("starting harness server: " + err.Error())
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&runs, "runs", "", "harness runs root (default ~/code/harness-runs)")
	cmd.Flags().IntVar(&port, "port", defaultHarnessPort, "port to listen on")
	cmd.Flags().StringVar(&harnessDir, "harness-dir", "", "anthill-harness directory (default: ANTHILL_HARNESS_DIR, then beside the .anthill root)")
	return cmd
}
