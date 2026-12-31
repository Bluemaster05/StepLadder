using System.Collections;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Numerics;
using System.Text;
using System.Text.Json;

namespace StepLadder;

/// <summary>
/// Works with the student's code, which runs in a container of its own.
/// <code>
/// var passed = Submission.Call("Solution.cs", "Power", 2, 5) == 32;
/// var result = Submission.Run("dotnet run", input: "2 5");
/// using var server = Submission.Start("node server.js");
/// </code>
/// Compare what comes back here, in the grader. Never trust the student's code to say that it
/// passed, and never load or run its files in the grader.
/// </summary>
public static class Submission
{
    /// <summary>Run a shell command as the student, and wait for it.</summary>
    /// <param name="command">Text for the shell.</param>
    /// <param name="input">Text for its standard input.</param>
    /// <param name="timeout">In seconds; infinity for no limit.</param>
    /// <param name="maxOutput">Bytes kept of each of stdout and stderr (1 MB if not given).</param>
    /// <param name="folder">Where to run it, relative to the submission.</param>
    /// <param name="env">Extra environment variables.</param>
    public static Result Run(string command, string? input = null, double timeout = 10, long? maxOutput = null,
        string? folder = null, IEnumerable<KeyValuePair<string, string>>? env = null)
    {
        var running = new Running(["sh", "-c", command], timeout, maxOutput, folder, env, input ?? "");
        return running.Wait();
    }

    /// <summary>Start a shell command, such as a server, without waiting for it. See Run.</summary>
    public static Running Start(string command, double timeout = double.PositiveInfinity, long? maxOutput = null,
        string? folder = null, IEnumerable<KeyValuePair<string, string>>? env = null) =>
        new(["sh", "-c", command], timeout, maxOutput, folder, env, null);

    /// <summary>
    /// Call a static method in the student's code, or a function in any other language:
    /// Submission.Call("Solution.cs", "Power", 2, 5) == 32.
    /// </summary>
    public static Value Call(string file, string function, params object?[]? arguments) =>
        CallMany(file, [(function, arguments ?? [null])])[0];

    /// <summary>
    /// Make many calls in one program, which is faster than one at a time. The time limit is for
    /// all of them, and a call that crashes or runs out of time fails the ones after it too.
    /// </summary>
    public static IReadOnlyList<Value> CallMany(string file, IEnumerable<(string Function, object?[] Arguments)> calls,
        double timeout = 10)
    {
        var input = JsonSerializer.SerializeToUtf8Bytes(
            calls.Select(call => new Dictionary<string, object?> { ["function"] = call.Function, ["args"] = call.Arguments }));
        using var process = Launch(["call", "--batch", "-", "--timeout", Seconds(timeout), file], stderr: false);
        try
        {
            process.StandardInput.BaseStream.Write(input);
            process.StandardInput.Close();
        }
        catch (IOException)
        {
            // It has said why on stderr
        }
        using var said = new MemoryStream();
        process.StandardOutput.BaseStream.CopyTo(said);
        process.WaitForExit();
        if (said.Length == 0) throw new ArgumentException("submission call could not be used this way");
        using var results = JsonDocument.Parse(said.ToArray());
        return results.RootElement.EnumerateArray().Select(result => new Value(result.Clone())).ToList();
    }

    /// <summary>Copy a file of the grader's to a path in the submission.</summary>
    public static void Put(string file, string path) => Copy("put", file, path);

    /// <summary>
    /// Copy a file the student's code made to the grader. Throws if there is none, it is larger
    /// than 10 MB or it was uploaded by the student.
    /// </summary>
    public static void Get(string path, string file) => Copy("get", path, file);

    static void Copy(params string[] arguments)
    {
        using var process = Launch(arguments, stderr: true);
        process.StandardInput.Close();
        var problem = process.StandardError.ReadToEnd();
        process.WaitForExit();
        if (process.ExitCode != 0) throw new IOException(problem.Trim());
    }

    internal static string Seconds(double seconds) =>
        double.IsPositiveInfinity(seconds) ? "none" : seconds.ToString(CultureInfo.InvariantCulture);

    internal static Process Launch(IEnumerable<string> arguments, bool stderr)
    {
        var start = new ProcessStartInfo("submission")
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = stderr,
            StandardOutputEncoding = Encoding.UTF8,
        };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        return Process.Start(start)!;
    }
}

/// <summary>How a command ended.</summary>
/// <param name="Stdout">What it printed, up to the limit.</param>
/// <param name="Stderr">What it printed to stderr, up to the limit.</param>
/// <param name="Status">exited, signaled, timedOut, notStarted, lost, or stopped by the grader.</param>
/// <param name="ExitCode">Null unless it exited by itself.</param>
/// <param name="Signal">Such as SIGSEGV.</param>
/// <param name="Duration">In seconds.</param>
/// <param name="StdoutTruncated">Whether it printed more than the limit.</param>
/// <param name="StderrTruncated">Whether it printed more than the limit to stderr.</param>
public sealed record Result(string Stdout, string Stderr, string Status, int? ExitCode, string? Signal,
    double? Duration, bool StdoutTruncated, bool StderrTruncated)
{
    public bool TimedOut => Status == "timedOut";
}

/// <summary>A command that may still be running. Its output is read in the background.</summary>
public sealed class Running : IDisposable
{
    readonly Process process;
    readonly string status = Path.GetTempFileName();
    readonly MemoryStream stdout = new();
    readonly MemoryStream stderr = new();
    readonly BlockingCollection<string> lines = [];
    readonly Task[] readers;
    Result? result;

    internal Running(string[] command, double timeout, long? maxOutput, string? folder,
        IEnumerable<KeyValuePair<string, string>>? env, string? input)
    {
        List<string> arguments = ["run", "--status", status, "--timeout", Submission.Seconds(timeout)];
        if (maxOutput != null) arguments.AddRange(["--max-output", $"{maxOutput}"]);
        if (folder != null) arguments.AddRange(["--cwd", folder]);
        foreach (var (name, value) in env ?? []) arguments.AddRange(["--env", $"{name}={value}"]);
        process = Submission.Launch([.. arguments, "--", .. command], stderr: true);
        readers =
        [
            Task.Factory.StartNew(() => Read(process.StandardOutput.BaseStream, stdout, true), TaskCreationOptions.LongRunning),
            Task.Factory.StartNew(() => Read(process.StandardError.BaseStream, stderr, false), TaskCreationOptions.LongRunning),
        ];
        try
        {
            if (input != null) process.StandardInput.BaseStream.Write(Encoding.UTF8.GetBytes(input));
            process.StandardInput.Close();
        }
        catch (IOException)
        {
            // The program ended without reading it all
        }
    }

    void Read(Stream from, MemoryStream to, bool split)
    {
        var chunk = new byte[8192];
        using var line = new MemoryStream();
        void AddLine()
        {
            lines.Add(Encoding.UTF8.GetString(line.ToArray()).TrimEnd('\r'));
            line.SetLength(0);
        }
        for (var size = from.Read(chunk); size > 0; size = from.Read(chunk))
        {
            to.Write(chunk, 0, size);
            foreach (var one in split ? chunk.AsSpan(0, size) : [])
            {
                if (one == '\n') AddLine();
                else line.WriteByte(one);
            }
        }
        if (line.Length > 0) AddLine();
        if (split) lines.CompleteAdding();
    }

    /// <summary>The next line it printed, or null if none came in time or it ended.</summary>
    public string? ReadLine(double seconds = 10) =>
        lines.TryTake(out var line, TimeSpan.FromSeconds(seconds)) ? line : null;

    /// <summary>The lines it prints, until it ends.</summary>
    public IEnumerable<string> Lines => lines.GetConsumingEnumerable();

    public bool IsRunning => result == null && !process.HasExited;

    /// <summary>Wait until it ends.</summary>
    public Result Wait()
    {
        if (result != null) return result;
        process.WaitForExit();
        Task.WaitAll(readers);
        JsonElement saved;
        try
        {
            saved = JsonSerializer.Deserialize<JsonElement>(File.ReadAllBytes(status));
            File.Delete(status);
        }
        catch (Exception err) when (err is IOException or JsonException)
        {
            // The command was stopped before it could write one
            saved = JsonSerializer.Deserialize<JsonElement>("""{"status":"lost"}""");
        }
        JsonElement? Saved(string name) =>
            saved.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null ? value : null;
        var ended = saved.GetProperty("status").GetString()!;
        result = new Result(Encoding.UTF8.GetString(stdout.ToArray()), Encoding.UTF8.GetString(stderr.ToArray()),
            ended == "running" ? "stopped" : ended, Saved("exitCode")?.GetInt32(), Saved("signal")?.ToString(),
            Saved("durationSeconds")?.GetDouble(), Saved("stdoutTruncated")?.GetBoolean() ?? false,
            Saved("stderrTruncated")?.GetBoolean() ?? false);
        process.Dispose();
        return result;
    }

    /// <summary>Stop it, if it is still running.</summary>
    public Result Stop()
    {
        if (IsRunning) process.Kill();
        return Wait();
    }

    public void Dispose() => Stop();
}

/// <summary>What a call returned. If it failed, the value equals nothing, not even null.</summary>
public sealed class Value
{
    readonly JsonElement value;
    readonly string? error;

    internal Value(JsonElement result)
    {
        Status = result.GetProperty("status").GetString()!;
        error = result.TryGetProperty("error", out var type) ? type.GetString() : null;
        Message = result.TryGetProperty("message", out var message) ? message.GetString() : null;
        if (Returned) value = result.GetProperty("value");
    }

    /// <summary>
    /// returned, or why there is nothing to compare: threw, timedOut, notFound, badArguments,
    /// compileError, loadError, unsupportedValue, exited, signaled, notStarted or lost.
    /// </summary>
    public string Status { get; }

    /// <summary>More about a failure. The student's code can choose the words.</summary>
    public string? Message { get; }

    public bool Returned => Status == "returned";

    /// <summary>The type of the error the student's code threw, or null if it threw none.</summary>
    public string? Thrown => Status == "threw" ? error : null;

    /// <summary>What it returned, as a type of your own. Throws if the call failed.</summary>
    public T? Get<T>() => Returned ? value.Deserialize<T>() : throw new InvalidOperationException($"The call failed: {this}");

    public static bool operator ==(Value? actual, object? expected) =>
        actual is null ? expected is null : actual.Equals(expected);
    public static bool operator !=(Value? actual, object? expected) => !(actual == expected);

    /// <summary>Whether it returned this. Numbers compare by value, whatever their types.</summary>
    public override bool Equals(object? expected) =>
        ReferenceEquals(this, expected) || (Returned && expected is not Value && Same(value, expected));

    public override int GetHashCode() => Status.GetHashCode();

    public override string ToString() => Returned ? value.GetRawText()
        : $"Failed({string.Join(": ", new[] { Status, error, Message }.Where(part => !string.IsNullOrEmpty(part)))})";

    static bool Same(JsonElement actual, object? expected)
    {
        switch (expected)
        {
            case null:
                return actual.ValueKind == JsonValueKind.Null;
            case bool flag:
                return actual.ValueKind == (flag ? JsonValueKind.True : JsonValueKind.False);
            case string or char:
                return actual.ValueKind == JsonValueKind.String && actual.GetString() == expected.ToString();
            case float or double:
                return actual.ValueKind == JsonValueKind.Number && actual.GetDouble() == Convert.ToDouble(expected);
            case decimal money:
                return actual.ValueKind == JsonValueKind.Number && actual.TryGetDecimal(out var number) && number == money;
            case sbyte or byte or short or ushort or int or uint or long or ulong or BigInteger:
                return actual.ValueKind == JsonValueKind.Number
                    && BigInteger.TryParse(actual.GetRawText(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var whole)
                    && whole == BigInteger.Parse(expected.ToString()!, CultureInfo.InvariantCulture);
            case IDictionary map:
                return actual.ValueKind == JsonValueKind.Object && actual.EnumerateObject().Count() == map.Count
                    && map.Keys.Cast<object>().All(key => actual.TryGetProperty(key.ToString()!, out var item) && Same(item, map[key]));
            case IEnumerable list:
                var items = list.Cast<object?>().ToList();
                return actual.ValueKind == JsonValueKind.Array && actual.GetArrayLength() == items.Count
                    && items.Zip(actual.EnumerateArray()).All(pair => Same(pair.Second, pair.First));
            default:
                return false;
        }
    }
}
