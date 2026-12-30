// Calls static methods in a student's assembly. Run in the student's container by
// `submission call`, with the assembly and the student's file name as its arguments and the
// calls, as JSON, on its input.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Numerics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

static class StepladderCaller
{
    const int MaxDepth = 50;
    static Stream results;

    class Unsupported(string message) : Exception(message);

    static void Json(StringBuilder text, object value, int depth)
    {
        if (depth > MaxDepth) throw new Unsupported($"a value nested more than {MaxDepth} deep");
        switch (value)
        {
            case null:
                text.Append("null");
                break;
            case bool flag:
                text.Append(flag ? "true" : "false");
                break;
            case string or char:
                text.Append(JsonSerializer.Serialize(value.ToString()));
                break;
            case float or double:
                if (!double.IsFinite(Convert.ToDouble(value)))
                    throw new Unsupported($"{value}, which JSON has no number for");
                text.Append(((IFormattable)value).ToString("R", CultureInfo.InvariantCulture));
                break;
            case sbyte or byte or short or ushort or int or uint or long or ulong or decimal or BigInteger:
                text.Append(((IFormattable)value).ToString(null, CultureInfo.InvariantCulture));
                break;
            case IDictionary map:
                text.Append('{');
                foreach (DictionaryEntry entry in map)
                {
                    if (entry.Key is not string key)
                        throw new Unsupported("a dictionary whose keys aren't all text");
                    if (text[^1] != '{') text.Append(',');
                    text.Append(JsonSerializer.Serialize(key)).Append(':');
                    Json(text, entry.Value, depth + 1);
                }
                text.Append('}');
                break;
            case ITuple tuple:
                Items(text, Enumerable.Range(0, tuple.Length).Select(i => tuple[i]), depth);
                break;
            // Lists, arrays and what a method with yield return gives back. A set has no order
            case IEnumerable items when !value.GetType().GetInterfaces().Any(type =>
                type.IsGenericType && type.GetGenericTypeDefinition() == typeof(ISet<>)):
                Items(text, items.Cast<object>(), depth);
                break;
            default:
                throw new Unsupported($"a value of type {value.GetType().Name}");
        }
    }

    static void Items(StringBuilder text, IEnumerable<object> items, int depth)
    {
        text.Append('[');
        var first = true;
        foreach (var item in items)
        {
            if (!first) text.Append(',');
            first = false;
            Json(text, item, depth + 1);
        }
        text.Append(']');
    }

    static void Report(string status, string error, string message, string value = null)
    {
        var text = new StringBuilder($"{{\"status\":\"{status}\"");
        if (error != null) text.Append(",\"error\":").Append(JsonSerializer.Serialize(error));
        if (message != null)
        {
            var cut = message.Length > 2000 ? message[..2000] : message;
            text.Append(",\"message\":").Append(JsonSerializer.Serialize(cut));
        }
        if (value != null) text.Append(",\"value\":").Append(value);
        results.Write(Encoding.UTF8.GetBytes(text.Append("}\n").ToString()));
        results.Flush();
    }

    static void Failed(string status, Exception err)
    {
        var message = "";
        try { message = err.Message; } catch { }
        Report(status, err.GetType().Name, message);
    }

    /// <summary>How far a parameter type is from the argument, to pick between overloads.</summary>
    static int Distance(JsonElement value, Type type)
    {
        if (value.ValueKind != JsonValueKind.Number) return type == typeof(object) ? 9 : 0;
        type = Nullable.GetUnderlyingType(type) ?? type;
        var whole = !value.GetRawText().AsSpan().ContainsAny(".eE");
        if (type == (whole ? typeof(int) : typeof(double))) return 0;
        if (type == typeof(long) || type == typeof(BigInteger)) return 1;
        if (type == typeof(double)) return 3;
        return type == typeof(object) ? 9 : 4;
    }

    static object Natural(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Null => null,
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.String => value.GetString(),
        JsonValueKind.Number => value.TryGetInt32(out var small) ? small
            : value.TryGetInt64(out var large) ? large : value.GetDouble(),
        JsonValueKind.Array => value.EnumerateArray().Select(Natural).ToList(),
        _ => value.EnumerateObject().ToDictionary(item => item.Name, item => Natural(item.Value)),
    };

    static object Argument(JsonElement value, Type type)
    {
        if (type == typeof(object)) return Natural(value);
        if (type == typeof(BigInteger)) return BigInteger.Parse(value.GetRawText(), CultureInfo.InvariantCulture);
        if (value.ValueKind == JsonValueKind.Null && type.IsValueType && Nullable.GetUnderlyingType(type) == null)
            throw new JsonException();
        try
        {
            return value.Deserialize(type);
        }
        catch (Exception)
        {
            var what = value.ValueKind == JsonValueKind.Number ? value.GetRawText() : value.ValueKind.ToString().ToLowerInvariant();
            throw new JsonException($"{what} can't be passed as {type.Name}");
        }
    }

    static void Call(Assembly assembly, string main, string name, JsonElement args)
    {
        const BindingFlags Statics =
            BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.DeclaredOnly;
        var dot = name.LastIndexOf('.');
        var owner = dot < 0 ? main : name[..dot];
        var type = assembly.GetTypes().FirstOrDefault(option =>
            option.FullName.Replace('+', '.') == owner) ?? assembly.GetTypes().FirstOrDefault(option => option.Name == owner);
        var options = type?.GetMethods(Statics).Where(method => method.Name == name[(dot + 1)..]).ToList() ?? [];
        if (!options.Any(method => method.IsStatic))
        {
            Report("notFound", null, options.Count > 0 ? $"{name} isn't static" : $"there is no static method called {name}");
            return;
        }
        MethodInfo best = null;
        object[] bestArgs = null;
        var bestDistance = int.MaxValue;
        string problem = null;
        foreach (var option in options.Where(method => method.IsStatic && !method.ContainsGenericParameters))
        {
            var parameters = option.GetParameters();
            var given = args.EnumerateArray().ToList();
            if (given.Count > parameters.Length || parameters.Skip(given.Count).Any(rest => !rest.HasDefaultValue))
            {
                problem ??= $"{name} takes {parameters.Length} arguments, not {given.Count}";
                continue;
            }
            try
            {
                var converted = parameters.Select((parameter, i) =>
                    i < given.Count ? Argument(given[i], parameter.ParameterType) : parameter.DefaultValue).ToArray();
                var distance = given.Select((value, i) => Distance(value, parameters[i].ParameterType)).Sum();
                if (distance < bestDistance) (best, bestArgs, bestDistance) = (option, converted, distance);
            }
            catch (Exception err) when (err is JsonException or FormatException)
            {
                problem = err.Message;
            }
        }
        if (best == null)
        {
            Report("badArguments", null, problem ?? $"{name} is generic");
            return;
        }
        var text = new StringBuilder();
        try
        {
            var value = best.Invoke(null, bestArgs);
            if (value is Task task)
            {
                task.GetAwaiter().GetResult();
                value = best.ReturnType.IsGenericType ? task.GetType().GetProperty("Result").GetValue(task) : null;
            }
            Json(text, value, 0);
        }
        catch (Unsupported err)
        {
            Report("unsupportedValue", null, $"{name} returned {err.Message}");
            return;
        }
        catch (TargetInvocationException err) when (err.InnerException is TypeInitializationException { InnerException: not null } start)
        {
            Failed("loadError", start.InnerException);
            return;
        }
        catch (Exception err)
        {
            // Unwrapped, unless it came from a list made while it was read
            Failed("threw", err is TargetInvocationException { InnerException: not null } ? err.InnerException : err);
            return;
        }
        Report("returned", null, null, text.ToString());
    }

    static int Main(string[] argv)
    {
        results = new FileStream("/dev/fd/" + Environment.GetEnvironmentVariable("STEPLADDER_RESULTS"), FileMode.Open, FileAccess.Write);
        CultureInfo.DefaultThreadCurrentCulture = CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        using var calls = JsonDocument.Parse(Console.OpenStandardInput());
        // Where the student's own assemblies would be, if they built any
        AssemblyLoadContext.Default.Resolving += (context, wanted) =>
        {
            var path = Path.Combine(Path.GetDirectoryName(argv[2]), wanted.Name + ".dll");
            return File.Exists(path) ? context.LoadFromAssemblyPath(path) : null;
        };
        var assembly = AssemblyLoadContext.Default.LoadFromAssemblyPath(argv[0]);
        foreach (var call in calls.RootElement.EnumerateArray())
            Call(assembly, argv[1], call.GetProperty("function").GetString(), call.GetProperty("args"));
        Console.Out.Flush();
        // Without waiting for threads the student's code left running
        Environment.Exit(0);
        return 0;
    }
}
