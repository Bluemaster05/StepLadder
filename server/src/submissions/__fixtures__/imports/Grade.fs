open System.IO
open System.Text.Json
open StepLadder

let gets (path: string) (file: string) =
    try
        Submission.Get(path, file)
        true
    with :? IOException -> false

let crash = Submission.Call("solution.py", "crash")
let program = Submission.Run("python3 solution.py", input = "2 5\n")
let slow = Submission.Run("sleep 30", timeout = 0.5)
File.WriteAllText("words.txt", "put here\n")
Submission.Put("words.txt", "words.txt")
use server = Submission.Start("python3 server.py")
let checks =
    dict [
        "call", Submission.Call("solution.py", "power", 2, 5).Equals(32)
        "text", Submission.Call("solution.py", "greet", "Zoë \"Z\"\n").Equals("Hi, Zoë \"Z\"\n")
        "list", Submission.Call("solution.py", "evens", [ 1; 2; 3; 4 ]).Equals([ 2; 4 ])
        "thrown", Submission.Call("solution.py", "fail").Thrown = "ValueError"
        "failure", not (crash.Equals 32) && not (crash.Equals null) && List.contains crash.Status [ "signaled"; "loadError" ]
        "run", program.Stdout = "32\n" && program.ExitCode = System.Nullable 0
        "timeout", slow.TimedOut && not slow.ExitCode.HasValue && slow.Duration.Value < 5.0
        "put", Submission.Run("cat words.txt").Stdout = "put here\n"
        "uploaded", not (gets "solution.py" "copy.py")
        "get", gets "made.txt" "made.txt" && File.ReadAllText "made.txt" = "32\n"
        "server", server.ReadLine() = "listening" && server.ReadLine().StartsWith "still" && server.IsRunning
                  && server.Stop().Status = "stopped"
    ]
printfn "%s" (JsonSerializer.Serialize checks)
