import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import stepladder.Submission;

public class Grade {
    static boolean gets(String path, String file) {
        try {
            Submission.get(path, file);
            return true;
        } catch (java.io.IOException err) {
            return false;
        }
    }

    public static void main(String[] args) throws Exception {
        Submission.Value crash = Submission.call("solution.py", "crash");
        Submission.Result program = Submission.command("python3 solution.py").input("2 5\n").run();
        Submission.Result slow = Submission.command(List.of("sleep", "30")).timeout(0.5).run();
        Files.writeString(Path.of("words.txt"), "put here\n");
        Submission.put("words.txt", "words.txt");
        Map<String, Boolean> checks = new TreeMap<>();
        checks.put("call", Submission.call("solution.py", "power", 2, 5).equals(32));
        checks.put("text", Submission.call("solution.py", "greet", "Zoë \"Z\"\n").equals("Hi, Zoë \"Z\"\n"));
        checks.put("list", Submission.call("solution.py", "evens", List.of(1, 2, 3, 4)).equals(new int[] {2, 4}));
        checks.put("thrown", "ValueError".equals(Submission.call("solution.py", "fail").thrown()));
        checks.put("failure", !crash.equals(32) && !crash.equals(null)
            && List.of("signaled", "loadError").contains(crash.status));
        checks.put("run", program.stdout.equals("32\n") && program.exitCode != null && program.exitCode == 0);
        checks.put("timeout", slow.timedOut && slow.exitCode == null && slow.duration > 0.4 && slow.duration < 5);
        checks.put("put", Submission.run("cat words.txt").stdout.equals("put here\n"));
        checks.put("uploaded", !gets("solution.py", "copy.py"));
        checks.put("get", gets("made.txt", "made.txt") && Files.readString(Path.of("made.txt")).equals("32\n"));
        try (Submission.Running server = Submission.start("python3 server.py")) {
            String first = server.readLine(10);
            String second = server.readLine(10);
            checks.put("server", "listening".equals(first) && second != null && second.startsWith("still")
                && server.isRunning() && server.stop().status.equals("stopped"));
        }
        System.out.println(checks.toString().replaceAll("(\\w+)=", "\"$1\":"));
    }
}
