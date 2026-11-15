package solution

// Hidden tests for the Go warm-up lab. The grader copies this file next to the student's
// solution.go at run time (testdata/ keeps it out of the grader's own build).

import (
	"errors"
	"reflect"
	"testing"
)

func TestReverseASCII(t *testing.T) {
	if got := Reverse("stepladder"); got != "reddalpets" {
		t.Errorf("Reverse(\"stepladder\") = %q", got)
	}
}

func TestReverseUnicode(t *testing.T) {
	if got := Reverse("héllo, 世界"); got != "界世 ,olléh" {
		t.Errorf("Reverse keeps runes together; got %q", got)
	}
}

func TestFizzBuzz(t *testing.T) {
	want := []string{"1", "2", "Fizz", "4", "Buzz", "Fizz", "7", "8", "Fizz", "Buzz", "11", "Fizz", "13", "14", "FizzBuzz"}
	if got := FizzBuzz(15); !reflect.DeepEqual(got, want) {
		t.Errorf("FizzBuzz(15) = %v", got)
	}
	if got := FizzBuzz(0); len(got) != 0 {
		t.Errorf("FizzBuzz(0) should be empty, got %v", got)
	}
}

func TestMax(t *testing.T) {
	got, err := Max([]int{-4, 9, 2, 9, -1})
	if err != nil || got != 9 {
		t.Errorf("Max = %d, %v; want 9, nil", got, err)
	}
	if got, err := Max([]int{-3, -7}); err != nil || got != -3 {
		t.Errorf("Max of negatives = %d, %v; want -3, nil", got, err)
	}
}

func TestMaxEmpty(t *testing.T) {
	if _, err := Max(nil); !errors.Is(err, ErrEmpty) {
		t.Errorf("Max(nil) error = %v; want ErrEmpty", err)
	}
}

func TestWordFreq(t *testing.T) {
	want := map[string]int{"go": 2, "is": 1, "fun": 1, "2": 1}
	if got := WordFreq("Go is fun. GO 2!"); !reflect.DeepEqual(got, want) {
		t.Errorf("WordFreq = %v", got)
	}
}
