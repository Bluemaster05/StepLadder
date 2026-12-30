import json
from stepladder import submission


def fails(action):
    try:
        action()
    except OSError:
        return True


crash = submission.call("solution.py", "crash")
program = submission.run("python3 solution.py", input="2 5\n")
slow = submission.run(["sleep", "30"], timeout=0.5)
open("words.txt", "w").write("put here\n")
submission.put("words.txt", "words.txt")
checks = {
    "call": submission.call("solution.py", "power", 2, 5) == 32,
    "text": submission.call("solution.py", "greet", "Zoë \"Z\"\n") == "Hi, Zoë \"Z\"\n",
    "list": submission.call("solution.py", "evens", [1, 2, 3, 4]) == [2, 4],
    "thrown": submission.thrown(submission.call("solution.py", "fail")) == "ValueError",
    "failure": not (crash == 32 or crash == None) and crash.status in ("signaled", "loadError"),
    "run": program.stdout == "32\n" and program.exit_code == 0 and program.status == "exited",
    "timeout": slow.timed_out and slow.exit_code is None and 0.4 < slow.duration < 5,
    "put": submission.run("cat words.txt").stdout == "put here\n",
    "uploaded": fails(lambda: submission.get("solution.py", "copy.py")),
}
with submission.start("python3 server.py") as server:
    checks["server"] = server.read_line() == "listening" and server.read_line().startswith("still") and server.running
    checks["server"] &= server.stop().status == "stopped"
checks["get"] = not fails(lambda: submission.get("made.txt", "made.txt")) and open("made.txt").read() == "32\n"
print(json.dumps(checks))
