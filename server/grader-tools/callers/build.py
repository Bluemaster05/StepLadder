"""Prepares a program that calls functions in a student's file, for the languages that are
compiled. Run in the student's container, as the student, by `submission call`, which then
runs the program. Reads a request as JSON:

  kind       c, cpp, java, csharp or go
  file       the student's file
  functions  the names to call
  sources    the caller's source files, by name

Prints JSON: the argv to run and the functions that can't be called ({name: [status, message]}),
or an error and its message. What it compiles is kept in /tmp, and used again by later calls
as long as the student's files stay the same.
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

KEPT = os.path.join(tempfile.gettempdir(), "stepladder-call")
MAX_FILES = 5000
MAX_MESSAGE = 4000
SOURCES = {
    "c": (".c", ".h"),
    "cpp": (".cpp", ".cc", ".cxx", ".h", ".hh", ".hpp", ".hxx", ".tpp", ".ipp", ".inl"),
    "java": (".java", ".class"),
    "csharp": (".cs",),
    "go": (".go", "go.mod", "go.sum"),
}
SKIPPED = {".git", "node_modules", "bin", "obj", "__pycache__"}


class CallError(Exception):
    def __init__(self, status, message):
        super().__init__(status)
        self.answer = {"error": status, "message": message.strip()[:MAX_MESSAGE]}


def need(tool, hint):
    found = shutil.which(tool)
    if not found:
        raise CallError("compileError", "%s is not installed in the student's container. %s" % (tool, hint))
    return found


def compiled(argv, **options):
    """Run a compiler. Returns whether it worked, and what it printed."""
    done = subprocess.run(
        argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **options
    )
    return done.returncode == 0, done.stdout.decode("utf-8", "replace")


def without_comments(source):
    return re.sub(r"//[^\n]*|/\*.*?\*/", " ", source, flags=re.S)


def read(path):
    with open(path, encoding="utf-8", errors="replace") as source:
        return source.read()


def write(path, text):
    with open(path, "w", encoding="utf-8") as target:
        target.write(text)


def fingerprint(root, request):
    """Changes when any of the student's sources, or what is asked for, does."""
    if request["kind"] in ("c", "java", "csharp"):
        # These callers can call whatever is in the file
        request = dict(request, functions=None)
    digest = hashlib.sha256(json.dumps(request, sort_keys=True).encode())
    count = 0
    for folder, folders, names in os.walk(root):
        folders[:] = sorted(name for name in folders if name not in SKIPPED)
        for name in sorted(names):
            if name.endswith(SOURCES[request["kind"]]):
                path = os.path.join(folder, name)
                info = os.stat(path, follow_symlinks=False)
                digest.update(("%s\0%d\0%d\0" % (path, info.st_size, info.st_ctime_ns)).encode("utf-8", "replace"))
                count += 1
                if count > MAX_FILES:
                    raise CallError("compileError", "there are more than %d source files" % MAX_FILES)
    return digest.hexdigest()[:32]


# ---- C and C++ ----

NOT_DECLARED = re.compile(r"undeclared|not declared|not a member|has not been declared|undefined")


def c_signatures(source, out):
    """What GCC says each function defined in the file takes and returns: {name: (returns, [types])}."""
    listing = os.path.join(out, "signatures")
    worked, said = compiled(
        ["gcc", "-w", "-fsyntax-only", "-Dmain=stepladder_student_main", "-aux-info", listing, source]
    )
    if not worked:
        raise CallError("compileError", said)
    found = {}
    # /* solution.c:3:NF */ extern int power (int base, int exponent); /* ... */
    line = re.compile(r"/\* .*:\d+:.F \*/ (?:extern |static |inline )*(.*?)(\w+) \((.*)\); /\*")
    for match in filter(None, map(line.match, read(listing).splitlines())):
        returns, name, inside = match.groups()
        types, depth, start = [], 0, 0
        for at, char in enumerate(inside + ","):
            depth += (char in "([") - (char in ")]")
            if char == "," and depth == 0:
                types.append(inside[start:at].strip())
                start = at + 1
        if types == ["void"]:
            types = []
        # Without the parameter's name
        types = [re.sub(r"\b\w+$", "", text).strip() if text != "..." else text for text in types]
        if name != "stepladder_student_main":
            found[name] = (returns.strip(), types)
    return found


def c_function(at, name, returns, types):
    lines = ["static void stepladder_call_%d(const stepladder_value *args) {" % at]
    lines.append("    if (args->count != %d) {" % len(types))
    message = "%s takes %d arguments" % (name, len(types))
    lines.append('        stepladder_report("badArguments", NULL, "%s");\n        return;\n    }' % message)
    # Errors from here on are about this function's types
    lines.append('#line 1 "call:%d"' % at)
    for i, text in enumerate(types):
        value = "&args->items[%d]" % i
        plain = re.sub(r"\b(?:const|volatile|restrict)\b", "", text)
        plain = re.sub(r"\s+", " ", plain).replace(" *", "*").strip()
        if "(" in text or text == "..." or plain.count("*") > 2:
            lines.append('_Static_assert(0, "stepladder: parameter type");')
        elif plain == "char*":
            lines.append("char *p%d = stepladder_string(%s);" % (i, value))
        elif plain == "char**":
            lines.append("STEPLADDER_ARRAY(char *, p%d, %s, STEPLADDER_TEXT)" % (i, value))
        elif plain.count("*") == 1:
            lines.append("STEPLADDER_ARRAY(%s, p%d, %s, STEPLADDER_SCALAR)" % (plain[:-1], i, value))
        elif "*" in plain:
            lines.append('_Static_assert(0, "stepladder: parameter type");')
        else:
            lines.append("%s p%d = STEPLADDER_SCALAR(%s, %s);" % (plain, i, plain, value))
    call = "%s(%s)" % (name, ", ".join("p%d" % i for i in range(len(types))))
    lines.append('if (stepladder_problem) { stepladder_report("badArguments", NULL, stepladder_problem); return; }')
    if returns == "void":
        lines.append('%s; stepladder_begin(); fputs("null", stepladder_results); stepladder_end();' % call)
    else:
        lines.append("__auto_type result = %s;" % call)
        lines.append("stepladder_begin(); STEPLADDER_OUT(result); stepladder_end();")
    lines.append("}")
    return "\n".join(lines)


def cpp_name(name):
    name = name.replace(".", "::")
    # Not a member or variable of ours, or of std
    return name if "::" in name else "::" + name


def build_c(request, source, root, out):
    cpp = request["kind"] == "cpp"
    compiler = need("g++" if cpp else "gcc", "Use the GCC image, or install it with the setup command.")
    failed = {}
    signatures = None if cpp else c_signatures(source, out)
    names = list(request["functions"] if cpp else signatures)
    caller = os.path.join(out, "caller.cpp" if cpp else "caller.c")
    program = os.path.join(out, "caller")
    while True:
        functions = []
        dispatch = []
        for at, name in enumerate(names):
            if cpp:
                functions.append(
                    "static void stepladder_call_%d(const stepladder_value *args) {\n"
                    '#line 1 "call:%d"\nstepladder_caller::call(&%s, args);\n}'
                    % (at, at, cpp_name(name))
                )
            else:
                functions.append(c_function(at, name, *signatures[name]))
            dispatch.append(
                'if (!strcmp(name, "%s")) { stepladder_call_%d(args); continue; }' % (name, at)
            )
        body = request["sources"]["caller.cpp" if cpp else "caller.c"]
        body = body.replace("/*FUNCTIONS*/", "\n".join(functions) + '\n#line 1 "caller"')
        body = body.replace("/*DISPATCH*/", "\n        ".join(dispatch))
        # The student's file comes first, as it may choose what the system's headers offer
        write(caller, '#define main stepladder_student_main\n#include "%s"\n#undef main\n%s\n%s' % (
            source.replace("\\", "\\\\").replace('"', '\\"'), request["sources"]["tokens.h"], body))
        # Without the flag, a macro's error is at its definition instead of the call
        options = ["-std=gnu++20"] if cpp else ["-ftrack-macro-expansion=0"]
        worked, said = compiled([compiler, "-w", "-fdiagnostics-color=never", *options,
                                 "-I", os.path.dirname(source), "-o", program, caller, "-lm"])
        if worked:
            break
        wrong = {}
        for at, message in re.findall(r"^call:(\d+):\d+(?::\d+)?: error: (.*)$", said, re.M):
            wrong.setdefault(names[int(at)], message)
        if cpp:
            # Deeper errors only name the call they came from
            for at in re.findall(r"^call:(\d+):\d+(?::\d+)?:\s+required from here", said, re.M):
                wrong.setdefault(names[int(at)], "")
        if not wrong:
            raise CallError("compileError", said)
        for name, message in wrong.items():
            if NOT_DECLARED.search(message):
                failed[name] = ["notFound", "there is no function called %s" % name]
            elif "overloaded" in message or "no matching function" in message or "unresolved" in message:
                failed[name] = ["unsupportedValue", "%s is overloaded, a template or not static, so it can't be called this way" % name]
            else:
                failed[name] = ["unsupportedValue", "%s takes or returns a type that can't be passed" % name]
        names = [name for name in names if name not in wrong]
    if cpp and names:
        # A library function of that name, such as pow from cmath, isn't the student's
        _, symbols = compiled(["nm", "-C", "--defined-only", program])
        for name in names:
            if not re.search(r"^\S+ \w (?:[\w:]*::)?%s(?:\[abi:\w+\])?\(" % re.escape(name.replace(".", "::")), symbols, re.M):
                failed[name] = ["notFound", "there is no function called %s" % name]
    return {"argv": [program], "failed": failed}


# ---- Java ----


def build_java(request, source, root, out):
    javac = need("javac", "Use the Java image, or install a JDK with the setup command.")
    package = re.search(r"^\s*package\s+([\w.]+)\s*;", without_comments(read(source)), re.M)
    base = os.path.dirname(source)
    name = os.path.splitext(os.path.basename(source))[0]
    if package:
        for _ in package.group(1).split("."):
            base = os.path.dirname(base)
        name = package.group(1) + "." + name
    path = os.pathsep.join(filter(None, [base, os.environ.get("CLASSPATH")]))
    caller = os.path.join(out, "StepladderCaller.java")
    write(caller, request["sources"]["StepladderCaller.java"])
    worked, said = compiled([javac, "-nowarn", "-proc:none", "-encoding", "UTF-8", "-d", out,
                             "-sourcepath", base, "-cp", path, source, caller])
    if not worked:
        raise CallError("compileError", said)
    return {
        "argv": ["java", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-cp",
                 out + os.pathsep + path, "StepladderCaller", name],
        "failed": {},
    }


# ---- C# ----

# What a new console project imports without saying so
USINGS = "".join(
    "global using global::%s;\n" % name
    for name in ("System", "System.Collections.Generic", "System.IO", "System.Linq", "System.Net.Http",
                 "System.Threading", "System.Threading.Tasks")
)


def build_csharp(request, source, root, out):
    dotnet = os.path.realpath(need("dotnet", "Use the .NET image, or install the .NET SDK with the setup command."))
    home = os.path.dirname(dotnet)

    def newest(pattern):
        found = glob.glob(os.path.join(home, pattern))
        if not found:
            raise CallError("compileError", "the .NET SDK is incomplete: no %s" % pattern)
        return max(found, key=lambda path: [int(part) for part in re.findall(r"\d+", path[len(home):])])

    compiler = newest("sdk/*/Roslyn/bincore/csc.dll")
    references = newest("packs/Microsoft.NETCore.App.Ref/*/ref/net*")
    version = os.path.basename(newest("shared/Microsoft.NETCore.App/*"))
    listing = os.path.join(out, "references.rsp")
    write(listing, "\n".join('-r:"%s"' % path for path in glob.glob(references + "/*.dll")))
    usings = os.path.join(out, "Usings.cs")
    write(usings, USINGS)
    caller = os.path.join(out, "StepladderCaller.cs")
    write(caller, request["sources"]["StepladderCaller.cs"])

    def compile_csharp(target, output, *files):
        return [dotnet, compiler, "-nologo", "-warn:0", "-unsafe", "-target:" + target,
                "-out:" + os.path.join(out, output), "@" + listing, *files]

    # An assembly of its own, since the student's may have a Main or top-level statements
    ours = subprocess.Popen(compile_csharp("exe", "caller.dll", caller),
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    others = []
    for folder, folders, names in os.walk(root):
        folders[:] = [name for name in folders if name not in SKIPPED]
        others += [os.path.join(folder, name) for name in names if name.endswith(".cs")]
    problem = None
    # The file alone if that works, or else with the rest of the project
    for files in [[source]] + ([others] if len(others) > 1 else []):
        worked, said = compiled(compile_csharp("library", "student.dll", usings, *files))
        if not worked and "CS8805" in said:
            worked, said = compiled(compile_csharp("exe", "student.dll", usings, *files))
        if worked:
            break
        problem = problem or said
    said = ours.communicate()[0].decode("utf-8", "replace")
    if not worked:
        raise CallError("compileError", problem)
    if ours.returncode != 0:
        raise CallError("compileError", said)
    write(os.path.join(out, "caller.runtimeconfig.json"), json.dumps({"runtimeOptions": {
        "framework": {"name": "Microsoft.NETCore.App", "version": version},
        "configProperties": {"System.Globalization.Invariant": True},
    }}))
    name = os.path.splitext(os.path.basename(source))[0]
    return {"argv": [dotnet, os.path.join(out, "caller.dll"), os.path.join(out, "student.dll"), name, source],
            "failed": {}}


# ---- Go ----


def build_go(request, source, root, out):
    go = need("go", "Install it with the setup command.")
    folder = os.path.dirname(source)
    module = folder
    while not os.path.exists(os.path.join(module, "go.mod")) and module != root and len(module) > 1:
        module = os.path.dirname(module)
    has_module = os.path.exists(os.path.join(module, "go.mod"))
    if not has_module:
        module = folder
    copy = os.path.join(out, "module")
    shutil.copytree(module, copy, ignore=shutil.ignore_patterns(".git", "node_modules"))
    package_folder = os.path.join(copy, os.path.relpath(folder, module))
    # The student's own tests could have a TestMain of their own
    for path in glob.glob(os.path.join(glob.escape(package_folder), "*_test.go")):
        os.remove(path)
    package = re.search(r"^\s*package\s+(\w+)", without_comments(read(source)), re.M)
    if not package:
        raise CallError("compileError", "the file doesn't name its package")
    env = dict(os.environ, GOFLAGS="-mod=mod", GOPROXY="off", GOTOOLCHAIN="local", CGO_ENABLED="0")
    env.setdefault("GOCACHE", os.path.join(tempfile.gettempdir(), "go-build"))
    env.setdefault("GOPATH", os.path.join(tempfile.gettempdir(), "go"))
    if not has_module:
        version = compiled([go, "env", "GOVERSION"], env=env)[1]
        number = re.search(r"go(\d+\.\d+)", version)
        write(os.path.join(copy, "go.mod"), "module submission\n\ngo %s\n" % (number.group(1) if number else "1.21"))
    program = os.path.join(out, "caller")
    failed = {}
    names = list(request["functions"])
    while True:
        functions = "\n".join(
            '//line call_%d.go:1\n"%s": %s,' % (at, name, name) for at, name in enumerate(names)
        )
        text = request["sources"]["caller.go"].replace("package PACKAGE", "package " + package.group(1), 1)
        write(os.path.join(package_folder, "stepladder_call_test.go"), text.replace("/*FUNCTIONS*/", functions))
        worked, said = compiled([go, "test", "-c", "-vet=off", "-o", program, "."], cwd=package_folder, env=env)
        if worked:
            break
        wrong = {names[int(at)] for at in re.findall(r"call_(\d+)\.go:\d+(?::\d+)?: ", said)}
        if not wrong:
            raise CallError("compileError", said)
        for name in wrong:
            failed[name] = ["notFound", "there is no function called %s" % name]
        names = [name for name in names if name not in wrong]
    return {"argv": [program], "failed": failed}


BUILDS = {"c": build_c, "cpp": build_c, "java": build_java, "csharp": build_csharp, "go": build_go}


def main():
    request = json.load(sys.stdin.buffer)
    root = os.getcwd()
    source = os.path.abspath(request["file"])
    if not os.path.isfile(source):
        raise CallError("notFound", "there is no %s in the submission" % request["file"])
    kept = os.path.join(KEPT, fingerprint(root, request))
    answer = os.path.join(kept, "answer.json")
    if os.path.exists(answer):
        return json.loads(read(answer))
    os.makedirs(kept, exist_ok=True)
    # Calls made at the same time each build their own; the last one is kept
    out = tempfile.mkdtemp(dir=kept)
    try:
        built = BUILDS[request["kind"]](request, source, root, out)
    except CallError as err:
        # Kept too, so that every later test doesn't wait for the same error
        shutil.rmtree(os.path.join(out, "module"), ignore_errors=True)
        built = err.answer
    write(answer + "." + os.path.basename(out), json.dumps(built))
    os.replace(answer + "." + os.path.basename(out), answer)
    return built


try:
    print(json.dumps(main()))
except CallError as err:
    print(json.dumps(err.answer))
except OSError as err:
    print(json.dumps({"error": "compileError", "message": "%s: %s" % (err.strerror, err.filename)}))
