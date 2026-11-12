// Package solution is the Go warm-up lab, half done: Max and WordFreq work, the rest has
// gaps (expected 3 of 6 tests).
package solution

import (
	"errors"
	"strconv"
	"strings"
	"unicode"
)

// ErrEmpty is declared but Max never returns it.
var ErrEmpty = errors.New("empty slice")

// Reverse flips bytes, not runes, so it breaks multi-byte characters.
func Reverse(s string) string {
	b := []byte(s)
	for i, j := 0, len(b)-1; i < j; i, j = i+1, j-1 {
		b[i], b[j] = b[j], b[i]
	}
	return string(b)
}

// FizzBuzz checks 3 before 15, so 15 comes out as "Fizz".
func FizzBuzz(n int) []string {
	out := []string{}
	for i := 1; i <= n; i++ {
		switch {
		case i%3 == 0:
			out = append(out, "Fizz")
		case i%5 == 0:
			out = append(out, "Buzz")
		case i%15 == 0:
			out = append(out, "FizzBuzz")
		default:
			out = append(out, strconv.Itoa(i))
		}
	}
	return out
}

// Max works for non-empty slices but never reports an empty one.
func Max(nums []int) (int, error) {
	if len(nums) == 0 {
		return 0, nil
	}
	best := nums[0]
	for _, n := range nums[1:] {
		if n > best {
			best = n
		}
	}
	return best, nil
}

// WordFreq counts each lowercased word.
func WordFreq(text string) map[string]int {
	freq := map[string]int{}
	fields := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	for _, word := range fields {
		freq[word]++
	}
	return freq
}
