// Package solution is the Go warm-up lab: a few small functions graded by hidden tests.
package solution

import (
	"errors"
	"strconv"
	"strings"
	"unicode"
)

// Reverse returns s with its characters (runes) in reverse order.
func Reverse(s string) string {
	runes := []rune(s)
	for i, j := 0, len(runes)-1; i < j; i, j = i+1, j-1 {
		runes[i], runes[j] = runes[j], runes[i]
	}
	return string(runes)
}

// FizzBuzz returns "1".."n", with "Fizz" for multiples of 3, "Buzz" for 5 and "FizzBuzz" for both.
func FizzBuzz(n int) []string {
	out := make([]string, 0, n)
	for i := 1; i <= n; i++ {
		switch {
		case i%15 == 0:
			out = append(out, "FizzBuzz")
		case i%3 == 0:
			out = append(out, "Fizz")
		case i%5 == 0:
			out = append(out, "Buzz")
		default:
			out = append(out, strconv.Itoa(i))
		}
	}
	return out
}

// ErrEmpty is returned by Max for an empty slice.
var ErrEmpty = errors.New("empty slice")

// Max returns the largest number, or ErrEmpty when there are none.
func Max(nums []int) (int, error) {
	if len(nums) == 0 {
		return 0, ErrEmpty
	}
	best := nums[0]
	for _, n := range nums[1:] {
		if n > best {
			best = n
		}
	}
	return best, nil
}

// WordFreq counts each lowercased word (runs of letters or digits).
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
