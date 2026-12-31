package stepladder;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.lang.reflect.Array;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Works with the student's code, which runs in a container of its own.
 *
 * <pre>
 * boolean passed = Submission.call("Solution.java", "power", 2, 5).equals(32);
 * Submission.Result result = Submission.command("java Solution").input("2 5").run();
 * Submission.Running server = Submission.start("node server.js");
 * </pre>
 *
 * Compare what comes back here, in the grader. Never trust the student's code to say that it
 * passed, and never load or run its files in the grader.
 */
public final class Submission {
    private Submission() {}

    /** Run a shell command as the student and wait for it, for at most 10 seconds. */
    public static Result run(String command) {
        return command(command).run();
    }

    /** Start a shell command, such as a server, without waiting for it. */
    public static Running start(String command) {
        return command(command).start();
    }

    /** A shell command to run or start with other settings. */
    public static Command command(String command) {
        return new Command(List.of("sh", "-c", command));
    }

    /** A program and its arguments, to run or start without a shell. */
    public static Command command(List<String> command) {
        return new Command(List.copyOf(command));
    }

    /**
     * Call a static method in the student's code, or a function in any other language. Compare
     * the value with equals: call("Solution.java", "power", 2, 5).equals(32).
     *
     * @param arguments text, numbers, booleans, null, and lists, arrays and maps of them
     */
    public static Value call(String file, String function, Object... arguments) {
        // null alone arrives as no array at all
        return new Batch(file).add(function, arguments == null ? new Object[] {null} : arguments).run().get(0);
    }

    /** Many calls to make in one program, which is faster than one at a time. */
    public static Batch batch(String file) {
        return new Batch(file);
    }

    /** Copy a file of the grader's to a path in the submission. */
    public static void put(String file, String path) throws IOException {
        copy("put", file, path);
    }

    /**
     * Copy a file the student's code made to the grader. Throws if there is none, it is larger
     * than 10 MB or it was uploaded by the student.
     */
    public static void get(String path, String file) throws IOException {
        copy("get", path, file);
    }

    private static void copy(String... arguments) throws IOException {
        List<String> argv = new ArrayList<>(List.of("submission"));
        argv.addAll(Arrays.asList(arguments));
        Process process = new ProcessBuilder(argv).start();
        process.getOutputStream().close();
        String problem = new String(process.getErrorStream().readAllBytes(), StandardCharsets.UTF_8);
        if (exitCode(process) != 0) throw new IOException(problem.strip());
    }

    private static int exitCode(Process process) {
        try {
            return process.waitFor();
        } catch (InterruptedException err) {
            process.destroyForcibly();
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while the submission ran", err);
        }
    }

    /** A command and its settings. */
    public static final class Command {
        private final List<String> command;
        private byte[] input = {};
        private String timeout;
        private final List<String> options = new ArrayList<>();

        private Command(List<String> command) {
            this.command = command;
        }

        /** Text for its standard input. Only for run. */
        public Command input(String text) {
            input = text.getBytes(StandardCharsets.UTF_8);
            return this;
        }

        /** The time limit. Without this it is 10 seconds for run, and none for start. */
        public Command timeout(double seconds) {
            timeout = String.valueOf(seconds);
            return this;
        }

        public Command noTimeout() {
            timeout = "none";
            return this;
        }

        /** Bytes kept of each of stdout and stderr, instead of 1 MB. */
        public Command maxOutput(long bytes) {
            return option("--max-output", String.valueOf(bytes));
        }

        /** The folder to run in, relative to the submission. */
        public Command folder(String path) {
            return option("--cwd", path);
        }

        public Command env(String name, String value) {
            return option("--env", name + "=" + value);
        }

        private Command option(String name, String value) {
            options.add(name);
            options.add(value);
            return this;
        }

        private Process launch(Path status, String defaultTimeout) throws IOException {
            List<String> argv = new ArrayList<>(List.of("submission", "run", "--status", status.toString(),
                "--timeout", timeout == null ? defaultTimeout : timeout));
            argv.addAll(options);
            argv.add("--");
            argv.addAll(command);
            return new ProcessBuilder(argv).start();
        }

        /** Run it, and wait until it ends. */
        public Result run() {
            try {
                Path status = Files.createTempFile("submission-", ".json");
                Running running = new Running(launch(status, "10"), status);
                try (OutputStream to = running.process.getOutputStream()) {
                    to.write(input);
                } catch (IOException err) {
                    // The program ended without reading it all
                }
                return running.await();
            } catch (IOException err) {
                throw new UncheckedIOException(err);
            }
        }

        /** Start it, and return without waiting for it. */
        public Running start() {
            try {
                Path status = Files.createTempFile("submission-", ".json");
                Running running = new Running(launch(status, "none"), status);
                running.process.getOutputStream().close();
                return running;
            } catch (IOException err) {
                throw new UncheckedIOException(err);
            }
        }
    }

    /** A command that may still be running. Its output is read in the background. */
    public static final class Running implements AutoCloseable {
        private static final String END = new String("end");

        private final Process process;
        private final Path status;
        private final ByteArrayOutputStream stdout = new ByteArrayOutputStream();
        private final ByteArrayOutputStream stderr = new ByteArrayOutputStream();
        private final LinkedBlockingQueue<String> lines = new LinkedBlockingQueue<>();
        private final List<Thread> readers;
        private boolean ended;
        private Result result;

        private Running(Process process, Path status) {
            this.process = process;
            this.status = status;
            readers = List.of(
                new Thread(() -> read(process.getInputStream(), stdout, true)),
                new Thread(() -> read(process.getErrorStream(), stderr, false)));
            for (Thread reader : readers) {
                reader.setDaemon(true);
                reader.start();
            }
        }

        private void read(InputStream from, ByteArrayOutputStream to, boolean split) {
            ByteArrayOutputStream line = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            try {
                for (int size = from.read(chunk); size >= 0; size = from.read(chunk)) {
                    to.write(chunk, 0, size);
                    for (int i = 0; split && i < size; i++) {
                        if (chunk[i] == '\n') {
                            addLine(line);
                        } else {
                            line.write(chunk[i]);
                        }
                    }
                }
            } catch (IOException err) {
                // Stopped
            }
            if (line.size() > 0) addLine(line);
            if (split) lines.add(END);
        }

        private void addLine(ByteArrayOutputStream line) {
            String text = line.toString(StandardCharsets.UTF_8);
            lines.add(text.endsWith("\r") ? text.substring(0, text.length() - 1) : text);
            line.reset();
        }

        /** The next line it printed, or null if none came in time or it ended. */
        public String readLine(double seconds) {
            if (ended) return null;
            try {
                String line = lines.poll((long) (seconds * 1000), TimeUnit.MILLISECONDS);
                ended = line == END;
                return ended ? null : line;
            } catch (InterruptedException err) {
                Thread.currentThread().interrupt();
                return null;
            }
        }

        public boolean isRunning() {
            return process.isAlive();
        }

        /** Wait until it ends. */
        public Result await() {
            exitCode(process);
            return finish();
        }

        /** Stop it, if it is still running. */
        public Result stop() {
            process.destroyForcibly();
            return await();
        }

        @Override
        public void close() {
            stop();
        }

        private synchronized Result finish() {
            if (result != null) return result;
            Map<?, ?> saved = Map.of("status", "lost");
            try {
                for (Thread reader : readers) reader.join();
                saved = (Map<?, ?>) new Json(Files.readString(status)).read();
                Files.delete(status);
            } catch (InterruptedException err) {
                Thread.currentThread().interrupt();
            } catch (IOException | IllegalArgumentException err) {
                // The command was stopped before it could write one
            }
            result = new Result(stdout.toString(StandardCharsets.UTF_8), stderr.toString(StandardCharsets.UTF_8), saved);
            return result;
        }
    }

    /** How a command ended. */
    public static final class Result {
        /** What it printed, up to the limit. */
        public final String stdout;
        public final String stderr;
        /** exited, signaled, timedOut, notStarted, lost, or stopped by the grader. */
        public final String status;
        /** Null unless it exited by itself. */
        public final Integer exitCode;
        /** Such as SIGSEGV, or null. */
        public final String signal;
        public final boolean timedOut;
        /** In seconds, or null if it isn't known. */
        public final Double duration;
        public final boolean stdoutTruncated;
        public final boolean stderrTruncated;

        private Result(String stdout, String stderr, Map<?, ?> saved) {
            this.stdout = stdout;
            this.stderr = stderr;
            status = saved.get("status").equals("running") ? "stopped" : (String) saved.get("status");
            exitCode = saved.get("exitCode") instanceof Number code ? code.intValue() : null;
            signal = saved.get("signal") == null ? null : saved.get("signal").toString();
            timedOut = status.equals("timedOut");
            duration = saved.get("durationSeconds") instanceof Number time ? time.doubleValue() : null;
            stdoutTruncated = Boolean.TRUE.equals(saved.get("stdoutTruncated"));
            stderrTruncated = Boolean.TRUE.equals(saved.get("stderrTruncated"));
        }
    }

    /** Calls to make in one program. */
    public static final class Batch {
        private final String file;
        private final StringBuilder calls = new StringBuilder("[");
        private String timeout = "10";

        private Batch(String file) {
            this.file = file;
        }

        public Batch add(String function, Object... arguments) {
            if (calls.length() > 1) calls.append(',');
            calls.append("{\"function\":");
            Json.write(calls, function);
            calls.append(",\"args\":");
            Json.write(calls, arguments);
            calls.append('}');
            return this;
        }

        /** The time limit for all the calls together, instead of 10 seconds. */
        public Batch timeout(double seconds) {
            timeout = String.valueOf(seconds);
            return this;
        }

        /**
         * Make the calls. A call that crashes or runs out of time fails the ones after it too.
         */
        public List<Value> run() {
            try {
                Process process = new ProcessBuilder("submission", "call", "--batch", "-", "--timeout", timeout, file)
                    .redirectError(ProcessBuilder.Redirect.INHERIT).start();
                try (OutputStream to = process.getOutputStream()) {
                    to.write((calls + "]").getBytes(StandardCharsets.UTF_8));
                } catch (IOException err) {
                    // It has said why on stderr
                }
                String said = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                exitCode(process);
                if (said.isEmpty()) throw new IllegalArgumentException("submission call could not be used this way");
                List<Value> values = new ArrayList<>();
                for (Object result : (List<?>) new Json(said).read()) values.add(new Value((Map<?, ?>) result));
                return values;
            } catch (IOException err) {
                throw new UncheckedIOException(err);
            }
        }
    }

    /**
     * What a call returned. If it failed, the value equals nothing, not even null.
     */
    public static final class Value {
        /**
         * returned, or why there is nothing to compare: threw, timedOut, notFound, badArguments,
         * compileError, loadError, unsupportedValue, exited, signaled, notStarted or lost.
         */
        public final String status;
        /** More about a failure, or null. The student's code can choose the words. */
        public final String message;
        private final String error;
        private final Object value;

        private Value(Map<?, ?> result) {
            status = (String) result.get("status");
            message = (String) result.get("message");
            error = (String) result.get("error");
            value = result.get("value");
        }

        /** Whether it returned this. Numbers compare by value, whatever their types. */
        @Override
        public boolean equals(Object expected) {
            if (this == expected) return true;
            return returned() && !(expected instanceof Value) && same(value, expected);
        }

        @Override
        public int hashCode() {
            return status.hashCode();
        }

        public boolean returned() {
            return status.equals("returned");
        }

        /** The type of the error the student's code threw, or null if it threw none. */
        public String thrown() {
            return status.equals("threw") ? error : null;
        }

        /**
         * What it returned: null, a String, Boolean, Long, Double, BigDecimal (for whole numbers
         * too large for a Long), List or Map. Throws if the call failed.
         */
        public Object get() {
            if (!returned()) throw new IllegalStateException("The call failed: " + this);
            return value;
        }

        @Override
        public String toString() {
            if (!returned()) return "Failed(" + status + ": " + (error == null ? "" : error + ": ") + message + ")";
            StringBuilder text = new StringBuilder();
            Json.write(text, value);
            return text.toString();
        }

        private static boolean same(Object actual, Object expected) {
            if (actual == null || expected == null) return actual == expected;
            if (expected instanceof Character) expected = expected.toString();
            if (actual instanceof Number && expected instanceof Number) {
                return Json.exact(actual).compareTo(Json.exact(expected)) == 0;
            }
            if (actual instanceof List<?> list) {
                List<?> other = Json.list(expected);
                if (other == null || other.size() != list.size()) return false;
                for (int i = 0; i < list.size(); i++) {
                    if (!same(list.get(i), other.get(i))) return false;
                }
                return true;
            }
            if (actual instanceof Map<?, ?> map && expected instanceof Map<?, ?> other) {
                if (map.size() != other.size()) return false;
                for (Map.Entry<?, ?> entry : map.entrySet()) {
                    if (!other.containsKey(entry.getKey())) return false;
                    if (!same(entry.getValue(), other.get(entry.getKey()))) return false;
                }
                return true;
            }
            return actual.equals(expected);
        }
    }

    /** Just enough JSON, as the JDK has none. It reads only what the command wrote. */
    private static final class Json {
        private final String text;
        private int at;

        Json(String text) {
            this.text = text;
        }

        static BigDecimal exact(Object number) {
            if (number instanceof Double || number instanceof Float) {
                double value = ((Number) number).doubleValue();
                // No JSON number is NaN or infinite, so nothing equals one
                return Double.isFinite(value) ? new BigDecimal(value) : new BigDecimal("1e-9999");
            }
            return new BigDecimal(number.toString());
        }

        static List<?> list(Object value) {
            if (value instanceof List<?> list) return list;
            if (!value.getClass().isArray()) return null;
            List<Object> items = new ArrayList<>();
            for (int i = 0; i < Array.getLength(value); i++) items.add(Array.get(value, i));
            return items;
        }

        static void write(StringBuilder out, Object value) {
            if (value == null || value instanceof Boolean) {
                out.append(value);
            } else if (value instanceof Number number) {
                if (!Double.isFinite(number.doubleValue()) && !(number instanceof BigDecimal)) {
                    throw new IllegalArgumentException(value + " can't be passed: JSON has no such number");
                }
                out.append(number);
            } else if (value instanceof CharSequence || value instanceof Character) {
                out.append('"');
                for (char c : value.toString().toCharArray()) {
                    if (c == '"' || c == '\\') out.append('\\').append(c);
                    else if (c < ' ' || c > '~') out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
                out.append('"');
            } else if (value instanceof Map<?, ?> map) {
                out.append('{');
                String comma = "";
                for (Map.Entry<?, ?> entry : map.entrySet()) {
                    out.append(comma);
                    comma = ",";
                    write(out, entry.getKey().toString());
                    out.append(':');
                    write(out, entry.getValue());
                }
                out.append('}');
            } else {
                List<?> items = list(value);
                if (items == null) {
                    throw new IllegalArgumentException("A " + value.getClass().getName() + " can't be passed");
                }
                out.append('[');
                String comma = "";
                for (Object item : items) {
                    out.append(comma);
                    comma = ",";
                    write(out, item);
                }
                out.append(']');
            }
        }

        private char next() {
            while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++;
            if (at >= text.length()) throw new IllegalArgumentException("The JSON ended early");
            return text.charAt(at);
        }

        Object read() {
            char first = next();
            if (first == '"') return string();
            if (first == '[') {
                List<Object> list = new ArrayList<>();
                at++;
                while (next() != ']') {
                    if (text.charAt(at) == ',') at++;
                    list.add(read());
                }
                at++;
                return list;
            }
            if (first == '{') {
                Map<String, Object> map = new LinkedHashMap<>();
                at++;
                while (next() != '}') {
                    if (text.charAt(at) == ',') at++;
                    next();
                    String key = string();
                    next();
                    at++;
                    map.put(key, read());
                }
                at++;
                return map;
            }
            int start = at;
            while (at < text.length() && ",]} \n".indexOf(text.charAt(at)) < 0) at++;
            String word = text.substring(start, at);
            switch (word) {
                case "null":
                    return null;
                case "true":
                    return true;
                case "false":
                    return false;
                default:
                    if (word.matches("-?\\d+")) {
                        BigDecimal whole = new BigDecimal(word);
                        return whole.precision() < 19 ? (Object) whole.longValueExact() : whole;
                    }
                    return Double.valueOf(word);
            }
        }

        private String string() {
            StringBuilder out = new StringBuilder();
            for (at++; text.charAt(at) != '"'; at++) {
                char c = text.charAt(at);
                if (c != '\\') {
                    out.append(c);
                    continue;
                }
                c = text.charAt(++at);
                if (c == 'u') {
                    out.append((char) Integer.parseInt(text.substring(at + 1, at + 5), 16));
                    at += 4;
                } else {
                    int escape = "nrtbf".indexOf(c);
                    out.append(escape < 0 ? c : "\n\r\t\b\f".charAt(escape));
                }
            }
            at++;
            return out.toString();
        }
    }
}
