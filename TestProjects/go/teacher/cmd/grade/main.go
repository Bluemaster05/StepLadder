// Command grade grades the Go warm-up lab.
//
// The grader config's setup command installs the Go toolchain into the setup image, and the
// step's build command compiles this program once (go build -o bin/grade ./cmd/grade). Each run
// calls the student's functions with `submission call`, which compiles solution.go in the
// student's own container, and compares what they return here.
//
// Usage: grader/bin/grade grader/input.json
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
)

type input struct {
	Points float64 `json:"points"`
	Paths  struct {
		Output string `json:"output"`
	} `json:"paths"`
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

// One call to the student's code, and what it must return.
type call struct {
	Function string `json:"function"`
	Args     []any  `json:"args"`
	want     any
	// The message of the error it must return instead
	wantError string
}

// What `submission call --batch` says about one call.
type answer struct {
	Status  string `json:"status"`
	Value   any    `json:"value"`
	Message string `json:"message"`
}

type test struct {
	name  string
	calls []call
}

// Decoded JSON has only []any, map[string]any and float64, so the expected values do too
func asJSON(value any) any {
	data, _ := json.Marshal(value)
	var plain any
	json.Unmarshal(data, &plain)
	return plain
}

func args(values ...any) []any { return values }

var fizzBuzz = []string{"1", "2", "Fizz", "4", "Buzz", "Fizz", "7", "8", "Fizz", "Buzz", "11", "Fizz", "13", "14", "FizzBuzz"}

var tests = []test{
	{"Reverse reverses text", []call{{Function: "Reverse", Args: args("stepladder"), want: "reddalpets"}}},
	{"Reverse keeps runes together", []call{{Function: "Reverse", Args: args("héllo, 世界"), want: "界世 ,olléh"}}},
	{"FizzBuzz", []call{
		{Function: "FizzBuzz", Args: args(15), want: fizzBuzz},
		{Function: "FizzBuzz", Args: args(0), want: []string{}},
	}},
	{"Max finds the largest number", []call{
		{Function: "Max", Args: args([]int{-4, 9, 2, 9, -1}), want: 9},
		{Function: "Max", Args: args([]int{-3, -7}), want: -3},
	}},
	{"Max of nothing returns ErrEmpty", []call{{Function: "Max", Args: args([]int{}), wantError: "empty slice"}}},
	{"WordFreq counts lowercased words", []call{
		{Function: "WordFreq", Args: args("Go is fun. GO 2!"), want: map[string]int{"go": 2, "is": 1, "fun": 1, "2": 1}},
	}},
}

// callStudent makes the calls in the student's container. Go has no import for this, and needs
// none: the submission command takes the calls as JSON and answers in the same order.
func callStudent(calls []call) ([]answer, error) {
	request, err := json.Marshal(calls)
	if err != nil {
		return nil, err
	}
	cmd := exec.Command("submission", "call", "--batch", "-", "solution.go")
	cmd.Stdin = bytes.NewReader(request)
	cmd.Stderr = os.Stderr
	// It exits with 1 when a call failed; the answers say which
	output, _ := cmd.Output()
	var answers []answer
	if err := json.Unmarshal(output, &answers); err != nil {
		return nil, err
	}
	return answers, nil
}

func (c call) problem(got answer) string {
	if c.wantError != "" {
		if got.Status == "threw" && got.Message == c.wantError {
			return ""
		}
		return fmt.Sprintf("%s should return the error %q", c.Function, c.wantError)
	}
	if got.Status != "returned" {
		return fmt.Sprintf("%s: %s", c.Function, got.Message)
	}
	if !reflect.DeepEqual(got.Value, asJSON(c.want)) {
		return fmt.Sprintf("%s returned %v, not %v", c.Function, got.Value, c.want)
	}
	return ""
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

	if exec.Command("submission", "run", "--", "test", "-f", "solution.go").Run() != nil {
		writeResult(in, 0, 1, "<p>No <code>solution.go</code> was found in your submission.</p>")
		return
	}

	earned := 0
	var items strings.Builder
	for _, t := range tests {
		answers, err := callStudent(t.calls)
		if err != nil {
			fail(err)
		}
		if answers[0].Status == "compileError" {
			writeResult(in, 0, 1, "<p>Your code did not compile:</p><pre>"+html.EscapeString(answers[0].Message)+"</pre>")
			return
		}
		var problems []string
		for i, c := range t.calls {
			if problem := c.problem(answers[i]); problem != "" {
				problems = append(problems, problem)
			}
		}
		label, detail := "Failed", "<pre>"+html.EscapeString(strings.Join(problems, "\n"))+"</pre>"
		if len(problems) == 0 {
			label, detail = "Passed", ""
			earned++
		}
		fmt.Printf("%s %s\n", strings.ToUpper(label), t.name)
		fmt.Fprintf(&items, "<li>%s: %s%s</li>", label, html.EscapeString(t.name), detail)
	}
	writeResult(in, earned, len(tests), fmt.Sprintf("<p>%d of %d tests passed.</p><ul>%s</ul>", earned, len(tests), items.String()))
}
