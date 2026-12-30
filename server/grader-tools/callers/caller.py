"""Calls functions in a student's Python file. Run in the student's container by
`submission call`, with the file as its argument and the calls, as JSON, on its input."""
import json
import os
import sys

MAX_DEPTH = 50
results = os.fdopen(int(os.environ.pop("STEPLADDER_RESULTS")), "w", encoding="utf-8")


class Unsupported(Exception):
    pass


def plain(value, depth=0):
    """The value as JSON types, or Unsupported."""
    if depth > MAX_DEPTH:
        raise Unsupported("a value nested more than %d deep" % MAX_DEPTH)
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, int):
        if value.bit_length() > 14000:
            raise Unsupported("a number of thousands of digits")
        return value
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            raise Unsupported("%r, which JSON has no number for" % value)
        return value
    if isinstance(value, (list, tuple)):
        return [plain(item, depth + 1) for item in value]
    if isinstance(value, dict):
        if not all(isinstance(key, str) for key in value):
            raise Unsupported("a dict whose keys aren't all text")
        return {key: plain(item, depth + 1) for key, item in value.items()}
    if type(value).__module__ == "numpy" and hasattr(value, "tolist"):
        return plain(value.tolist(), depth)
    raise Unsupported("a value of type %s" % type(value).__name__)


def report(status, **fields):
    results.write(json.dumps(dict(fields, status=status)) + "\n")
    results.flush()


def failed(status, err):
    try:
        message = str(err)
    except BaseException:
        message = ""
    report(status, error=type(err).__name__, message=message[:2000])


def load(path):
    import importlib.util

    name = os.path.splitext(os.path.basename(path))[0]
    sys.argv = [path]
    sys.path[0] = os.path.dirname(os.path.abspath(path))
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def call(module, name, args):
    import inspect

    function = module
    for part in name.split("."):
        function = getattr(function, part, None)
    if not callable(function):
        return report("notFound", message="there is no function called %s" % name)
    try:
        inspect.signature(function).bind(*args)
    except TypeError as err:
        return report("badArguments", message=str(err))
    except ValueError:
        pass
    try:
        value = function(*args)
        if inspect.iscoroutine(value):
            import asyncio

            value = asyncio.run(value)
    except BaseException as err:
        return failed("threw", err)
    try:
        report("returned", value=plain(value))
    except Unsupported as err:
        report("unsupportedValue", message="%s returned %s" % (name, err))


calls = json.load(sys.stdin.buffer)
try:
    student = load(sys.argv[1])
except BaseException as err:
    student = None
    for _ in calls:
        failed("loadError", err)
if student:
    for item in calls:
        call(student, item["function"], item["args"])
sys.stdout.flush()
sys.stderr.flush()
# Not a normal exit, which would wait for threads the student's code left running
os._exit(0)
