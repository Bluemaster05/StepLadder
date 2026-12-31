/* Shared by caller.c and caller.cpp, after the student's file: reads the calls (see TOKENS in
   the command) and writes results. Its names all start with stepladder_, to stay out of the
   student's way. */
#include <errno.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

typedef struct stepladder_value {
    char kind; /* n, t, f, i, d, s, l or m, whose items are keys and values in turn */
    long long whole;
    double decimal;
    char *text;
    size_t count;
    struct stepladder_value *items;
} stepladder_value;

static FILE *stepladder_results;
static const char *stepladder_problem;

static void *stepladder_make(size_t count, size_t size) {
    void *made = calloc(count ? count : 1, size);
    if (!made) abort();
    return made;
}

static stepladder_value stepladder_read(void) {
    char line[512];
    stepladder_value value;
    memset(&value, 0, sizeof value);
    if (!fgets(line, sizeof line, stdin)) abort();
    value.kind = line[0];
    if (!strchr(line, '\n')) {
        /* A number of hundreds of digits fits no type here */
        while (getchar() != '\n') continue;
        value.kind = '?';
        return value;
    }
    if (line[0] == 'i') {
        errno = 0;
        value.whole = strtoll(line + 2, NULL, 10);
        value.decimal = strtod(line + 2, NULL);
        if (errno) value.kind = 'd';
    } else if (line[0] == 'd') {
        value.decimal = strtod(line + 2, NULL);
    } else if (line[0] == 's') {
        value.count = strtoul(line + 2, NULL, 10);
        value.text = (char *)stepladder_make(value.count + 1, 1);
        if (fread(value.text, 1, value.count, stdin) != value.count) abort();
        getchar();
    } else if (line[0] == 'l' || line[0] == 'm') {
        value.count = strtoul(line + 2, NULL, 10) * (line[0] == 'm' ? 2 : 1);
        value.items = (stepladder_value *)stepladder_make(value.count, sizeof value);
        for (size_t i = 0; i < value.count; i++) value.items[i] = stepladder_read();
    }
    return value;
}

/* The checks set stepladder_problem when the argument doesn't fit the parameter */
static long long stepladder_whole(const stepladder_value *value) {
    if (value->kind == 't' || value->kind == 'f') return value->kind == 't';
    if (value->kind != 'i') stepladder_problem = "an argument should be a whole number (or a smaller one)";
    return value->whole;
}

static double stepladder_decimal(const stepladder_value *value) {
    if (value->kind != 'i' && value->kind != 'd') stepladder_problem = "an argument should be a number";
    return value->decimal;
}

static char stepladder_letter(const stepladder_value *value) {
    if (value->kind == 's' && value->count == 1) return value->text[0];
    if (value->kind == 'i' && value->whole >= -128 && value->whole < 256) return (char)value->whole;
    stepladder_problem = "an argument should be one character";
    return 0;
}

static char *stepladder_string(const stepladder_value *value) {
    if (value->kind == 'n') return NULL;
    if (value->kind != 's') stepladder_problem = "an argument should be text";
    return value->text;
}

static void stepladder_out_text(const char *text, size_t size) {
    putc('"', stepladder_results);
    for (size_t i = 0; i < size; i++) {
        unsigned char c = (unsigned char)text[i];
        if (c == '"' || c == '\\') fprintf(stepladder_results, "\\%c", c);
        else if (c < 0x20) fprintf(stepladder_results, "\\u%04x", c);
        else putc(c, stepladder_results);
    }
    putc('"', stepladder_results);
}

/* NaN and infinity are written as they are, and the command refuses them */
static void stepladder_out_decimal(double value) { fprintf(stepladder_results, "%.17g", value); }

/* The shortest text that is still this float, so 0.1f isn't 0.10000000149011612 */
static void stepladder_out_float(float value) {
    char text[64];
    for (int digits = 6; digits <= 9; digits++) {
        snprintf(text, sizeof text, "%.*g", digits, value);
        if (strtof(text, NULL) == value) break;
    }
    fputs(text, stepladder_results);
}

static void stepladder_out_bool(int value) { fputs(value ? "true" : "false", stepladder_results); }
static void stepladder_out_whole(long long value) { fprintf(stepladder_results, "%lld", value); }
static void stepladder_out_unsigned(unsigned long long value) {
    fprintf(stepladder_results, "%llu", value);
}

static void stepladder_report(const char *status, const char *error, const char *message) {
    fprintf(stepladder_results, "{\"status\":\"%s\"", status);
    if (error) {
        fputs(",\"error\":", stepladder_results);
        stepladder_out_text(error, strlen(error));
    }
    fputs(",\"message\":", stepladder_results);
    stepladder_out_text(message, strnlen(message, 2000));
    fputs("}\n", stepladder_results);
    fflush(stepladder_results);
}

static void stepladder_begin(void) { fputs("{\"status\":\"returned\",\"value\":", stepladder_results); }
static void stepladder_end(void) {
    fputs("}\n", stepladder_results);
    fflush(stepladder_results);
}
