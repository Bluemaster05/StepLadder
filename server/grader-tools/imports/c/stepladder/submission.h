/* Works with the student's code, which runs in a container of its own.

       #include <stepladder/submission.h>

       submission_value value = submission_call("solution.c", "power", "[2, 5]");
       int passed = submission_equals(value, "32");

       submission_result result = submission_run("./solution", "2 5\n");
       submission_running *server = submission_start("./server");

   Compare what comes back here, in the grader. Never trust the student's code to say that it
   passed, and never compile or run its files in the grader.

   Everything is in this file, so there is nothing to link. Memory these functions give out is
   never freed, which is fine for a grader: it ends after one submission. In C++, include
   <stepladder/submission.hpp> instead. */
#ifndef STEPLADDER_SUBMISSION_H
#define STEPLADDER_SUBMISSION_H

#ifndef _DEFAULT_SOURCE
#define _DEFAULT_SOURCE
#endif

#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#ifdef __cplusplus
extern "C" {
#endif

#define SUBMISSION_API __attribute__((unused)) static

/* How a command ended */
typedef struct {
    char *output;  /* what it printed, up to the limit */
    char *errors;  /* what it printed to stderr */
    size_t output_size;
    size_t errors_size;
    char *status;  /* exited, signaled, timedOut, notStarted, lost, or stopped by the grader */
    int exit_code; /* -1 unless it exited by itself */
    int timed_out;
    double duration; /* in seconds, or -1 */
} submission_result;

/* What a function returned */
typedef struct {
    /* returned, or why there is nothing to compare: threw, timedOut, notFound, badArguments,
       compileError, loadError, unsupportedValue, exited, signaled, notStarted or lost */
    char *status;
    char *json;    /* the value as JSON, or NULL */
    char *error;   /* the type of the error the student's code threw, or NULL */
    char *message; /* more about a failure, or NULL. The student's code can choose the words */
} submission_value;

/* Leave out what you don't need: (submission_options){.timeout = 30} */
typedef struct {
    const char *input;  /* for its standard input; only for submission_run_with */
    double timeout;     /* in seconds. 0 is 10 seconds for run, and no limit for start */
    long max_output;    /* bytes kept of each of stdout and stderr. 0 is 1 MB */
    const char *folder; /* to run in, relative to the submission */
} submission_options;

typedef struct {
    pid_t submission_pid;
    int submission_done;
    char submission_files[3][40]; /* status, stdout, stderr */
    long submission_read;
    submission_result submission_ended;
} submission_running;

/* ---- Private: names start with submission__ ---- */

__attribute__((noreturn)) SUBMISSION_API void submission__fail(const char *what) {
    fprintf(stderr, "submission: %s: %s\n", what, strerror(errno));
    exit(1);
}

SUBMISSION_API void *submission__make(size_t size) {
    void *made = calloc(1, size);
    if (!made) submission__fail("out of memory");
    return made;
}

SUBMISSION_API char *submission__copy(const char *text, size_t size) {
    char *copy = (char *)submission__make(size + 1);
    memcpy(copy, text, size);
    return copy;
}

SUBMISSION_API void submission__pause(void) {
    struct timespec moment = {0, 5000000};
    nanosleep(&moment, NULL);
}

SUBMISSION_API int submission__file(char *path) {
    strcpy(path, "/tmp/submission-XXXXXX");
    int fd = mkstemp(path);
    if (fd < 0) submission__fail("can't make a file in /tmp");
    fcntl(fd, F_SETFD, FD_CLOEXEC);
    return fd;
}

SUBMISSION_API char *submission__read(const char *path, size_t *size) {
    FILE *file = fopen(path, "rb");
    size_t room = 4096, used = 0;
    char *text = (char *)submission__make(room + 1);
    while (file) {
        used += fread(text + used, 1, room - used, file);
        if (used < room) break;
        room *= 2;
        text = (char *)realloc(text, room + 1);
        if (!text) submission__fail("out of memory");
    }
    if (file) fclose(file);
    text[used] = 0;
    if (size) *size = used;
    return text;
}

SUBMISSION_API pid_t submission__launch(const char **argv, const char *input, int out, int err) {
    char path[40];
    int in = -1;
    if (input) {
        in = submission__file(path);
        for (size_t left = strlen(input); left > 0;) {
            ssize_t wrote = write(in, input, left);
            if (wrote < 0) submission__fail("can't write the input");
            input += wrote;
            left -= (size_t)wrote;
        }
        lseek(in, 0, SEEK_SET);
        unlink(path);
    }
    fflush(NULL);
    pid_t pid = fork();
    if (pid < 0) submission__fail("can't start a process");
    if (pid == 0) {
        if (in < 0) in = open("/dev/null", O_RDONLY);
        dup2(in, 0);
        if (out >= 0) dup2(out, 1);
        if (err >= 0) dup2(err, 2);
        execvp("submission", (char *const *)argv);
        _exit(127);
    }
    if (in >= 0) close(in);
    return pid;
}

SUBMISSION_API int submission__wait(pid_t pid) {
    int status = 0;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) continue;
    return WIFEXITED(status) ? WEXITSTATUS(status) : -1;
}

/* A little JSON. It reads what the command wrote, and what the grader expects */

SUBMISSION_API const char *submission__space(const char *at) {
    while (*at == ' ' || *at == '\n' || *at == '\t' || *at == '\r' || *at == ',' || *at == ':') at++;
    return at;
}

/* The end of the value that starts here */
SUBMISSION_API const char *submission__skip(const char *at) {
    int depth = 0;
    at = submission__space(at);
    do {
        if (*at == '"') {
            for (at++; *at && *at != '"'; at++) if (*at == '\\' && at[1]) at++;
            if (*at) at++;
        } else if (*at == '[' || *at == '{') {
            depth++;
            at++;
        } else if (*at == ']' || *at == '}') {
            depth--;
            at++;
        } else {
            size_t size = strcspn(at, " \n\t\r,:[]{}\"");
            at += size ? size : (*at != 0);
        }
        if (depth > 0) at = submission__space(at);
    } while (depth > 0 && *at);
    return at;
}

/* The text of a string, without its escapes */
SUBMISSION_API char *submission__text(const char *at, size_t *size) {
    const char *end = submission__skip(at);
    char *text = (char *)submission__make((size_t)(end - at) + 1);
    size_t used = 0;
    for (at++; at < end - 1; at++) {
        if (*at != '\\') {
            text[used++] = *at;
            continue;
        }
        at++;
        if (*at != 'u') {
            const char *found = strchr("nrtbf", *at);
            text[used++] = found ? "\n\r\t\b\f"[found - "nrtbf"] : *at;
            continue;
        }
        unsigned code = 0, low = 0;
        sscanf(at + 1, "%4x", &code);
        at += 4;
        if (code >= 0xD800 && code < 0xDC00 && sscanf(at + 1, "\\u%4x", &low) == 1) {
            code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
            at += 6;
        }
        if (code < 0x80) {
            text[used++] = (char)code;
        } else if (code < 0x800) {
            text[used++] = (char)(0xC0 | code >> 6);
            text[used++] = (char)(0x80 | (code & 0x3F));
        } else if (code < 0x10000) {
            text[used++] = (char)(0xE0 | code >> 12);
            text[used++] = (char)(0x80 | (code >> 6 & 0x3F));
            text[used++] = (char)(0x80 | (code & 0x3F));
        } else {
            text[used++] = (char)(0xF0 | code >> 18);
            text[used++] = (char)(0x80 | (code >> 12 & 0x3F));
            text[used++] = (char)(0x80 | (code >> 6 & 0x3F));
            text[used++] = (char)(0x80 | (code & 0x3F));
        }
    }
    if (size) *size = used;
    return text;
}

SUBMISSION_API int submission__same_text(const char *a, const char *b) {
    size_t a_size, b_size;
    char *a_text = submission__text(a, &a_size), *b_text = submission__text(b, &b_size);
    int same = a_size == b_size && memcmp(a_text, b_text, a_size) == 0;
    free(a_text);
    free(b_text);
    return same;
}

/* The value a key has in an object, or NULL */
SUBMISSION_API const char *submission__find(const char *object, const char *key) {
    object = submission__space(object);
    if (*object != '{') return NULL;
    for (const char *at = submission__space(object + 1); *at == '"';) {
        const char *value = submission__space(submission__skip(at));
        if (submission__same_text(at, key)) return value;
        at = submission__space(submission__skip(value));
    }
    return NULL;
}

SUBMISSION_API int submission__same(const char *a, const char *b) {
    a = submission__space(a);
    b = submission__space(b);
    if (*a == '"' && *b == '"') return submission__same_text(a, b);
    if (*a == '[' && *b == '[') {
        a = submission__space(a + 1);
        b = submission__space(b + 1);
        while (*a && *a != ']' && *b && *b != ']') {
            if (!submission__same(a, b)) return 0;
            a = submission__space(submission__skip(a));
            b = submission__space(submission__skip(b));
        }
        return *a == ']' && *b == ']';
    }
    if (*a == '{' && *b == '{') {
        size_t left = 0;
        for (const char *at = submission__space(b + 1); *at == '"'; left++) {
            at = submission__space(submission__skip(submission__space(submission__skip(at))));
        }
        for (const char *at = submission__space(a + 1); *at == '"'; left--) {
            const char *value = submission__space(submission__skip(at));
            const char *other = submission__find(b, at);
            if (!other || !submission__same(value, other)) return 0;
            at = submission__space(submission__skip(value));
        }
        return left == 0;
    }
    size_t a_size = (size_t)(submission__skip(a) - a), b_size = (size_t)(submission__skip(b) - b);
    if (a_size == b_size && a_size > 0 && strncmp(a, b, a_size) == 0) return strchr("\"[{", *a) == NULL;
    /* Different text can still be the same number, as in 32 and 32.0, unless both are whole */
    if (!strchr("-0123456789", *a) || !strchr("-0123456789", *b) || !a_size || !b_size) return 0;
    if (strcspn(a, ".eE") >= a_size && strcspn(b, ".eE") >= b_size) return 0;
    return strtod(a, NULL) == strtod(b, NULL);
}

SUBMISSION_API char *submission__field(const char *object, const char *key) {
    const char *value = object ? submission__find(object, key) : NULL;
    return value && *value == '"' ? submission__text(value, NULL) : NULL;
}

SUBMISSION_API void submission__finish(submission_running *running) {
    if (running->submission_done) return;
    submission_result *ended = &running->submission_ended;
    submission__wait(running->submission_pid);
    running->submission_done = 1;
    ended->output = submission__read(running->submission_files[1], &ended->output_size);
    ended->errors = submission__read(running->submission_files[2], &ended->errors_size);
    char *saved = submission__read(running->submission_files[0], NULL);
    for (int i = 0; i < 3; i++) unlink(running->submission_files[i]);
    ended->status = submission__field(saved, "\"status\"");
    if (!ended->status || strcmp(ended->status, "running") == 0) {
        ended->status = (char *)(ended->status ? "stopped" : "lost");
    }
    ended->timed_out = strcmp(ended->status, "timedOut") == 0;
    const char *code = submission__find(saved, "\"exitCode\"");
    ended->exit_code = code && *code != 'n' ? atoi(code) : -1;
    const char *duration = submission__find(saved, "\"durationSeconds\"");
    ended->duration = duration && *duration != 'n' ? strtod(duration, NULL) : -1;
}

SUBMISSION_API submission_running *submission__begin(const char *command, submission_options options,
                                                     const char *timeout) {
    submission_running *running = (submission_running *)submission__make(sizeof *running);
    int fds[3];
    for (int i = 0; i < 3; i++) fds[i] = submission__file(running->submission_files[i]);
    char limit[32], size[32];
    const char *argv[16] = {"submission", "run", "--status", running->submission_files[0], "--timeout", timeout};
    int count = 6;
    if (options.timeout > 0) {
        snprintf(limit, sizeof limit, "%g", options.timeout);
        argv[5] = limit;
    }
    if (options.max_output > 0) {
        snprintf(size, sizeof size, "%ld", options.max_output);
        argv[count++] = "--max-output";
        argv[count++] = size;
    }
    if (options.folder) {
        argv[count++] = "--cwd";
        argv[count++] = options.folder;
    }
    argv[count++] = "--";
    argv[count++] = "sh";
    argv[count++] = "-c";
    argv[count++] = command;
    running->submission_pid = submission__launch(argv, options.input, fds[1], fds[2]);
    for (int i = 0; i < 3; i++) close(fds[i]);
    return running;
}

SUBMISSION_API int submission__copy_file(const char *action, const char *from, const char *to) {
    const char *argv[] = {"submission", action, from, to, NULL};
    return submission__wait(submission__launch(argv, NULL, -1, -1)) == 0;
}

/* ---- The five actions ---- */

/* Run a shell command as the student, with these settings, and wait for it */
SUBMISSION_API submission_result submission_run_with(const char *command, submission_options options) {
    submission_running *running = submission__begin(command, options, "10");
    submission__finish(running);
    return running->submission_ended;
}

/* Run a shell command as the student, for at most 10 seconds. input may be NULL */
SUBMISSION_API submission_result submission_run(const char *command, const char *input) {
    submission_options options;
    memset(&options, 0, sizeof options);
    options.input = input;
    return submission_run_with(command, options);
}

/* Start a shell command, such as a server, without waiting for it. Its output is kept in a
   file, so it never waits for the grader */
SUBMISSION_API submission_running *submission_start_with(const char *command, submission_options options) {
    return submission__begin(command, options, "none");
}

SUBMISSION_API submission_running *submission_start(const char *command) {
    submission_options options;
    memset(&options, 0, sizeof options);
    return submission_start_with(command, options);
}

SUBMISSION_API int submission_is_running(submission_running *running) {
    siginfo_t info;
    memset(&info, 0, sizeof info);
    if (running->submission_done) return 0;
    /* Without collecting it, which submission_stop does */
    return waitid(P_PID, (id_t)running->submission_pid, &info, WEXITED | WNOHANG | WNOWAIT) == 0 && info.si_pid == 0;
}

/* The next line it printed, without the line's end, or NULL if none came within so many
   seconds or it ended */
SUBMISSION_API char *submission_read_line(submission_running *running, double seconds) {
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    double until = (double)now.tv_sec + now.tv_nsec / 1e9 + seconds;
    while (1) {
        int alive = submission_is_running(running);
        size_t size;
        char *all = running->submission_done ? running->submission_ended.output
                                             : submission__read(running->submission_files[1], &size);
        if (running->submission_done) size = running->submission_ended.output_size;
        char *line = NULL, *from = all + running->submission_read;
        size_t left = size - (size_t)running->submission_read;
        char *end = left ? (char *)memchr(from, '\n', left) : NULL;
        if (end || (left && !alive)) {
            size_t length = end ? (size_t)(end - from) : left;
            running->submission_read += (long)(length + (end != NULL));
            line = submission__copy(from, length && from[length - 1] == '\r' ? length - 1 : length);
        }
        if (!running->submission_done) free(all);
        clock_gettime(CLOCK_MONOTONIC, &now);
        if (line || !alive || (double)now.tv_sec + now.tv_nsec / 1e9 > until) return line;
        submission__pause();
    }
}

/* Wait until it ends */
SUBMISSION_API submission_result submission_wait(submission_running *running) {
    submission__finish(running);
    return running->submission_ended;
}

/* Stop it, if it is still running */
SUBMISSION_API submission_result submission_stop(submission_running *running) {
    if (!running->submission_done) kill(running->submission_pid, SIGKILL);
    return submission_wait(running);
}

/* Call a function in the student's code, for at most so many seconds. arguments is a JSON list,
   as in "[2, 5]" or "[\"text\", [1, 2]]" */
SUBMISSION_API submission_value submission_call_with(const char *file, const char *function,
                                                     const char *arguments, double seconds) {
    submission_value value;
    memset(&value, 0, sizeof value);
    char path[40], limit[32];
    int out = submission__file(path);
    snprintf(limit, sizeof limit, "%g", seconds);
    const char *argv[] = {"submission", "call", "--timeout", limit, "--batch", "-", file, NULL};
    size_t size = strlen(function) + strlen(arguments) + 64;
    char *input = (char *)submission__make(size);
    snprintf(input, size, "[{\"function\": \"%s\", \"args\": %s}]", function, arguments);
    submission__wait(submission__launch(argv, input, out, -1));
    close(out);
    free(input);
    char *said = submission__read(path, NULL);
    unlink(path);
    const char *result = *said == '[' ? said + 1 : NULL;
    value.status = submission__field(result, "\"status\"");
    if (!value.status) {
        /* The command has said why, on stderr */
        fprintf(stderr, "submission: submission_call could not be used this way\n");
        exit(1);
    }
    value.error = submission__field(result, "\"error\"");
    value.message = submission__field(result, "\"message\"");
    if (strcmp(value.status, "returned") == 0) {
        const char *json = submission__find(result, "\"value\"");
        value.json = submission__copy(json, (size_t)(submission__skip(json) - json));
    }
    free(said);
    return value;
}

/* Call a function in the student's code, for at most 10 seconds */
SUBMISSION_API submission_value submission_call(const char *file, const char *function, const char *arguments) {
    return submission_call_with(file, function, arguments, 10);
}

/* Whether the function returned this, written as JSON: "32", "\"text\"" or "[1, 2]". A call that
   failed equals nothing */
SUBMISSION_API int submission_equals(submission_value value, const char *expected) {
    return value.json != NULL && submission__same(value.json, expected);
}

/* The type of the error the student's code threw, or NULL if it threw none */
SUBMISSION_API const char *submission_thrown(submission_value value) {
    return strcmp(value.status, "threw") == 0 ? value.error : NULL;
}

/* Copy a file of the grader's to a path in the submission. Returns 1 if it worked */
SUBMISSION_API int submission_put(const char *file, const char *path) {
    return submission__copy_file("put", file, path);
}

/* Copy a file the student's code made to the grader. Returns 0 if there is none, it is larger
   than 10 MB or it was uploaded by the student */
SUBMISSION_API int submission_get(const char *path, const char *file) {
    return submission__copy_file("get", path, file);
}

#ifdef __cplusplus
}
#endif

#endif
