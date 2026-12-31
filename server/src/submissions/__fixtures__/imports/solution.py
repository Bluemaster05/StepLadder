import os
import sys


def power(base, exponent):

    return base ** exponent


def greet(name):
    return "Hi, " + name


def evens(numbers):
    return [n for n in numbers if n % 2 == 0]


def fail():
    raise ValueError("no")


def crash():
    os.abort()


if __name__ == "__main__":
    print(power(*map(int, input().split())), file=open("made.txt", "w"))
    sys.stdout.write(open("made.txt").read())
