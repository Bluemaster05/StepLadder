#include <stepladder/submission.h>

static void check(const char *name, int passed) {
    static int count;
    printf("%s\"%s\": %s", count++ ? ", " : "{", name, passed ? "true" : "false");
}

static int file_is(const char *path, const char *expected) {
    char text[64] = "";
    FILE *file = fopen(path, "r");
    if (!file) return 0;
    fread(text, 1, sizeof text - 1, file);
    fclose(file);
    return strcmp(text, expected) == 0;
}

int main(void) {
    submission_value crash = submission_call("solution.py", "crash", "[]");
    submission_result program = submission_run("python3 solution.py", "2 5\n");
    submission_result slow = submission_run_with("sleep 30", (submission_options){.timeout = 0.5});
    FILE *words = fopen("words.txt", "w");
    fputs("put here\n", words);
    fclose(words);
    submission_put("words.txt", "words.txt");
    check("call", submission_equals(submission_call("solution.py", "power", "[2, 5]"), "32.0"));
    check("text", submission_equals(submission_call("solution.py", "greet", "[\"Zoë \\\"Z\\\"\\n\"]"),
                                    "\"Hi, Zo\\u00eb \\\"Z\\\"\\n\""));
    check("list", submission_equals(submission_call("solution.py", "evens", "[[1, 2, 3, 4]]"), "[2, 4]"));
    const char *thrown = submission_thrown(submission_call("solution.py", "fail", "[]"));
    check("thrown", thrown && strcmp(thrown, "ValueError") == 0);
    check("failure", !submission_equals(crash, "32") && !submission_equals(crash, "null")
        && (!strcmp(crash.status, "signaled") || !strcmp(crash.status, "loadError")));
    check("run", !strcmp(program.output, "32\n") && program.exit_code == 0 && !strcmp(program.status, "exited"));
    check("timeout", slow.timed_out && slow.exit_code == -1 && slow.duration > 0.4 && slow.duration < 5);
    check("put", !strcmp(submission_run("cat words.txt", NULL).output, "put here\n"));
    check("uploaded", !submission_get("solution.py", "copy.py"));
    check("get", submission_get("made.txt", "made.txt") && file_is("made.txt", "32\n"));
    submission_running *server = submission_start("python3 server.py");
    char *first = submission_read_line(server, 10), *second = submission_read_line(server, 10);
    check("server", first && !strcmp(first, "listening") && second && !strncmp(second, "still", 5)
        && submission_is_running(server) && !strcmp(submission_stop(server).status, "stopped"));
    puts("}");
    return 0;
}
