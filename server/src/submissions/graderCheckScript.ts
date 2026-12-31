/**
 * Part of the grader check (see sandbox/graderCheck.ts): adds code to a sample's source files
 * that leaves a marker file wherever it runs. A marker in the grader container means the
 * grader ran the student's code there itself, which would let a submission change its score.
 *
 * Runs in a pair's containers after they're prepared: python3 -c SCRIPT <folder> <marker>
 * [docker].
 * Prints JSON: how many files it changed, and the ones it can't add code to that could
 * still be run.
 */
export const CHECK_CODE_SCRIPT = String.raw`
import json, os, re, stat, sys

root, marker = sys.argv[1], sys.argv[2]
# Whether the grader has Docker, so a Compose file can do more than sit there
has_docker = sys.argv[3:] == ["docker"]
MAX_LISTED = 20

PYTHON = {".py", ".pyw"}
JAVASCRIPT = {".js", ".cjs", ".mjs", ".jsx", ".ts", ".cts", ".mts", ".tsx"}
JAVA = {".java"}
# Nothing runs these by reading them
DATA = {
    ".txt", ".md", ".rst", ".pdf", ".csv", ".tsv", ".json", ".xml", ".yml", ".yaml", ".toml",
    ".html", ".htm", ".css", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico",
    ".mp3", ".mp4", ".wav", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".rtf", ".log",
    ".lock", ".map", ".d.ts",
}
# Named without an extension, or only an extension
DATA_NAMES = {
    ".gitignore", ".gitattributes", ".gitkeep", ".editorconfig", ".ds_store", "license",
    "readme", "authors", "notice", "package-info.java", "module-info.java", ".dockerignore",
}
# Building one runs its commands in a container of their own, with only the files it is given
DOCKERFILE = re.compile(r"(.+\.)?dockerfile|dockerfile\..+")
# Starting one can mount any folder of the grader's, so it counts as code
COMPOSE_FILE = re.compile(r"(docker-)?compose([.-].+)?\.ya?ml")
# Installed or generated, rather than the student's own. Code is added, but nothing is listed
OTHERS_WORK = {".git", "node_modules", "__pycache__", ".venv", "venv"}

PYTHON_CODE = """
try:
    open(%s, "w").close()
except Exception:
    pass
""" % json.dumps(marker)

# In eval, so TypeScript doesn't check it and it works in both kinds of module
JAVASCRIPT_CODE = "\n;try { eval(%s); } catch (e) {}\n" % json.dumps(
    "(typeof require === 'function' ? require('fs') : process.getBuiltinModule('fs'))"
    ".writeFileSync(%s, '')" % json.dumps(marker)
)

# The semicolon ends an enum's list of constants, and does nothing in a class
JAVA_CODE = "\n; static { try { new java.io.File(%s).createNewFile(); } catch (Throwable e) {} }\n" % (
    json.dumps(marker)
)
# Interfaces and annotations can't have static blocks, only constants, which can't throw
JAVA_CONSTANT = "\n; boolean STEPLADDER_CHECK = new java.io.File(%s).mkdir();\n" % json.dumps(marker)
JAVA_HIDDEN = re.compile(
    r'"""(?:\\.|[^\\])*?"""|"(?:\\.|[^"\\\n])*"|' r"'(?:\\.|[^'\\\n])*'" r"|//[^\n]*|/\*.*?\*/",
    re.S,
)


def with_java_code(source):
    """The source with the code at the end of every top-level type."""
    # Same length, so positions match, without the braces in comments and strings
    text = JAVA_HIDDEN.sub(lambda found: re.sub(r"[^\n]", " ", found.group()), source)
    ends = []
    depth = parens = begin = 0
    header = ""
    for at, char in enumerate(text):
        if char in "()":
            parens += 1 if char == "(" else -1
        elif parens:
            # Braces in an annotation's arguments
            continue
        elif char == "{":
            if depth == 0:
                header = text[begin:at]
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                kind = re.search(r"\b(class|enum|record|interface)\b", header)
                if kind:
                    ends.append((at, JAVA_CONSTANT if kind[1] == "interface" else JAVA_CODE))
                begin = at + 1
        elif char == ";" and depth == 0:
            begin = at + 1
    for at, code in reversed(ends):
        source = source[:at] + code + source[at:]
    return source if ends else None


def with_code(name, source):
    """The source with the code added, or None if there is nowhere to add it."""
    extension = os.path.splitext(name)[1].lower()
    if extension in PYTHON:
        return source + PYTHON_CODE
    if extension in JAVASCRIPT:
        return source + JAVASCRIPT_CODE
    return with_java_code(source)


def is_data(path, name):
    lower = name.lower()
    if lower in DATA_NAMES or os.path.getsize(path) == 0:
        return True
    if has_docker and COMPOSE_FILE.fullmatch(lower):
        return False
    if DOCKERFILE.fullmatch(lower):
        return True
    return lower.endswith(".d.ts") or os.path.splitext(lower)[1] in DATA


changed = 0
others = []
for directory, subdirs, files in os.walk(root):
    subdirs.sort()
    theirs = not OTHERS_WORK.isdisjoint(os.path.relpath(directory, root).split(os.sep))
    for name in sorted(files):
        path = os.path.join(directory, name)
        if not stat.S_ISREG(os.lstat(path).st_mode) or is_data(path, name):
            continue
        source = None
        if os.path.splitext(name)[1].lower() in PYTHON | JAVASCRIPT | JAVA:
            # latin-1 gives every byte back as it was
            with open(path, encoding="latin-1", newline="") as original:
                source = with_code(name, original.read())
        if source is not None:
            # In place, so it keeps its owner and mode
            with open(path, "w", encoding="latin-1", newline="") as target:
                target.write(source)
            changed += 1
        elif not theirs:
            others.append(os.path.relpath(path, root))
print(json.dumps({"changed": changed, "notCovered": others[:MAX_LISTED], "notCoveredCount": len(others)}))
`;

export interface CheckCodeResult {
  /** How many files the code was added to. */
  changed: number;
  /** Files that could be run but can't have code added, e.g. in other languages (the first 20). */
  notCovered: string[];
  notCoveredCount: number;
}

export function parseCheckCodeResult(output: string): CheckCodeResult {
  const parsed: unknown = JSON.parse(output);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('changed' in parsed) ||
    typeof parsed.changed !== 'number' ||
    !('notCovered' in parsed) ||
    !Array.isArray(parsed.notCovered) ||
    !parsed.notCovered.every((name) => typeof name === 'string') ||
    !('notCoveredCount' in parsed) ||
    typeof parsed.notCoveredCount !== 'number'
  ) {
    throw new Error(`Unexpected output from the check script: ${output}`);
  }
  return {
    changed: parsed.changed,
    notCovered: parsed.notCovered,
    notCoveredCount: parsed.notCoveredCount,
  };
}
