def celsius_to_fahrenheit(c):
    return c * 9 / 5 + 32


def word_count(text):
    counts = {}
    for word in text.split():
        counts[word] = counts.get(word, 0) + 1
    return counts


def second_largest(nums):
    unique = sorted(set(nums), reverse=True)
    return unique[1]


def is_anagram(a, b):
    return sorted(a.lower()) == sorted(b.lower())
