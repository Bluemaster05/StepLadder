/* Calls functions in a student's C file, which is included above this, with tokens.h.
   build.py writes one stepladder_call_N per function, from the types GCC says it has. */

static void stepladder_out_char(char value) { stepladder_out_text(&value, 1); }
static void stepladder_out_string(const char *text) {
    if (text) stepladder_out_text(text, strlen(text));
    else fputs("null", stepladder_results);
}
static void stepladder_out_long_double(long double value) { stepladder_out_decimal((double)value); }

/* No default: a type that isn't here is a compile error, which build.py reports */
#define STEPLADDER_OUT(value) _Generic((value), \
    _Bool: stepladder_out_bool, char: stepladder_out_char, \
    signed char: stepladder_out_whole, unsigned char: stepladder_out_whole, \
    short: stepladder_out_whole, unsigned short: stepladder_out_whole, \
    int: stepladder_out_whole, unsigned int: stepladder_out_whole, \
    long: stepladder_out_whole, long long: stepladder_out_whole, \
    unsigned long: stepladder_out_unsigned, unsigned long long: stepladder_out_unsigned, \
    float: stepladder_out_float, double: stepladder_out_decimal, \
    long double: stepladder_out_long_double, \
    char *: stepladder_out_string, const char *: stepladder_out_string)(value)

#define STEPLADDER_KIND(type) _Generic((type){0}, _Bool: 1, char: 2, float: 3, double: 3, \
    long double: 3, default: 0)

/* Checks that a whole number fits the type too: 5000000000 is no int, and -1 isn't unsigned */
static long long stepladder_fit(long long value, size_t size, int is_signed) {
    if (size < 8) {
        long long limit = 1LL << (size * 8 - (is_signed ? 1 : 0));
        if (value >= limit || value < (is_signed ? -limit : 0)) {
            stepladder_problem = "a number is too large for its parameter's type";
        }
    } else if (!is_signed && value < 0) {
        stepladder_problem = "a negative number was given for an unsigned parameter";
    }
    return value;
}

#define STEPLADDER_SCALAR(type, value) ( \
    STEPLADDER_KIND(type) == 1 ? (type)(stepladder_whole(value) != 0) : \
    STEPLADDER_KIND(type) == 2 ? (type)stepladder_letter(value) : \
    STEPLADDER_KIND(type) == 3 ? (type)stepladder_decimal(value) : \
    (type)stepladder_fit(stepladder_whole(value), sizeof(type), (type)-1 < (type)1))

/* A list, as an array the function may also change */
#define STEPLADDER_ARRAY(type, name, value, item) \
    type *name = NULL; \
    if ((value)->kind == 'l') { \
        name = (type *)stepladder_make((value)->count, sizeof(type)); \
        for (size_t stepladder_i = 0; stepladder_i < (value)->count; stepladder_i++) \
            name[stepladder_i] = item(type, &(value)->items[stepladder_i]); \
    } else if ((value)->kind != 'n') { \
        stepladder_problem = "an argument should be a list"; \
    }
#define STEPLADDER_TEXT(type, value) stepladder_string(value)

/*FUNCTIONS*/

int main(void) {
    stepladder_results = fdopen(atoi(getenv("STEPLADDER_RESULTS")), "w");
    stepladder_value calls = stepladder_read();
    for (size_t i = 0; i < calls.count; i++) {
        const char *name = calls.items[i].items[0].text;
        const stepladder_value *args = &calls.items[i].items[1];
        stepladder_problem = NULL;
        /*DISPATCH*/
        stepladder_report("notFound", NULL, "there is no such function");
    }
    fflush(NULL);
    _exit(0);
}
