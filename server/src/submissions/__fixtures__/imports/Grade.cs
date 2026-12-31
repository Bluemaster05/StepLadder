using System.Text.Json;
using StepLadder;

static bool Gets(string path, string file)
{
    try { Submission.Get(path, file); return true; }
    catch (IOException) { return false; }
}

var crash = Submission.Call("solution.py", "crash");
var program = Submission.Run("python3 solution.py", input: "2 5\n");
var slow = Submission.Run("sleep 30", timeout: 0.5);
File.WriteAllText("words.txt", "put here\n");
Submission.Put("words.txt", "words.txt");
var checks = new Dictionary<string, bool>
{
    ["call"] = Submission.Call("solution.py", "power", 2, 5) == 32,
    ["text"] = Submission.Call("solution.py", "greet", "Zoë \"Z\"\n") == "Hi, Zoë \"Z\"\n",
    ["list"] = Submission.Call("solution.py", "evens", new[] { 1, 2, 3, 4 }) == new[] { 2, 4 },
    ["thrown"] = Submission.Call("solution.py", "fail").Thrown == "ValueError",
    ["failure"] = crash != 32 && crash != null && crash.Status is "signaled" or "loadError",
    ["run"] = program is { Stdout: "32\n", ExitCode: 0, Status: "exited" },
    ["timeout"] = slow is { TimedOut: true, ExitCode: null, Duration: > 0.4 and < 5 },
    ["put"] = Submission.Run("cat words.txt").Stdout == "put here\n",
    ["uploaded"] = !Gets("solution.py", "copy.py"),
    ["get"] = Gets("made.txt", "made.txt") && File.ReadAllText("made.txt") == "32\n",
};
using var server = Submission.Start("python3 server.py");
checks["server"] = server.ReadLine() == "listening" && server.Lines.First().StartsWith("still")
    && server.IsRunning && server.Stop().Status == "stopped";
Console.WriteLine(JsonSerializer.Serialize(checks));
