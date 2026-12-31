"""Works with the student's code, which runs in a container of its own.

    from stepladder import submission

    passed = submission.call("solution.py", "power", 2, 5) == 32
    result = submission.run("python3 solution.py", input="2 5")
    server = submission.start("node server.js")

Compare what comes back here, in the grader. Never trust the student's code to say that it
passed, and never import or run its files in the grader.
"""
import json
import os
import queue
import subprocess
import tempfile
import threading

__all__ = ["Failed", "Result", "Running", "call", "call_many", "get", "put", "run", "start", "thrown"]


class Failed:
    """What call gives when the function returned nothing that can be compared. It equals no
    expected value.

    status   why: threw, timedOut, notFound, badArguments, compileError, loadError,
             unsupportedValue, exited, signaled, notStarted or lost
    error    the type of the error the student's code threw, such as "ValueError"
    message  more about it. The student's code can choose the words
    """

    def __init__(self, status, error=None, message=None):
        self.status = status
        self.error = error
        self.message = message

    def __eq__(self, other):
        return self is other

    __hash__ = object.__hash__

    def __bool__(self):
        # "if not call(...)" would count a crash as False
        raise TypeError("the call failed (%s). Compare results with ==, as in call(...) == False" % self)

    def __repr__(self):
        return "Failed(%s)" % ": ".join(filter(None, (self.status, self.error, self.message)))


class Result:
    """How a command ended.

    stdout, stderr   what it printed, up to the limit
    status           exited, signaled, timedOut, notStarted, lost, or stopped by the grader
    exit_code        None unless it exited by itself
    signal           such as "SIGSEGV", or None
    timed_out        whether it ran out of time
    duration         in seconds
    stdout_truncated, stderr_truncated   whether it printed more than the limit
    """

    def __init__(self, stdout, stderr, status):
        self.stdout = stdout
        self.stderr = stderr
        self.status = status.get("status", "lost")
        self.exit_code = status.get("exitCode")
        self.signal = status.get("signal")
        self.timed_out = self.status == "timedOut"
        self.duration = status.get("durationSeconds")
        self.stdout_truncated = bool(status.get("stdoutTruncated"))
        self.stderr_truncated = bool(status.get("stderrTruncated"))

    def __repr__(self):
        return "Result(status=%r, exit_code=%r, stdout=%r)" % (self.status, self.exit_code, self.stdout)


def _command(command, status, timeout, max_output, cwd, env):
    argv = ["submission", "run", "--status", status, "--timeout", "none" if timeout is None else repr(timeout)]
    if max_output is not None:
        argv += ["--max-output", str(max_output)]
    if cwd is not None:
        argv += ["--cwd", cwd]
    for name, value in (env or {}).items():
        argv += ["--env", "%s=%s" % (name, value)]
    return argv + ["--"] + (["sh", "-c", command] if isinstance(command, str) else list(command))


def _status_file():
    fd, path = tempfile.mkstemp(prefix="submission-")
    os.close(fd)
    return path


def _read_status(path):
    try:
        with open(path, encoding="utf-8") as source:
            status = json.load(source)
        os.remove(path)
    except (OSError, ValueError):
        # The command was stopped before it could write one
        return {"status": "lost"}
    return dict(status, status="stopped") if status["status"] == "running" else status


def run(command, input=None, timeout=10, max_output=None, cwd=None, env=None):
    """Run a command as the student, wait for it, and return its Result.

    command     text for the shell, or a list of a program and its arguments
    input       text or bytes for its standard input
    timeout     in seconds; None for no limit
    max_output  bytes kept of each of stdout and stderr (1 MB if not given)
    cwd         a folder, relative to the submission
    env         extra environment variables
    """
    status = _status_file()
    done = subprocess.run(
        _command(command, status, timeout, max_output, cwd, env),
        input=input.encode() if isinstance(input, str) else input or b"",
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return Result(
        done.stdout.decode("utf-8", "replace"), done.stderr.decode("utf-8", "replace"), _read_status(status)
    )


class Running:
    """A command started with start. Its output is read in the background, so it never waits
    for the grader."""

    def __init__(self, argv, status):
        self._status = status
        self._result = None
        self._process = subprocess.Popen(
            argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        self._lines = queue.Queue()
        self._ended = False
        self._output = {"stdout": [], "stderr": []}
        self._readers = [
            threading.Thread(target=self._read, args=(name,), daemon=True) for name in self._output
        ]
        for reader in self._readers:
            reader.start()

    def _read(self, name):
        for line in getattr(self._process, name):
            text = line.decode("utf-8", "replace")
            self._output[name].append(text)
            if name == "stdout":
                self._lines.put(text.rstrip("\r\n"))
        if name == "stdout":
            self._lines.put(None)

    def read_line(self, timeout=10):
        """The next line it printed, or None if none came in time or it ended."""
        if self._ended:
            return None
        try:
            line = self._lines.get(timeout=timeout)
        except queue.Empty:
            return None
        self._ended = line is None
        return line

    def __iter__(self):
        """The lines it prints, until it ends."""
        while not self._ended:
            line = self.read_line(timeout=None)
            if line is not None:
                yield line

    @property
    def running(self):
        return self._process.poll() is None

    def wait(self, timeout=None):
        """Wait until it ends. Returns its Result, or None if it is still running after timeout."""
        try:
            self._process.wait(timeout)
        except subprocess.TimeoutExpired:
            return None
        return self._finish()

    def stop(self):
        """Stop it, if it is still running, and return its Result."""
        self._process.kill()
        self._process.wait()
        return self._finish()

    def _finish(self):
        if self._result is None:
            for reader in self._readers:
                reader.join()
            self._result = Result(
                "".join(self._output["stdout"]), "".join(self._output["stderr"]), _read_status(self._status)
            )
        return self._result

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.stop()


def start(command, timeout=None, max_output=None, cwd=None, env=None):
    """Start a command as the student and return without waiting for it, as for a server. It runs
    until it ends or the grader stops it (or timeout, if given). See run for the rest."""
    status = _status_file()
    return Running(_command(command, status, timeout, max_output, cwd, env), status)


def call_many(file, calls, timeout=10, max_output=None):
    """Make many calls in one program, which is faster than one at a time. calls is a list such
    as [("power", [2, 5]), ("greet", ["you"])]. The time limit is for all of them, and a call
    that crashes or runs out of time fails the ones after it too. Returns a list of values."""
    calls = [{"function": name, "args": list(args)} for name, args in calls]
    argv = ["submission", "call", "--batch", "-", "--timeout", "none" if timeout is None else repr(timeout)]
    if max_output is not None:
        argv += ["--max-output", str(max_output)]
    done = subprocess.run(argv + [file], input=json.dumps(calls).encode(), stdout=subprocess.PIPE)
    if not done.stdout:
        # The command has said why, on stderr
        raise ValueError("submission call could not be used this way")
    return [
        result["value"] if result["status"] == "returned"
        else Failed(result["status"], result.get("error"), result.get("message"))
        for result in json.loads(done.stdout)
    ]


def call(file, function, *args, timeout=10, max_output=None):
    """Call a function in the student's code and return what it returned, or a Failed.

    Compare the result with ==. What the function prints goes to the grader's stderr."""
    return call_many(file, [(function, args)], timeout, max_output)[0]


def thrown(result):
    """The type of the error a call ended with, such as "ValueError", or None if the student's
    code didn't throw one."""
    return result.error if isinstance(result, Failed) and result.status == "threw" else None


def put(file, path):
    """Copy a file of the grader's to a path in the submission."""
    _copy("put", file, path)


def get(path, file, max_size=None):
    """Copy a file the student's code made to the grader. Raises OSError if there is none, it
    is larger than max_size bytes (10 MB if not given) or it was uploaded by the student."""
    _copy("get", *([] if max_size is None else ["--max-size", str(max_size)]), path, file)


def _copy(*argv):
    done = subprocess.run(["submission", *argv], stdin=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if done.returncode != 0:
        raise OSError(done.stderr.decode("utf-8", "replace").strip())
