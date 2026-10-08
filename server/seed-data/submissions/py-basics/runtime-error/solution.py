def celsius_to_fahrenheit(c):
    return c * 9 / 5 + 32


def word_count(text):
    counts = {}
    for word in text.split():
        counts[word] += 1
    return counts


def second_largest(nums):
    nums.sort()
    return nums[-2] if nums[-1] != nums[-2] else nums[-3]
