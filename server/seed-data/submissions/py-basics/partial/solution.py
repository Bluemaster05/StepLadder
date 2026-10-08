def celsius_to_fahrenheit(c):
    return c * 9 / 5 + 32


def word_count(text):
    # Counts letters instead of words
    counts = {}
    for ch in text.replace(" ", ""):
        counts[ch] = counts.get(ch, 0) + 1
    return counts


def second_largest(nums):
    # Duplicates of the largest value trip this up
    ordered = sorted(nums, reverse=True)
    return ordered[1]
