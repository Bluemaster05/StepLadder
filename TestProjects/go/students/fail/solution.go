// Package solution is the Go warm-up lab, mostly wrong: it compiles and runs, but almost
// nothing is right (expected 0 of 6 tests).
package solution

import "errors"

// ErrEmpty is declared but never returned.
var ErrEmpty = errors.New("empty slice")

// Reverse returns the string unchanged.
func Reverse(s string) string {
	return s
}

// FizzBuzz returns nothing.
func FizzBuzz(n int) []string {
	return nil
}

// Max always says 0, with no error even for an empty slice.
func Max(nums []int) (int, error) {
	return 0, nil
}

// WordFreq counts nothing.
func WordFreq(text string) map[string]int {
	return map[string]int{}
}
