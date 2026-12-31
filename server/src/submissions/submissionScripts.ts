import { callerSources } from './graderTools';

/**
 * The two Python programs that let a grader use the student's container without sharing one
 * with it (see gradingPair.ts):
 *
 * - SUBMISSION_HELPER_SCRIPT runs as root in the student container and starts what the grader
 *   asks for, as the unprivileged student user.
 * - submissionCommand() is the `submission` command on the grader container's PATH.
 *
 * `submission call` also uses the programs in grader-tools/callers, which run in the student
 * container: one per student language, and build.py, which compiles them.
 *
 * They talk over a Unix socket, one connection per command, in frames: a one-byte kind, a
 * four-byte length, then the data. Python 3.9 (the oldest approved image) has to run both.
 */
const FRAMES = String.raw`
HEADER = struct.Struct("!cI")
CHUNK = 64 * 1024


def frame(kind, data=b""):
    return HEADER.pack(kind, len(data)) + data


class Frames:
    """Splits what arrives on a socket back into frames."""

    def __init__(self):
        self.data = bytearray()

    def feed(self, data):
        self.data += data

    def __iter__(self):
        while len(self.data) >= HEADER.size:
            kind, size = HEADER.unpack_from(self.data)
            end = HEADER.size + size
            if len(self.data) < end:
                return
            body = bytes(self.data[HEADER.size:end])
            del self.data[:end]
            yield kind, body
`;

/**
 * The student container's only long-lived process. Args, as JSON: socketPath, uid, gid,
 * defaultDir, lifetimeSeconds, preparedMark (a file made once the submission was unpacked,
 * if the grader isn't to have uploaded files).
 *
 * It must never read, write or run anything of the student's as root: every command, and the
 * file copies too, run as the student user, so the kernel does the checking.
 *
 * If it dies the container stops with it, and the grader's command reports the run as lost.
 */
export const SUBMISSION_HELPER_SCRIPT = String.raw`
import errno, json, os, resource, select, signal, socket, struct, subprocess, sys, threading, time

settings = json.loads(sys.argv[1])
${FRAMES}
# Reading from a program or from the grader pauses while this much is waiting to be passed on
MAX_WAITING = 256 * 1024
# What a finished program left in its pipes is read up to here; a pipe holds 64 KB by default
MAX_LEFT_IN_PIPE = 1024 * 1024
# First in line when memory runs out, so the kernel stops the student's program, not this
RUN = 'echo 1000 2>/dev/null > /proc/self/oom_score_adj; exec "$@"'

# Held while commands start and finish, so clearing up can't hit one that is just starting
lock = threading.Lock()
active = 0


def student_processes_left():
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        try:
            with open("/proc/%s/status" % name) as status:
                fields = dict(line.split(":", 1) for line in status if ":" in line)
        except OSError:
            continue
        uids = fields.get("Uid", "").split()
        if str(settings["uid"]) in uids and not fields["State"].strip().startswith("Z"):
            return True
    return False


def kill_everything():
    """Kill all the student's processes, however they were detached or how fast they fork.

    -1 is every process but this one and the container's init. It is one step for the kernel,
    so a fork bomb can't outrun it, and it needs no new process of our own."""
    until = time.monotonic() + 5
    while True:
        try:
            os.kill(-1, signal.SIGKILL)
        except ProcessLookupError:
            return
        if not student_processes_left() or time.monotonic() > until:
            return
        time.sleep(0.005)


def prepared_at():
    try:
        return os.stat(settings["preparedMark"]).st_ctime_ns
    except FileNotFoundError:
        return 0


def spawn(request, results):
    argv = request["argv"]
    if request.get("python"):
        # Our own file copies: not whichever python3 the setup command put on the PATH
        argv = [sys.executable, "-I", "-S", "-c"] + argv
        if request.get("refuseUploads"):
            argv.append(str(prepared_at()))
    env = dict(os.environ, PYTHONUNBUFFERED="1")
    env.update(request.get("env") or {})
    if results is not None:
        env["STEPLADDER_RESULTS"] = str(results)
        # Or the student couldn't open it by its /dev/fd name, as Java and .NET do
        os.fchown(results, settings["uid"], settings["gid"])
    return subprocess.Popen(
        ["/bin/sh", "-c", RUN, "sh"] + argv,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=0,
        cwd=os.path.join(settings["defaultDir"], request.get("cwd") or ""),
        env=env,
        user=settings["uid"],
        group=settings["gid"],
        extra_groups=[],
        umask=0o022,
        start_new_session=True,
        pass_fds=() if results is None else (results,),
    )


def start(request, results=None):
    """The started process, or None and why it couldn't start. Call with the lock held.
    results is the end of a pipe the program gets besides its usual output."""
    for attempt in (1, 2):
        try:
            return spawn(request, results), None
        except OSError as err:
            if err.errno in (errno.EAGAIN, errno.ENOMEM) and attempt == 1:
                # The student's processes used up the container's limit
                kill_everything()
                continue
            return None, "%s: %s" % (err.strerror, err.filename) if err.filename else str(err)
        except ValueError as err:
            return None, str(err)


class Output:
    """One of a program's output streams, up to the limit."""

    def __init__(self, kind, pipe, limit):
        self.kind = kind
        self.pipe = pipe
        self.room = limit
        self.truncated = False
        os.set_blocking(pipe.fileno(), False)

    def read(self, waiting):
        """Move one chunk along. Returns its size, or 0 when there is nothing to read now."""
        try:
            data = os.read(self.pipe.fileno(), CHUNK)
        except BlockingIOError:
            return 0
        if not data:
            self.pipe.close()
            return 0
        kept = data[: self.room]
        self.room -= len(kept)
        # Past the limit it is still read, or the program would stall on a full pipe
        self.truncated = self.truncated or len(kept) < len(data)
        if kept:
            waiting += frame(self.kind, kept)
        return len(data)


def has_exited(process):
    # Leaves it unreaped, so its process group can't be reused before it is killed
    options = os.WEXITED | os.WNOWAIT | os.WNOHANG
    return os.waitid(os.P_PID, process.pid, options) is not None


def relay(connection, frames, process, outputs, waiting, timeout):
    """Pass input and output along until the program ends. Returns whether it ran out of time."""
    deadline = None if timeout is None else time.monotonic() + timeout
    to_program = bytearray()
    input_ended = False
    try:
        exit_fd = os.pidfd_open(process.pid)
    except (AttributeError, OSError):
        exit_fd = None
    try:
        while not has_exited(process):
            left = None if deadline is None else deadline - time.monotonic()
            if left is not None and left <= 0:
                return True
            for kind, body in frames:
                if kind == b"I" and not process.stdin.closed:
                    to_program += body
                elif kind == b"E":
                    input_ended = True
            if input_ended and not to_program and not process.stdin.closed:
                process.stdin.close()

            poll = select.poll()
            # With no events asked for, this still reports the grader's side closing
            wanted = select.POLLIN if len(to_program) < MAX_WAITING else 0
            poll.register(connection, wanted | (select.POLLOUT if waiting else 0))
            if to_program:
                poll.register(process.stdin, select.POLLOUT)
            by_fd = {}
            if len(waiting) < MAX_WAITING:
                for output in outputs:
                    if not output.pipe.closed:
                        by_fd[output.pipe.fileno()] = output
                        poll.register(output.pipe, select.POLLIN)
            if exit_fd is not None:
                poll.register(exit_fd, select.POLLIN)
            else:
                left = 0.02 if left is None else min(left, 0.02)
            ready = dict(poll.poll(None if left is None else max(1, int(left * 1000))))

            events = ready.get(connection.fileno(), 0)
            if events & (select.POLLHUP | select.POLLERR):
                raise ConnectionError("The grader stopped waiting")
            if events & select.POLLIN:
                data = connection.recv(CHUNK)
                if not data:
                    raise ConnectionError("The grader stopped waiting")
                frames.feed(data)
            if events & select.POLLOUT:
                try:
                    del waiting[: connection.send(waiting)]
                except BlockingIOError:
                    pass
            if to_program and process.stdin.fileno() in ready:
                try:
                    del to_program[: os.write(process.stdin.fileno(), to_program[:CHUNK])]
                except BlockingIOError:
                    pass
                except OSError:
                    # The program closed its input; the rest has nowhere to go
                    to_program.clear()
                    process.stdin.close()
            for fd, output in by_fd.items():
                if fd in ready:
                    output.read(waiting)
        return False
    finally:
        if exit_fd is not None:
            os.close(exit_fd)


def finish(process):
    """Kill whatever is left of the command's process group and collect its exit code."""
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    return process.wait()


def run(connection, frames, request):
    global active
    results = None
    with lock:
        if request.get("results"):
            reading, writing = os.pipe()
            results = os.fdopen(reading, "rb", buffering=0)
            try:
                process, problem = start(request, writing)
            finally:
                os.close(writing)
        else:
            process, problem = start(request)
        if process:
            active += 1
    if not process:
        if results:
            results.close()
        connection.setblocking(True)
        connection.sendall(frame(b"S", json.dumps({"status": "notStarted", "problem": problem}).encode()))
        return

    started = time.monotonic()
    waiting = bytearray()
    limit = request["maxOutput"]
    outputs = []
    timed_out = False
    try:
        outputs = [Output(b"O", process.stdout, limit), Output(b"X", process.stderr, limit)]
        if results:
            outputs.append(Output(b"V", results, limit))
        os.set_blocking(process.stdin.fileno(), False)
        timed_out = relay(connection, frames, process, outputs, waiting, request.get("timeout"))
    finally:
        code = finish(process)
        duration = time.monotonic() - started
        for output in outputs:
            # Not until the end: a detached process may hold the pipe open, and keep writing
            total = 0
            while not output.pipe.closed and total < MAX_LEFT_IN_PIPE:
                size = output.read(waiting)
                if not size:
                    break
                total += size
        for pipe in filter(None, (process.stdin, process.stdout, process.stderr, results)):
            pipe.close()
        with lock:
            active -= 1
            if active == 0:
                kill_everything()

    if timed_out:
        status = "timedOut"
    elif code < 0:
        status = "signaled"
    else:
        status = "exited"
    waiting += frame(b"S", json.dumps({
        "status": status,
        "exitCode": code if status == "exited" else None,
        "signal": -code if status == "signaled" else None,
        "durationSeconds": round(duration, 3),
        "stdoutTruncated": outputs[0].truncated,
        "stderrTruncated": outputs[1].truncated,
    }).encode())
    connection.setblocking(True)
    connection.sendall(waiting)


def serve(connection):
    try:
        frames = Frames()
        connection.settimeout(10)
        while True:
            data = connection.recv(CHUNK)
            if not data:
                return
            frames.feed(data)
            first = next(iter(frames), None)
            if first:
                break
        connection.setblocking(False)
        run(connection, frames, json.loads(first[1]))
    except OSError:
        # The grader's command went away; its program has been stopped
        pass
    finally:
        connection.close()


def main():
    # Ends this process, and so the container, if the worker dies before removing it
    signal.alarm(settings["lifetimeSeconds"])
    # No core dumps: a crash would take seconds. 1 turns off the ones piped to a program too
    resource.setrlimit(resource.RLIMIT_CORE, (1, 1))
    path = settings["socketPath"]
    if os.path.lexists(path):
        os.remove(path)
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(path)
    # The grader is unprivileged in its own container. In this one the folder is root's
    os.chmod(path, 0o666)
    server.listen(64)
    while True:
        try:
            connection, _ = server.accept()
        except OSError:
            time.sleep(0.05)
            continue
        for attempt in (1, 2):
            try:
                threading.Thread(target=serve, args=(connection,), daemon=True).start()
                break
            except RuntimeError:
                # No processes left for a new thread either
                if attempt == 1:
                    with lock:
                        kill_everything()
                else:
                    connection.close()


main()
`;

/** Waits until the helper answers. Args: the socket's path, seconds to wait. */
export const HELPER_READY_SCRIPT = String.raw`
import socket, sys, time

until = time.monotonic() + float(sys.argv[2])
while True:
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            probe.connect(sys.argv[1])
        break
    except OSError as err:
        if time.monotonic() > until:
            sys.exit(str(err))
        time.sleep(0.02)
`;

/** Writes its input to a file. Runs as the student. Args: path, file name, mode, size. */
const PUT_SCRIPT = String.raw`
import os, shutil, sys

path, name, mode, size = sys.argv[1], sys.argv[2], int(sys.argv[3], 8), int(sys.argv[4])
if path.endswith("/") or os.path.isdir(path):
    path = os.path.join(path, name)
folder = os.path.dirname(path) or "."
partial = os.path.join(folder, ".put-" + os.urandom(8).hex())
try:
    os.makedirs(folder, exist_ok=True)
    with open(partial, "xb") as target:
        shutil.copyfileobj(sys.stdin.buffer, target)
        if target.tell() != size:
            raise OSError("incomplete file transfer")
    os.chmod(partial, mode)
    os.replace(partial, path)
except OSError as err:
    if os.path.lexists(partial):
        os.remove(partial)
    sys.exit("Could not write %s: %s" % (path, err.strerror or err))
`;

/**
 * Prints a file, if it is a regular one. Runs as the student. Args: path, size limit, and
 * when the submission was unpacked: a file that hasn't changed since is the student's upload.
 * It goes by time, not content, since a program may write just what the student uploaded.
 */
const GET_SCRIPT = String.raw`
import errno, os, shutil, stat, sys

path, limit = sys.argv[1], int(sys.argv[2])
try:
    # Not through a link, and without waiting for the other end of a named pipe
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
except OSError as err:
    if err.errno in (errno.ELOOP, errno.ENXIO):
        sys.exit("%s is not a regular file" % path)
    sys.exit("Could not read %s: %s" % (path, err.strerror))
info = os.fstat(fd)
if not stat.S_ISREG(info.st_mode):
    sys.exit("%s is not a regular file" % path)
if info.st_ctime_ns <= int(sys.argv[3]):
    sys.exit("%s is unchanged from the submission. To read uploaded files, enable"
             " 'Share submitted files with the grader' in the grader config" % path)
if info.st_size > limit:
    sys.exit("%s is larger than %d bytes" % (path, limit))
with open(fd, "rb") as source:
    shutil.copyfileobj(source, sys.stdout.buffer)
`;

/** The options a grader doesn't give. */
export const DEFAULT_RUN_TIMEOUT_SECONDS = 10;
export const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;
export const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;
const COPY_TIMEOUT_SECONDS = 60;
/** To compile a student's file for `submission call`. Go is the slowest, the first time. */
const COMPILE_TIMEOUT_SECONDS = 120;

/** Exit codes of the command's own, as with coreutils timeout and docker run. */
export const SUBMISSION_TIMED_OUT = 124;
export const SUBMISSION_FAILED = 125;

/** The source of the `submission` command, which finds the helper at `socketPath`. */
export function submissionCommand(
  socketPath: string,
  callers = callerSources(),
): string {
  return String.raw`#!/usr/bin/env -S python3 -I -S
"""Run commands, call functions, and copy files in the student container. See: submission --help"""
import argparse, json, math, os, re, select, signal, socket, struct, sys

SOCKET_PATH = ${JSON.stringify(socketPath)}
TIMED_OUT = ${SUBMISSION_TIMED_OUT}
FAILED = ${SUBMISSION_FAILED}
${FRAMES}
PUT_SCRIPT = ${JSON.stringify(PUT_SCRIPT)}
GET_SCRIPT = ${JSON.stringify(GET_SCRIPT)}
# The programs that call the student's functions, by file name
CALLERS = ${JSON.stringify(callers)}


def fail(message, code=FAILED):
    print("submission: %s" % message, file=sys.stderr)
    sys.exit(code)


class Parser(argparse.ArgumentParser):
    def error(self, message):
        self.print_usage(sys.stderr)
        fail(message)


def write_all(fd, data):
    data = memoryview(data)
    while data:
        try:
            data = data[os.write(fd, data):]
        except BlockingIOError:
            select.select([], [fd], [])


def talk(request, source, write_stdout, given=b"", write_results=None, write_stderr=None):
    """Run one request, with the given input and then what the source fd has (or neither).
    Returns the helper's status, or None if the student's container stopped before it could
    give one."""
    connection = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        connection.connect(SOCKET_PATH)
    except OSError:
        return None
    connection.setblocking(False)
    waiting = bytearray(frame(b"R", json.dumps(request).encode()))
    for at in range(0, len(given), CHUNK):
        waiting += frame(b"I", given[at:at + CHUNK])
    if source is None:
        waiting += frame(b"E")
    frames = Frames()
    while True:
        reading = [connection]
        if source is not None and not waiting:
            reading.append(source)
        readable, writable, _ = select.select(reading, [connection] if waiting else [], [])
        if writable:
            try:
                del waiting[: connection.send(waiting, socket.MSG_NOSIGNAL)]
            except BlockingIOError:
                pass
            except OSError:
                # The program ended without reading all its input; its status is on the way
                waiting.clear()
                source = None
        if source is not None and source in readable:
            data = os.read(source, CHUNK)
            waiting += frame(b"I", data) if data else frame(b"E")
            if not data:
                source = None
        if connection in readable:
            try:
                data = connection.recv(CHUNK)
            except BlockingIOError:
                continue
            except OSError:
                return None
            if not data:
                return None
            frames.feed(data)
            for kind, body in frames:
                if kind == b"O":
                    write_stdout(body)
                elif kind == b"X":
                    (write_stderr or (lambda data: write_all(2, data)))(body)
                elif kind == b"V" and write_results:
                    write_results(body)
                elif kind == b"S":
                    return json.loads(body)


def seconds(text):
    if text == "none":
        return None
    value = float(text)
    if not 0 < value < 1e6:
        raise ValueError(text)
    return value


def size(text):
    value = int(text)
    if value < 0:
        raise ValueError(text)
    return value


def variable(text):
    name, equals, value = text.partition("=")
    if not name or not equals:
        raise ValueError(text)
    return name, value


def save_status(path, status):
    # Whole or not at all, for a grader that reads it while the command runs
    partial = "%s.%d" % (path, os.getpid())
    with open(partial, "w") as target:
        json.dump(status, target)
    os.replace(partial, path)


def begin_status(options):
    if options.status:
        # An earlier command's status must not pass for this one's
        try:
            if os.path.lexists(options.status):
                os.remove(options.status)
            save_status(options.status, {"status": "running"})
        except OSError as err:
            fail("cannot write status file %s: %s" % (options.status, err.strerror))


def how_it_ended(answer):
    """The helper's status, as the status file has it."""
    number = answer.get("signal")
    return {
        "status": answer["status"],
        "exitCode": answer.get("exitCode"),
        "signal": signal.Signals(number).name if number in list(signal.Signals) else number,
        "timedOut": answer["status"] == "timedOut",
        "durationSeconds": answer.get("durationSeconds"),
        "stdoutTruncated": answer.get("stdoutTruncated", False),
        "stderrTruncated": answer.get("stderrTruncated", False),
    }


LOST = {"status": "lost", "problem": "the student container stopped"}


def run(options, command):
    begin_status(options)
    try:
        os.fstat(0)
        source = 0
    except OSError:
        source = None
    answer = talk(
        {
            "argv": command,
            "cwd": options.cwd,
            "env": dict(options.env),
            "timeout": options.timeout,
            "maxOutput": options.max_output,
        },
        source,
        lambda data: write_all(1, data),
    ) or LOST
    kind = answer["status"]
    if options.status:
        save_status(options.status, how_it_ended(answer))
    if kind == "exited":
        return answer["exitCode"]
    if kind == "signaled":
        return 128 + answer["signal"]
    if kind == "timedOut":
        return TIMED_OUT
    fail(answer["problem"])


# ---- submission call ----

MAX_DEPTH = 50
FUNCTION = re.compile(r"[A-Za-z_$][\w$]*(?:(?:\.|::)[A-Za-z_$][\w$]*)*")
COMPILED = {
    ".c": "c", ".cpp": "cpp", ".cc": "cpp", ".cxx": "cpp",
    ".java": "java", ".cs": "csharp", ".go": "go",
}
NODE = ["node", "--input-type=module"]
# Node.js 24 runs TypeScript, but enums need this. Older versions don't know the options
NODE_TYPESCRIPT = [
    "sh", "-c",
    'if node --experimental-transform-types -e "" 2>/dev/null; then'
    ' set -- --experimental-transform-types --disable-warning=ExperimentalWarning "$@"; fi;'
    ' exec node --input-type=module "$@"', "sh",
]
CALLER_FILES = {
    "c": ["tokens.h", "caller.c"], "cpp": ["tokens.h", "caller.cpp"],
    "java": ["StepladderCaller.java"], "csharp": ["StepladderCaller.cs"], "go": ["caller.go"],
}
# What a caller may say about a call. How the program ended says the rest
CALL_STATUSES = {
    "returned", "threw", "loadError", "notFound", "badArguments", "unsupportedValue",
}


class NotJson(ValueError):
    pass


def no_constant(text):
    raise NotJson("%s is not valid JSON" % text)


def tidy(value, depth=0):
    """The value with whole numbers written the same whatever language they came from (32, not
    32.0), or NotJson if some language's JSON reader wouldn't take it."""
    if depth > MAX_DEPTH:
        raise NotJson("value exceeds maximum nesting depth (%d)" % MAX_DEPTH)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise NotJson("non-finite number (NaN or Infinity) is not valid JSON")
        return int(value) if value.is_integer() and abs(value) < 2 ** 53 else value
    if isinstance(value, str):
        try:
            value.encode("utf-8")
        except UnicodeEncodeError:
            raise NotJson("string contains invalid UTF-8 surrogate")
    elif isinstance(value, list):
        return [tidy(item, depth + 1) for item in value]
    elif isinstance(value, dict):
        return {tidy(key, depth): tidy(item, depth + 1) for key, item in value.items()}
    return value


def read_json(text):
    try:
        return json.loads(text, parse_constant=no_constant)
    except RecursionError:
        raise NotJson("value exceeds maximum nesting depth")


def write_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def tokens(value):
    """TOKENS: the calls as a caller without a JSON reader gets them, one value after another.
    A line has a letter and maybe a number: n(ull), t(rue), f(alse), i 5, d 2.5, s (the size of
    the text on the next line), l (how many values follow), m (how many keys and values)."""
    if value is None:
        return b"n\n"
    if isinstance(value, bool):
        return b"t\n" if value else b"f\n"
    if isinstance(value, int):
        return b"i %d\n" % value
    if isinstance(value, float):
        return b"d %s\n" % repr(value).encode()
    if isinstance(value, str):
        text = value.encode("utf-8")
        return b"s %d\n%s\n" % (len(text), text)
    if isinstance(value, list):
        return b"l %d\n" % len(value) + b"".join(map(tokens, value))
    return b"m %d\n" % len(value) + b"".join(
        tokens(key) + tokens(item) for key, item in value.items()
    )


def read_calls(options, calls):
    """The calls to make: a list of {"function", "args"}."""
    if options.batch is None:
        if not options.function:
            calls.error("missing function name after file")
        args = []
        for text in options.args:
            try:
                args.append(read_json(text))
            except ValueError:
                fail("argument %s is not valid JSON (quote strings as '\"%s\"',"
                     " and place options before the file)" % (text, text.strip("\"'")))
        wanted = [{"function": options.function, "args": args}]
    else:
        if options.function:
            calls.error("cannot pass a function name with --batch; list calls in the batch file instead")
        try:
            if options.batch == "-":
                text = sys.stdin.buffer.read()
            else:
                with open(options.batch, "rb") as source:
                    text = source.read()
            wanted = read_json(text)
        except OSError as err:
            fail("cannot read %s: %s" % (options.batch, err.strerror))
        except ValueError as err:
            fail("batch file is not valid JSON: %s" % err)
    if not isinstance(wanted, list):
        fail('batch file must be a JSON array of {"function": "name", "args": [...]} objects')
    read = []
    for item in wanted:
        if (
            not isinstance(item, dict) or not set(item) <= {"function", "args"}
            or not isinstance(item.get("function"), str) or not isinstance(item.get("args", []), list)
        ):
            fail('each call must be {"function": "name", "args": [...]}, got %s' % write_json(item)[:200])
        if not FUNCTION.fullmatch(item["function"]):
            fail("invalid function name: %s" % item["function"])
        try:
            args = [tidy_argument(value) for value in item.get("args", [])]
        except NotJson as err:
            fail("invalid argument for %s: %s" % (item["function"], err))
        read.append({"function": item["function"], "args": args})
    return read


def tidy_argument(value):
    # Only the checks: 2.0 stays 2.0 on its way to the student's code
    tidy(value)
    return value


def read_result(line):
    """What a caller said about one call. The student's code could have written it, so nothing
    about it is taken for granted; that changes no more than what its function returns could."""
    try:
        said = read_json(line.decode("utf-8"))
        status = said["status"]
        if status not in CALL_STATUSES:
            raise NotJson(status)
        if status == "returned":
            return {"status": status, "value": tidy(said["value"])}
        result = {"status": status}
        for key in ("error", "message"):
            if said.get(key) is not None:
                result[key] = str(said[key]).encode("utf-8", "replace").decode()[:4000]
        return result
    except (ValueError, KeyError, TypeError, RecursionError) as err:
        message = str(err) if isinstance(err, NotJson) else "not valid JSON"
        return {"status": "unsupportedValue", "message": "return value cannot be serialized: " + message}


def prepare_call(options, kind, functions):
    """Compile a caller for these functions. Returns what build.py answered."""
    request = {
        "kind": kind,
        "file": options.file,
        "functions": functions,
        "sources": {name: CALLERS[name] for name in CALLER_FILES[kind]},
    }
    said = bytearray()
    ended = talk(
        {
            "python": True,
            "argv": [CALLERS["build.py"]],
            "timeout": ${COMPILE_TIMEOUT_SECONDS},
            "maxOutput": 1024 * 1024,
        },
        None,
        said.extend,
        json.dumps(request).encode(),
    ) or LOST
    if ended["status"] in ("lost", "notStarted"):
        return ended
    if ended["status"] == "timedOut":
        return {"error": "compileError", "message": "compilation timed out after ${COMPILE_TIMEOUT_SECONDS} seconds"}
    try:
        answer = read_json(said.decode("utf-8"))
        if "error" in answer:
            return {"error": "notFound" if answer["error"] == "notFound" else "compileError",
                    "message": str(answer["message"])}
        return {"argv": [str(part) for part in answer["argv"]],
                "failed": {str(name): [str(why[0]), str(why[1])] for name, why in answer["failed"].items()}}
    except (ValueError, KeyError, TypeError, AttributeError):
        return {"error": "compileError", "message": "compiler exited unexpectedly (it may have run out of memory)"}


def make_calls(options, calls):
    """Make the calls in one program. Returns a result for each, and how the program ended."""
    extension = os.path.splitext(options.file)[1].lower()
    kind = COMPILED.get(extension)
    results = [None] * len(calls)
    if kind:
        built = prepare_call(options, kind, sorted({call["function"] for call in calls}))
        if "status" in built:
            return [{"status": built["status"], "message": built["problem"]} for _ in calls], built
        if "error" in built:
            failure = {"status": built["error"], "message": built["message"]}
            return [failure for _ in calls], {"status": failure["status"]}
        argv = built["argv"]
        for at, call in enumerate(calls):
            if call["function"] in built["failed"]:
                status, message = built["failed"][call["function"]]
                results[at] = {"status": status if status in CALL_STATUSES else "notFound", "message": message}
    elif extension == ".py":
        argv = ["python3", "-c", CALLERS["caller.py"], options.file]
    elif extension in (".js", ".mjs", ".cjs"):
        argv = NODE + ["-e", CALLERS["caller.mjs"], options.file]
    elif extension in (".ts", ".mts", ".cts"):
        argv = NODE_TYPESCRIPT + ["-e", CALLERS["caller.mjs"], options.file]
    else:
        fail("unsupported file type for %s (supported: Python, JavaScript, TypeScript, Java, C#,"
             " C, C++, Go). Use 'submission run' instead" % options.file)
    left = [at for at, result in enumerate(results) if result is None]
    if not left:
        return results, {"status": results[0]["status"]} if results else {"status": "returned"}
    wanted = [calls[at] for at in left]
    if kind in ("c", "cpp", "java"):
        given = tokens([[call["function"], call["args"]] for call in wanted])
    else:
        given = json.dumps(wanted).encode()
    said = bytearray()
    ended = talk(
        {
            "argv": argv,
            "timeout": options.timeout,
            "maxOutput": options.max_output,
            "results": True,
        },
        None,
        # Only a value may be on this command's own output
        lambda data: write_all(2, data),
        given,
        said.extend,
    ) or LOST
    # A last line without an end was cut off
    for at, line in zip(left, said.split(b"\n")[:-1]):
        results[at] = read_result(line)
    if ended["status"] == "exited" and len(said) >= options.max_output:
        rest = {"status": "unsupportedValue", "message": "call results exceed --max-output"}
    elif ended["status"] == "exited" and ended["exitCode"] == 127:
        rest = {"status": "notStarted", "message": "%s is not installed in the student container" % (
            "python3" if extension == ".py" else "node" if not kind else kind)}
    else:
        rest = {"status": ended["status"], "message": {
            "exited": "program exited before returning a result",
            "timedOut": "timed out after %s seconds" % options.timeout,
        }.get(ended["status"], ended.get("problem"))}
        if ended["status"] == "signaled":
            rest["message"] = "terminated by signal %s" % how_it_ended(ended)["signal"]
    return [result or rest for result in results], ended


def call(options, parser):
    calls = read_calls(options, parser)
    begin_status(options)
    results, ended = make_calls(options, calls)
    for item, result in zip(calls, results):
        if result["status"] != "returned":
            why = ": ".join(filter(None, (result.get("error"), result.get("message"))))
            print("submission: %s %s: %s" % (item["function"], result["status"], why), file=sys.stderr)
    failure = next((result for result in results if result["status"] != "returned"), None)
    status = failure["status"] if failure else "returned"
    if options.status:
        saved = dict(how_it_ended(ended), status=status, timedOut=status == "timedOut")
        for key in ("error", "message"):
            saved[key] = failure.get(key) if failure else None
        save_status(options.status, saved)
    if options.batch is not None:
        write_all(1, write_json(results).encode("utf-8") + b"\n")
    elif not failure:
        write_all(1, write_json(results[0]["value"]).encode("utf-8") + b"\n")
    if status in ("lost", "notStarted"):
        return FAILED
    return {"returned": 0, "timedOut": TIMED_OUT}.get(status, 1)


def copy(argv, source, write_stdout, max_output, refuse_uploads=False):
    """Run one of the file scripts as the student. Returns only if it worked."""
    answer = talk(
        {
            "python": True,
            "refuseUploads": refuse_uploads,
            "argv": argv,
            "timeout": ${COPY_TIMEOUT_SECONDS},
            "maxOutput": max_output,
        },
        source,
        write_stdout,
    ) or LOST
    if answer["status"] in ("lost", "notStarted"):
        fail(answer["problem"])
    if answer["status"] == "timedOut":
        fail("file copy timed out", TIMED_OUT)
    if answer.get("exitCode") != 0:
        # The script has said why
        sys.exit(1)
    return answer


def put(options):
    try:
        source = os.open(options.file, os.O_RDONLY)
        if os.path.isdir(options.file):
            fail("%s is a directory; 'submission put' copies a single file" % options.file, 1)
    except OSError as err:
        fail("cannot read %s: %s" % (options.file, err.strerror), 1)
    info = os.fstat(source)
    copy(
        [PUT_SCRIPT, options.path, os.path.basename(options.file),
         oct(info.st_mode & 0o777 | 0o600), str(info.st_size)],
        source,
        lambda data: None,
        CHUNK,
    )


def get(options):
    destination = options.file
    if destination.endswith("/") or os.path.isdir(destination):
        destination = os.path.join(destination, os.path.basename(options.path))
    partial = "%s.%d" % (destination, os.getpid())
    try:
        target = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    except OSError as err:
        fail("cannot write %s: %s" % (destination, err.strerror), 1)
    try:
        # One byte over, to tell a file that grew past the limit while it was read
        answer = copy(
            [GET_SCRIPT, options.path, str(options.max_size)],
            None,
            lambda data: write_all(target, data),
            options.max_size + 1,
            refuse_uploads=True,
        )
        if answer["stdoutTruncated"] or os.fstat(target).st_size > options.max_size:
            fail("%s is larger than %d bytes" % (options.path, options.max_size), 1)
        os.replace(partial, destination)
    except OSError as err:
        fail("cannot write %s: %s" % (destination, err.strerror), 1)
    finally:
        os.close(target)
        if os.path.lexists(partial):
            os.remove(partial)


def main():
    # As other commands do: stop when whatever reads the output has stopped
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    parser = Parser(prog="submission", description="Run commands, call functions, and copy files in the student container.")
    actions = parser.add_subparsers(dest="action", required=True, metavar="action")

    runs = actions.add_parser(
        "run",
        help="run a command in the student container",
        usage="submission run [options] -- command [arguments]",
        description="Passes stdin, stdout, stderr, and exit code through. Exits %d on timeout"
        " and %d if the command could not run." % (TIMED_OUT, FAILED),
    )
    runs.add_argument("--timeout", type=seconds, default=${DEFAULT_RUN_TIMEOUT_SECONDS}, metavar="SECONDS",
                      help='timeout in seconds (default: %(default)s, or "none" for servers)')
    runs.add_argument("--max-output", type=size, default=${DEFAULT_MAX_OUTPUT_BYTES}, metavar="BYTES",
                      help="max bytes kept for each of stdout and stderr (default: %(default)s)")
    runs.add_argument("--cwd", default="", metavar="DIR",
                      help="working directory relative to the submission folder (default: submission folder)")
    runs.add_argument("--env", type=variable, action="append", default=[], metavar="NAME=VALUE")
    runs.add_argument("--status", metavar="FILE", help="write command status as JSON to this file")

    calls = actions.add_parser(
        "call",
        help="call a function in student code",
        usage="submission call [options] file function [arguments]\n"
        "       submission call [options] --batch calls.json file",
        description="Prints the return value as JSON to stdout and program output to stderr."
        " Exits %d on timeout, 1 on call or compile errors, and %d if the call could not start." % (TIMED_OUT, FAILED),
    )
    calls.add_argument("--timeout", type=seconds, default=${DEFAULT_RUN_TIMEOUT_SECONDS}, metavar="SECONDS",
                       help="timeout in seconds, excluding compilation (default: %(default)s)")
    calls.add_argument("--max-output", type=size, default=${DEFAULT_MAX_OUTPUT_BYTES}, metavar="BYTES",
                       help="max bytes kept for return values and output (default: %(default)s)")
    calls.add_argument("--status", metavar="FILE", help="write call status as JSON to this file")
    calls.add_argument("--batch", metavar="FILE",
                       help='run multiple calls from a JSON array of {"function", "args"} (use - for stdin)')
    calls.add_argument("file", help="path relative to the submission folder")
    calls.add_argument("function", nargs="?", help="function name or Class.method")
    calls.add_argument("args", nargs=argparse.REMAINDER, metavar="arguments",
                       help="""JSON arguments (e.g. 2 '"text"' '[1, 2]')""")

    puts = actions.add_parser("put", help="copy a file into the student container")
    puts.add_argument("file")
    puts.add_argument("path", help="destination path relative to the submission folder")

    gets = actions.add_parser("get", help="copy a file from the student container")
    gets.add_argument("--max-size", type=size, default=${DEFAULT_MAX_FILE_BYTES}, metavar="BYTES",
                      help="max file size in bytes (default: %(default)s)")
    gets.add_argument("path", help="source path relative to the submission folder")
    gets.add_argument("file")

    argv = sys.argv[1:]
    command = []
    if argv[:1] == ["run"] and "--" in argv:
        split = argv.index("--")
        argv, command = argv[:split], argv[split + 1:]
    options = parser.parse_args(argv)
    if options.action == "run":
        if not command:
            runs.error("missing command after --")
        sys.exit(run(options, command))
    if options.action == "call":
        sys.exit(call(options, calls))
    {"put": put, "get": get}[options.action](options)


main()
`;
}
