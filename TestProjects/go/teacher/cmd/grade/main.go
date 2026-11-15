// Command grade grades the Go warm-up lab.
//
// The grader config's setup command installs the Go toolchain into the setup image, and the
// step's build command compiles this program once (go build -o bin/grade ./cmd/grade). Each
// run copies the student's solution.go next to testdata/solution_test.go in a scratch module
// and runs `go test -json` with the network and toolchain downloads turned off.
//
// Usage: grader/bin/grade grader/input.json
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

type input struct {
	Points float64 `json:"points"`
	Paths  struct {
		Student string `json:"student"`
		Grader  string `json:"grader"`
		Output  string `json:"output"`
	} `json:"paths"`
}

// One line of `go test -json` output.
type testEvent struct {
	Action string `json:"Action"`
	Test   string `json:"Test"`
	Output string `json:"Output"`
}

func writeResult(in input, earned, possible int, feedback string) {
	if err := os.MkdirAll(filepath.Dir(in.Paths.Output), 0o755); err != nil {
		fail(err)
	}
	out, _ := json.MarshalIndent(map[string]any{
		"score":        math.Round(in.Points * float64(earned) / float64(possible)),
		"feedbackHtml": feedback,
	}, "", "  ")
	if err := os.WriteFile(in.Paths.Output, out, 0o644); err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}

func copyFile(from, to string) error {
	data, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	return os.WriteFile(to, data, 0o644)
}

func main() {
	raw, err := os.ReadFile(os.Args[1])
	if err != nil {
		fail(err)
	}
	var in input
	if err := json.Unmarshal(raw, &in); err != nil {
		fail(err)
	}

	student := filepath.Join(in.Paths.Student, "solution.go")
	if _, err := os.Stat(student); err != nil {
		writeResult(in, 0, 1, "<p>No <code>solution.go</code> was found in your submission.</p>")
		return
	}

	// The workspace and /tmp are the only writable places in the grading container
	work, err := os.MkdirTemp("", "gowork-")
	if err != nil {
		fail(err)
	}
	module := "module solution\n\ngo 1.23\n"
	if err := os.WriteFile(filepath.Join(work, "go.mod"), []byte(module), 0o644); err != nil {
		fail(err)
	}
	if err := copyFile(student, filepath.Join(work, "solution.go")); err != nil {
		fail(err)
	}
	tests := filepath.Join(in.Paths.Grader, "testdata", "solution_test.go")
	if err := copyFile(tests, filepath.Join(work, "solution_test.go")); err != nil {
		fail(err)
	}

	cmd := exec.Command("go", "test", "-json", "-count=1", ".")
	cmd.Dir = work
	tmp := os.TempDir()
	cmd.Env = append(os.Environ(),
		"GOCACHE="+filepath.Join(tmp, "gocache"),
		"GOPATH="+filepath.Join(tmp, "gopath"),
		"GOTOOLCHAIN=local", // never try to download another Go
		"GOPROXY=off",
		"GOFLAGS=-mod=mod",
		"CGO_ENABLED=0",
	)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdout, _ := cmd.Output() // A failing test exits non-zero; the events say why

	passed := map[string]bool{}
	output := map[string]*strings.Builder{}
	var buildOutput strings.Builder
	scanner := bufio.NewScanner(bytes.NewReader(stdout))
	scanner.Buffer(make([]byte, 1024*1024), 1024*1024)
	for scanner.Scan() {
		var ev testEvent
		if json.Unmarshal(scanner.Bytes(), &ev) != nil {
			buildOutput.WriteString(scanner.Text() + "\n")
			continue
		}
		if ev.Test == "" {
			if ev.Action == "output" {
				buildOutput.WriteString(ev.Output)
			}
			continue
		}
		switch ev.Action {
		case "pass":
			passed[ev.Test] = true
		case "fail":
			passed[ev.Test] = false
		case "output":
			if output[ev.Test] == nil {
				output[ev.Test] = &strings.Builder{}
			}
			output[ev.Test].WriteString(ev.Output)
		}
	}
	fmt.Print(buildOutput.String())
	fmt.Fprint(os.Stderr, stderr.String())

	if len(passed) == 0 {
		details := strings.TrimSpace(stderr.String() + "\n" + buildOutput.String())
		writeResult(in, 0, 1, "<p>Your code did not compile with the tests:</p><pre>"+html.EscapeString(details)+"</pre>")
		return
	}

	names := make([]string, 0, len(passed))
	for name := range passed {
		names = append(names, name)
	}
	sort.Strings(names)
	earned := 0
	var items strings.Builder
	for _, name := range names {
		label := "Failed"
		if passed[name] {
			label = "Passed"
			earned++
		}
		detail := ""
		if !passed[name] && output[name] != nil {
			detail = "<pre>" + html.EscapeString(strings.TrimSpace(output[name].String())) + "</pre>"
		}
		fmt.Printf("%s %s\n", strings.ToUpper(label), name)
		items.WriteString(fmt.Sprintf("<li>%s: %s%s</li>", label, html.EscapeString(name), detail))
	}
	writeResult(in, earned, len(names), fmt.Sprintf("<p>%d of %d tests passed.</p><ul>%s</ul>", earned, len(names), items.String()))
}
