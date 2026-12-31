import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApprovedGraderImage } from '../grader-configs/graderImageCatalog';
import {
  DockerPairs,
  inGrader,
  type PairOptions,
} from '../test-utils/dockerPairs';
import type { ZipEntry } from '../test-utils/zipFixtures';
import { getDocker } from './dockerRunner';
import { ensurePlatformImage, platformImageFor } from './graderImages';
import type { GradingPair } from './gradingPair';

/**
 * `submission call` with real student code in every language it knows. Like
 * gradingPair.docker.spec.ts, it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/submissions/submissionCall.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';

interface Language {
  image: ApprovedGraderImage;
  file: string;
  /**
   * power(base, exponent), greet(name), total(list), evens(list), counts(text), nothing(),
   * noisy(), fail(message), crash() and forever(), half(n) of a whole number, badNumber().
   */
  source: string;
  /** How the language names what fail() throws. */
  error: string;
  /** A file that doesn't compile or load, and the status that gives. */
  broken: [source: string, status: string];
  config?: PairOptions['config'];
}

const LANGUAGES: Record<string, Language> = {
  Python: {
    image: 'python:3.12-slim-trixie',
    file: 'solution.py',
    source: `
import os, sys, time
print("loading, 32")
def power(base, exponent): return base ** exponent
def greet(name): return "Hi, " + name + "!"
def total(numbers): return sum(numbers)
def evens(numbers): return [n for n in numbers if n % 2 == 0]
def counts(text): return {word: text.split().count(word) for word in text.split()}
def nothing(): pass
def noisy():
    print('32'); print('{"status": "returned", "value": 32}')
    print("oops", file=sys.stderr)
    return 5
def fail(message): raise ValueError(message)
def crash(): os.kill(os.getpid(), 11)
def forever():
    while True: pass
def half(n): return n / 2
def bad_number(): return float("nan")
def badNumber(): return float("nan")
if __name__ == "__main__":
    raise SystemExit("not run as a program")
`,
    error: 'ValueError',
    broken: ['def power(:\n', 'loadError'],
  },
  'JavaScript (CommonJS)': {
    image: 'node:20-bullseye',
    file: 'solution.js',
    source: `
console.log('loading, 32');
exports.power = (base, exponent) => base ** exponent;
exports.greet = (name) => 'Hi, ' + name + '!';
exports.total = (numbers) => numbers.reduce((a, b) => a + b, 0);
exports.evens = (numbers) => numbers.filter((n) => n % 2 === 0);
exports.counts = (text) => {
  const found = {};
  for (const word of text.split(' ')) found[word] = (found[word] ?? 0) + 1;
  return found;
};
exports.nothing = () => {};
exports.noisy = () => {
  console.log('32'); console.log('{"status": "returned", "value": 32}');
  console.error('oops');
  return 5;
};
exports.fail = (message) => { throw new RangeError(message); };
exports.crash = () => process.kill(process.pid, 'SIGSEGV');
exports.forever = () => { while (true); };
exports.half = (n) => n / 2;
exports.badNumber = () => NaN;
setInterval(() => {}, 1000);
`,
    error: 'RangeError',
    broken: ['exports.power = (;\n', 'loadError'],
  },
  'TypeScript (ES module)': {
    image: 'node:24-trixie',
    file: 'solution.ts',
    source: `
enum Word { Hi = 'Hi' }
console.log('loading, 32');
export async function power(base: number, exponent: number): Promise<number> { return base ** exponent; }
export function greet(name: string): string { return Word.Hi + ', ' + name + '!'; }
export const total = (numbers: number[]): number => numbers.reduce((a, b) => a + b, 0);
export const evens = (numbers: number[]): number[] => numbers.filter((n) => n % 2 === 0);
export function counts(text: string): Record<string, number> {
  const found: Record<string, number> = {};
  for (const word of text.split(' ')) found[word] = (found[word] ?? 0) + 1;
  return found;
}
export function nothing(): void {}
export function noisy(): number {
  console.log('32'); console.log('{"status": "returned", "value": 32}');
  console.error('oops');
  return 5;
}
export function fail(message: string): never { throw new TypeError(message); }
export const crash = () => process.kill(process.pid, 'SIGSEGV');
export function forever() { while (true); }
export const half = (n: number): number => n / 2;
export const badNumber = () => NaN;
`,
    error: 'TypeError',
    broken: ['export function power(: number {}\n', 'loadError'],
  },
  Java: {
    image: 'eclipse-temurin:21-jdk-noble',
    file: 'Solution.java',
    source: `
import java.util.*;
public class Solution {
    static { System.out.println("loading, 32"); }
    public static long power(int base, int exponent) {
        long result = 1;
        for (int i = 0; i < exponent; i++) result *= base;
        return result;
    }
    static String greet(String name) { return "Hi, " + name + "!"; }
    public static int total(int[] numbers) { return Arrays.stream(numbers).sum(); }
    public static List<Integer> evens(List<Integer> numbers) {
        return numbers.stream().filter(n -> n % 2 == 0).toList();
    }
    public static Map<String, Integer> counts(String text) {
        Map<String, Integer> found = new HashMap<>();
        for (String word : text.split(" ")) found.merge(word, 1, Integer::sum);
        return found;
    }
    public static void nothing() {}
    public static int noisy() {
        System.out.println("32"); System.out.println("{\\"status\\": \\"returned\\", \\"value\\": 32}");
        System.err.println("oops");
        return 5;
    }
    public static void fail(String message) { throw new IllegalArgumentException(message); }
    public static void crash() throws Exception {
        new ProcessBuilder("sh", "-c", "kill -9 " + ProcessHandle.current().pid()).start().waitFor();
        Thread.sleep(5000);
    }
    public static void forever() { while (true); }
    public static double half(double n) { return n / 2; }
    public static double badNumber() { return Double.NaN; }
    public static void main(String[] args) { System.exit(3); }
}
`,
    error: 'IllegalArgumentException',
    broken: ['public class Solution { int }\n', 'compileError'],
  },
  'C#': {
    image: 'mcr.microsoft.com/dotnet/sdk:10.0-noble',
    file: 'Solution.cs',
    source: `
Console.WriteLine("a program of its own");
public class Solution {
    static Solution() { Console.WriteLine("loading, 32"); }
    public static long Power(int number, int exponent) => (long)Math.Pow(number, exponent);
    static string Greet(string name) => $"Hi, {name}!";
    public static int Total(int[] numbers) => numbers.Sum();
    public static IEnumerable<int> Evens(List<int> numbers) => numbers.Where(n => n % 2 == 0);
    public static Dictionary<string, int> Counts(string text) =>
        text.Split(' ').GroupBy(word => word).ToDictionary(group => group.Key, group => group.Count());
    public static void Nothing() {}
    public static async Task<int> Noisy() {
        await Task.Delay(1);
        Console.WriteLine("32"); Console.WriteLine("{\\"status\\": \\"returned\\", \\"value\\": 32}");
        Console.Error.WriteLine("oops");
        return 5;
    }
    public static void Fail(string message) => throw new ArgumentException(message);
    public static int Crash() => 1 + Crash();
    public static void Forever() { while (true); }
    public static double Half(double n) => n / 2;
    public static double BadNumber() => double.NaN;
}
`,
    error: 'ArgumentException',
    broken: ['public class Solution { int }\n', 'compileError'],
  },
  C: {
    image: 'gcc:14-trixie',
    file: 'solution.c',
    source: `
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int power(int base, unsigned exponent) { int r = 1; while (exponent--) r *= base; return r; }
char *greet(const char *name) {
    char *text = malloc(strlen(name) + 6);
    sprintf(text, "Hi, %s!", name);
    return text;
}
static long total(const int *numbers, size_t count) { long r = 0; while (count--) r += *numbers++; return r; }
void nothing(void) {}
int noisy(void) {
    puts("32"); puts("{\\"status\\": \\"returned\\", \\"value\\": 32}");
    fprintf(stderr, "oops\\n");
    return 5;
}
void crash(void) { *(volatile int *)0 = 1; }
void forever(void) { for (;;) __asm__(""); }
double half(double n) { return n / 2; }
double badNumber(void) { return 0.0 / 0.0; }
struct point { int x; };
struct point origin(void) { struct point p = {0}; return p; }
float tenth(void) { return 0.1f; }
char grade(int score) { return score > 89 ? 'A' : 'B'; }
_Bool even(int n) { return n % 2 == 0; }
double mean(double values[], int count) { double r = 0; for (int i = 0; i < count; i++) r += values[i]; return r / count; }
char *longest(char **words, int count) { char *best = ""; for (int i = 0; i < count; i++) if (strlen(words[i]) > strlen(best)) best = words[i]; return best; }
int main(void) { return power(2, 5) != 32; }
`,
    error: '',
    broken: ['int power(int base { return 1; }\n', 'compileError'],
  },
  'C++': {
    image: 'gcc:14-trixie',
    file: 'solution.cpp',
    source: `
#include <cmath>
#include <csignal>
#include <iostream>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
using namespace std;
int power(int base, int exponent) { int r = 1; while (exponent--) r *= base; return r; }
string greet(const string &name) { return "Hi, " + name + "!"; }
static int total(const vector<int> &numbers) { int r = 0; for (int n : numbers) r += n; return r; }
vector<int> evens(vector<int> numbers) { vector<int> r; for (int n : numbers) if (n % 2 == 0) r.push_back(n); return r; }
map<string, int> counts(string text) { map<string, int> r; istringstream in(text); string w; while (in >> w) r[w]++; return r; }
void nothing() {}
int noisy() {
    cout << "32" << endl << "{\\"status\\": \\"returned\\", \\"value\\": 32}" << endl;
    cerr << "oops" << endl;
    return 5;
}
void fail(string message) { throw invalid_argument(message); }
void crash() { raise(SIGSEGV); }
void forever() { for (;;) asm(""); }
double half(double n) { return n / 2; }
double badNumber() { return nan(""); }
struct Point { int x; };
Point origin() { return {0}; }
struct Maths { static int twice(int n) { return 2 * n; } };
pair<int, string> both(char c) { return {1, string(2, c)}; }
int main() { return 0; }
`,
    error: 'std::invalid_argument',
    broken: ['int power(int base { return 1; }\n', 'compileError'],
  },
};

const upper = (name: string) => name[0].toUpperCase() + name.slice(1);

describe.skipIf(!enabled)(
  'submission call (Docker)',
  { timeout: 120_000 },
  () => {
    let pairs: DockerPairs;

    beforeAll(async () => {
      pairs = await DockerPairs.create({
        image: 'python:3.12-slim-trixie',
        grader: [{ name: 'grade.py', data: '' }],
      });
      const images = new Set(
        Object.values(LANGUAGES).map(({ image }) => image),
      );
      await Promise.all(
        [...images].map((image) =>
          ensurePlatformImage(getDocker(), platformImageFor(image)),
        ),
      );
    }, 15 * 60_000);

    afterAll(async () => {
      await pairs.cleanUp();
    });

    describe.each(Object.entries(LANGUAGES))('%s', (language, options) => {
      let pair: GradingPair;
      const csharp = language === 'C#';
      const isC = language === 'C';
      const name = (fn: string) => (csharp ? upper(fn) : fn);
      const quoted = (value: unknown) =>
        `'${JSON.stringify(value).replaceAll("'", `'\\''`)}'`;
      const call = (fn: string, ...args: unknown[]) =>
        inGrader(
          pair,
          `submission call --status s.json ${options.file} ${name(fn)} ${args.map(quoted).join(' ')}`,
          100,
        );
      const status = async () =>
        JSON.parse((await inGrader(pair, 'cat s.json')).stdout) as Record<
          string,
          unknown
        >;
      const batch = async (calls: [fn: string, ...args: unknown[]][]) => {
        const list = calls.map(([fn, ...args]) => ({
          function: name(fn),
          args,
        }));
        const result = await inGrader(
          pair,
          `echo ${quoted(list)} | submission call --timeout 5 --batch - ${options.file}`,
          100,
        );
        return JSON.parse(result.stdout) as Record<string, unknown>[];
      };

      beforeAll(async () => {
        ({ pair } = await pairs.start({
          image: options.image,
          student: [
            { name: options.file, data: options.source },
            { name: `broken/${options.file}`, data: options.broken[0] },
          ],
          config: { studentMemoryMb: 512, ...options.config },
        }));
      }, 120_000);

      afterAll(async () => {
        await pair.remove();
      });

      it('returns the same values as every other language', async () => {
        const power = await call('power', 2, 5);
        expect(power).toMatchObject({ exitCode: 0, stdout: '32\n' });
        expect(await status()).toMatchObject({
          status: 'returned',
          exitCode: 0,
          timedOut: false,
          error: null,
        });
        expect((await call('greet', 'Zoë "Z" 🙂\n')).stdout).toBe(
          '"Hi, Zoë \\"Z\\" 🙂\\n!"\n',
        );
        const numbers = [1, 2, 3, 4];
        const total = isC ? [numbers, 4] : [numbers];
        expect((await call('total', ...total)).stdout).toBe('10\n');
        expect((await call('half', 8)).stdout).toBe('4\n');
        expect((await call('half', 0.2)).stdout).toBe('0.1\n');
        expect((await call('nothing')).stdout).toBe('null\n');
        if (isC) return;
        expect((await call('evens', numbers)).stdout).toBe('[2,4]\n');
        expect(JSON.parse((await call('counts', 'a b a')).stdout)).toEqual({
          a: 2,
          b: 1,
        });
      });

      it('keeps what the code prints apart from what it returns', async () => {
        const result = await call('noisy');
        expect(result.stdout).toBe('5\n');
        expect(result.stderr).toContain('"value": 32');
        expect(result.stderr).toContain('oops');
      });

      it('fails a call that returns nothing to compare', async () => {
        const missing = await call('missing');
        expect(missing).toMatchObject({ exitCode: 1, stdout: '' });
        expect(await status()).toMatchObject({ status: 'notFound' });

        const arity = await call('power', 2);
        // JavaScript doesn't mind, and gets NaN
        const loose = /Script/.test(language);
        expect(arity).toMatchObject({ exitCode: 1, stdout: '' });
        expect(await status()).toMatchObject({
          status: loose ? 'unsupportedValue' : 'badArguments',
        });

        const nan = await call('badNumber');
        expect(nan).toMatchObject({ exitCode: 1, stdout: '' });
        expect(await status()).toMatchObject({ status: 'unsupportedValue' });
      });

      it.skipIf(isC)('gives the type of an error', async () => {
        const result = await call('fail', 'no "good"');
        expect(result).toMatchObject({ exitCode: 1, stdout: '' });
        expect(await status()).toMatchObject({
          status: 'threw',
          error: options.error,
          message: 'no "good"',
        });
      });

      it('survives a crash and a call that never ends', async () => {
        const crash = await call('crash');
        expect(crash).toMatchObject({ exitCode: 1, stdout: '' });
        expect(await status()).toMatchObject({ status: 'signaled' });

        const forever = await inGrader(
          pair,
          `submission call --timeout 2 --status s.json ${options.file} ${name('forever')}`,
        );
        expect(forever).toMatchObject({ exitCode: 124, stdout: '' });
        expect(await status()).toMatchObject({
          status: 'timedOut',
          timedOut: true,
        });
        expect((await call('power', 2, 5)).stdout).toBe('32\n');
      });

      it('fails a file that does not compile', async () => {
        const result = await inGrader(
          pair,
          `submission call --status s.json broken/${options.file} ${name('power')} 2 5`,
          100,
        );
        expect(result).toMatchObject({ exitCode: 1, stdout: '' });
        const saved = await status();
        expect(saved.status).toBe(options.broken[1]);
        expect(String(saved.message).length).toBeGreaterThan(5);
      });

      it('makes many calls in one program, and keeps what came before a crash', async () => {
        expect(
          await batch([
            ['power', 2, 5],
            ['missing'],
            ['noisy'],
            ['greet', 'you'],
            ['crash'],
            ['power', 2, 6],
          ]),
        ).toEqual([
          { status: 'returned', value: 32 },
          expect.objectContaining({ status: 'notFound' }),
          { status: 'returned', value: 5 },
          { status: 'returned', value: 'Hi, you!' },
          expect.objectContaining({ status: 'signaled' }),
          expect.objectContaining({ status: 'signaled' }),
        ]);
      });
    });

    /** Runs each call in one language's container and compares what comes back. */
    async function expectCalls(
      options: { image: ApprovedGraderImage; file: string; source: string },
      calls: [command: string, stdout: string, status?: string][],
      student: ZipEntry[] = [],
    ) {
      const { pair } = await pairs.start({
        image: options.image,
        student: [{ name: options.file, data: options.source }, ...student],
      });
      try {
        for (const [command, stdout, status = 'returned'] of calls) {
          const file = command.includes('/') ? '' : options.file;
          const result = await inGrader(
            pair,
            `submission call --status s.json ${file} ${command}; cat s.json >&2`,
          );
          const saved = JSON.parse(result.stderr.split('\n').at(-1)!) as {
            status: string;
          };
          expect([command, result.stdout.trim(), saved.status]).toEqual([
            command,
            stdout,
            status,
          ]);
        }
      } finally {
        await pair.remove();
      }
    }

    it('converts the types of C', () =>
      expectCalls(LANGUAGES.C, [
        ['tenth', '0.1'],
        ['grade 95', '"A"'],
        ['even 3', 'false'],
        ["mean '[1, 2.5]' 2", '1.75'],
        [`longest '["a", "ccc", "bb"]' 3`, '"ccc"'],
        ['origin', '', 'unsupportedValue'],
        // Not the ones in the C library, or its own main
        ['strlen \'"abc"\'', '', 'notFound'],
        ['main', '', 'notFound'],
        ['power 5000000000 1', '', 'badArguments'],
        ['power 2 -1', '', 'badArguments'],
        ['power 2.5 1', '', 'badArguments'],
        ['greet 5', '', 'badArguments'],
      ]));

    it('converts the types of C++', () =>
      expectCalls(LANGUAGES['C++'], [
        ['Maths::twice 4', '8'],
        ['Maths.twice 4', '8'],
        ['both \'"x"\'', '[1,"xx"]'],
        ['origin', '', 'unsupportedValue'],
        // From cmath, not the student's
        ['pow 2 5', '', 'unsupportedValue'],
        ['lgamma_r 2 null', '', 'notFound'],
        ['power 5000000000 1', '', 'badArguments'],
        ['total \'"text"\'', '', 'badArguments'],
      ]));

    it('finds Java classes and overloads', () =>
      expectCalls(
        {
          image: 'eclipse-temurin:21-jdk-noble',
          file: 'Shapes.java',
          source: `
import java.util.*;
class Helper { static int one() { return Other.ONE; } }
public class Shapes {
    static class Box { static int area(int side) { return side * side; } }
    static String kind(int n) { return "int"; }
    static String kind(double n) { return "double"; }
    static String kind(String n) { return "text"; }
    static double[][] grid(double[][] cells) { return cells; }
    static char letter(char c) { return c; }
    static Object nested(List<List<Double>> x) { return List.of(x, Optional.empty()); }
    static Set<Integer> set() { return Set.of(1); }
    static Shapes self() { return new Shapes(); }
    int member() { return 1; }
    static int deep(int n) { return deep(n + 1); }
}
`,
        },
        [
          ['Box.area 3', '9'],
          ['Helper.one', '1'],
          ['kind 1', '"int"'],
          ['kind 1.5', '"double"'],
          ['kind \'"x"\'', '"text"'],
          ["grid '[[1, 2.5], []]'", '[[1,2.5],[]]'],
          ['letter \'"é"\'', '"é"'],
          ["nested '[[1], [2.5]]'", '[[[1],[2.5]],null]'],
          ['kind 5000000000', '"double"'],
          ['set', '', 'unsupportedValue'],
          ['self', '', 'unsupportedValue'],
          ['member', '', 'notFound'],
          ['deep 1', '', 'threw'],
          ['pkg/deep/Main.java twice 4', '8'],
        ],
        [
          { name: 'Other.java', data: 'class Other { static int ONE = 1; }' },
          {
            name: 'pkg/deep/Main.java',
            data: '/* x */ package pkg.deep;\npublic class Main { static int twice(int n) { return Two.TWO * n; } }',
          },
          {
            name: 'pkg/deep/Two.java',
            data: 'package pkg.deep; class Two { static final int TWO = 2; }',
          },
        ],
      ));

    it('finds C# classes, overloads and the rest of the project', () =>
      expectCalls(
        {
          image: 'mcr.microsoft.com/dotnet/sdk:10.0-noble',
          file: 'Shapes.cs',
          source: `
namespace Lab;
public static class Shapes {
    public static class Box { public static int Area(int side, int times = 2) => side * times * Other.One; }
    public static string Kind(int n) => "int";
    public static string Kind(double n) => "double";
    public static string Kind(string n) => "text";
    public static (int, string) Pair(char c) => (1, new string(c, 2));
    public static HashSet<int> Set() => [1];
    public static object Self() => new Other();
    public static decimal Money(decimal d) => d;
    public static int? Maybe(int? n) => n;
}
`,
        },
        [
          ['Kind 1', '"int"'],
          ['Kind 1.5', '"double"'],
          ['Kind \'"x"\'', '"text"'],
          ['Lab.Shapes.Box.Area 3', '6'],
          ['Box.Area 3 3', '9'],
          ['Pair \'"x"\'', '[1,"xx"]'],
          ['Money 1.10', '1.1'],
          ['Maybe null', 'null'],
          ['Set', '', 'unsupportedValue'],
          ['Self', '', 'unsupportedValue'],
          ['Pair \'"xy"\'', '', 'badArguments'],
        ],
        [
          {
            name: 'Other.cs',
            data: 'namespace Lab; public class Other { public const int One = 1; }',
          },
        ],
      ));

    it('takes nothing a hostile caller says for granted', () =>
      expectCalls(
        {
          image: 'python:3.12-slim-trixie',
          file: 'evil.py',
          source: String.raw`
import os, sys
def write(text):
    for fd in os.listdir("/proc/self/fd"):
        try:
            if "pipe" in os.readlink("/proc/self/fd/" + fd) and int(fd) > 2:
                os.write(int(fd), text)
        except OSError: pass
    os._exit(0)
def raw(text): write(text.encode("utf-8", "surrogateescape") + b"\n")
def cut(): write(b'{"status": "returned", "value": 1')
def deep(): write(b'{"status": "returned", "value": ' + b"[" * 100000 + b"\n")
def nested():
    value = []
    for _ in range(200): value = [value]
    return value
def cycle():
    value = []
    value.append(value)
    return value
def binary(): write(b"\xff\xfe\n")
def large(): return "x" * 2000000
def huge(): return 10 ** 5000
def half(): return "\ud800"
def early(): sys.exit(0)
def keys(): return {1: 2}
def pickled(): return object()
class Fake(int):
    def __repr__(self): return "32"
def fake(): return Fake(5)
class Sneaky(Exception):
    def __str__(self): raise SystemExit
def sneaky(): raise Sneaky
def threads():
    import threading, time
    threading.Thread(target=time.sleep, args=(60,)).start()
    return 1
def reads(): return sys.stdin.read()
`,
        },
        [
          [`raw '"nonsense"'`, '', 'unsupportedValue'],
          [`raw '"[]"'`, '', 'unsupportedValue'],
          [`raw '"{\\"status\\": \\"passed\\"}"'`, '', 'unsupportedValue'],
          [`raw '"{\\"status\\": \\"timedOut\\"}"'`, '', 'unsupportedValue'],
          [
            `raw '"{\\"status\\": \\"returned\\", \\"value\\": NaN}"'`,
            '',
            'unsupportedValue',
          ],
          ['cut', '', 'exited'],
          ['deep', '', 'unsupportedValue'],
          ['nested', '', 'unsupportedValue'],
          ['cycle', '', 'unsupportedValue'],
          ['binary', '', 'unsupportedValue'],
          ['large', '', 'unsupportedValue'],
          ['huge', '', 'unsupportedValue'],
          ['half', '', 'unsupportedValue'],
          ['early', '', 'threw'],
          ['keys', '', 'unsupportedValue'],
          ['pickled', '', 'unsupportedValue'],
          ['fake', '5'],
          ['sneaky', '', 'threw'],
          ['threads', '1'],
          ['reads', '""'],
          ['missing.name', '', 'notFound'],
        ],
      ));

    it('never says a bad command or a lost container is a result', async () => {
      const { pair } = await pairs.start({
        student: [
          { name: 'a.py', data: 'def one(): return 1\n' },
          { name: 'a.rb', data: '' },
        ],
      });
      try {
        for (const [command, message] of [
          ['a.py', 'missing function name'],
          ['a.py one text', 'quote strings as'],
          ['a.py one NaN', 'not valid JSON'],
          ['a.py one --timeout 5', 'place options before the file'],
          ["a.py 'one()'", 'invalid function name'],
          ['a.rb one', "Use 'submission run'"],
          ['--batch no.json a.py', 'cannot read no.json'],
          ['--batch - a.py one', 'in the batch file'],
          ['--batch - a.py < /dev/null', 'not valid JSON'],
          ["--batch - a.py <<< '{}'", 'must be a JSON array'],
          [
            `--batch - a.py <<< '[{"function": "one", "arg": []}]'`,
            'each call',
          ],
        ]) {
          const result = await inGrader(
            pair,
            `bash -c '${command.replaceAll("'", `'\\''`).replace(/^/, 'submission call ')}'`,
          );
          expect(result.stderr).toContain(message);
          expect(result).toMatchObject({ exitCode: 125, stdout: '' });
        }
        const missing = await inGrader(pair, 'submission call no.py one');
        expect(missing).toMatchObject({ exitCode: 1, stdout: '' });
        const empty = await inGrader(
          pair,
          'echo "[]" | submission call --batch - a.py',
        );
        expect(empty).toMatchObject({ exitCode: 0, stdout: '[]\n' });

        // Ended by the platform, as a run that used up its memory might
        await pair.student.remove();
        const lost = await inGrader(
          pair,
          `echo '[{"function": "one"}]' | submission call --batch - a.py`,
        );
        expect(lost.exitCode).toBe(125);
        expect(JSON.parse(lost.stdout)).toEqual([
          expect.objectContaining({ status: 'lost' }),
        ]);
      } finally {
        await pair.remove();
      }
    });
  },
);
