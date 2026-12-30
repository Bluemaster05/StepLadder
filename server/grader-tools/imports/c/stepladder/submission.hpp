// Works with the student's code, which runs in a container of its own.
//
//     #include <stepladder/submission.hpp>
//     using namespace stepladder;
//
//     bool passed = submission::call("solution.cpp", "power", 2, 5) == 32;
//     auto result = submission::run("./solution", {.input = "2 5\n"});
//     auto server = submission::start("./server");
//
// Compare what comes back here, in the grader. Never trust the student's code to say that it
// passed, and never compile or run its files in the grader.
//
// Everything is in this file, so there is nothing to link. It needs C++17, and C++20 for the
// {.input = ...} way to write options.
#ifndef STEPLADDER_SUBMISSION_HPP
#define STEPLADDER_SUBMISSION_HPP

#include <cmath>
#include <cstdio>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>

#include "submission.h"

namespace stepladder::submission {

namespace detail {

template <class T, class = void> struct is_map : std::false_type {};
template <class T> struct is_map<T, std::void_t<typename T::mapped_type>> : std::true_type {};

/// A value as JSON
template <class T> std::string json(const T &value) {
    if constexpr (std::is_same_v<T, std::nullptr_t>) {
        return "null";
    } else if constexpr (std::is_same_v<T, bool>) {
        return value ? "true" : "false";
    } else if constexpr (std::is_same_v<T, char>) {
        return json(std::string_view(&value, 1));
    } else if constexpr (std::is_integral_v<T>) {
        return std::to_string(value);
    } else if constexpr (std::is_floating_point_v<T>) {
        if (!std::isfinite(value)) throw std::invalid_argument("JSON has no NaN or infinity");
        char text[64];
        std::snprintf(text, sizeof text, "%.17g", static_cast<double>(value));
        // Still a decimal number when it is whole
        return std::string(text).find_first_of(".e") == std::string::npos ? std::string(text) + ".0" : text;
    } else if constexpr (std::is_convertible_v<const T &, std::string_view>) {
        std::string text = "\"";
        for (char c : std::string_view(value)) {
            char escaped[8];
            if (c == '"' || c == '\\') text += '\\';
            if (static_cast<unsigned char>(c) < 0x20) {
                std::snprintf(escaped, sizeof escaped, "\\u%04x", c);
                text += escaped;
            } else {
                text += c;
            }
        }
        return text + '"';
    } else if constexpr (is_map<T>::value) {
        std::string text;
        for (const auto &[key, item] : value) text += (text.empty() ? "" : ",") + json(key) + ":" + json(item);
        return "{" + text + "}";
    } else {
        std::string text;
        for (const auto &item : value) {
            text += (text.empty() ? "" : ",") + json(static_cast<typename T::value_type>(item));
        }
        return "[" + text + "]";
    }
}

inline std::string text(const char *value) { return value ? value : ""; }

}  // namespace detail

/// How a command ended.
struct Result {
    /// What it printed, up to the limit
    std::string output;
    std::string errors;
    /// exited, signaled, timedOut, notStarted, lost, or stopped by the grader
    std::string status;
    /// Empty unless it exited by itself
    std::optional<int> exit_code;
    bool timed_out;
    /// In seconds, or -1
    double duration;

    explicit Result(const submission_result &ended)
        : output(ended.output, ended.output_size), errors(ended.errors, ended.errors_size), status(ended.status),
          timed_out(ended.timed_out != 0), duration(ended.duration) {
        if (ended.exit_code >= 0) exit_code = ended.exit_code;
    }
};

struct Options {
    /// For its standard input. Only for run
    std::string input = {};
    /// In seconds. 0 is 10 seconds for run, and no limit for start
    double timeout = 0;
    /// Bytes kept of each of stdout and stderr. 0 is 1 MB
    long max_output = 0;
    /// To run in, relative to the submission
    std::string folder = {};
};

namespace detail {
inline submission_options plain(const Options &options) {
    submission_options plain{};
    plain.timeout = options.timeout;
    plain.max_output = options.max_output;
    plain.folder = options.folder.empty() ? nullptr : options.folder.c_str();
    return plain;
}
}  // namespace detail

/// Run a shell command as the student, and wait for it.
inline Result run(const std::string &command, const Options &options = {}) {
    submission_options plain = detail::plain(options);
    plain.input = options.input.c_str();
    return Result(submission_run_with(command.c_str(), plain));
}

/// A command that may still be running. It is stopped when this goes out of scope.
class Running {
    submission_running *running;

public:
    explicit Running(submission_running *started) : running(started) {}
    Running(Running &&other) noexcept : running(std::exchange(other.running, nullptr)) {}
    Running &operator=(Running &&) = delete;
    ~Running() {
        if (running) submission_stop(running);
    }

    bool is_running() const { return submission_is_running(running) != 0; }

    /// The next line it printed, or nothing if none came in time or it ended
    std::optional<std::string> read_line(double seconds = 10) {
        const char *line = submission_read_line(running, seconds);
        return line ? std::optional<std::string>(line) : std::nullopt;
    }

    Result wait() { return Result(submission_wait(running)); }
    Result stop() { return Result(submission_stop(running)); }
};

/// Start a shell command, such as a server, without waiting for it.
inline Running start(const std::string &command, const Options &options = {}) {
    return Running(submission_start_with(command.c_str(), detail::plain(options)));
}

/// What a function returned. If the call failed, it equals nothing.
class Value {
public:
    /// returned, or why there is nothing to compare: threw, timedOut, notFound, badArguments,
    /// compileError, loadError, unsupportedValue, exited, signaled, notStarted or lost
    std::string status;
    /// The value as JSON, or empty if the call failed
    std::string json;
    /// More about a failure. The student's code can choose the words
    std::string message;
    /// The type of the error the student's code threw, or empty if it threw none
    std::string thrown;

    explicit Value(const submission_value &value)
        : status(value.status), json(detail::text(value.json)), message(detail::text(value.message)),
          thrown(detail::text(submission_thrown(value))) {}

    bool returned() const { return status == "returned"; }
};

template <class T, class = std::enable_if_t<!std::is_same_v<T, Value>>>
bool operator==(const Value &value, const T &expected) {
    return value.returned() && submission__same(value.json.c_str(), detail::json(expected).c_str());
}
#if __cplusplus < 202002L
template <class T, class = std::enable_if_t<!std::is_same_v<T, Value>>>
bool operator!=(const Value &value, const T &expected) {
    return !(value == expected);
}
#endif

/// Call a function in the student's code: call("solution.cpp", "power", 2, 5) == 32. Arguments
/// are numbers, text, true and false, nullptr, and vectors and maps of them.
template <class... Arguments>
Value call(const std::string &file, const std::string &function, const Arguments &...arguments) {
    std::string list;
    ((list += (list.empty() ? "" : ",") + detail::json(arguments)), ...);
    return Value(submission_call(file.c_str(), function.c_str(), ("[" + list + "]").c_str()));
}

/// Copy a file of the grader's to a path in the submission.
inline void put(const std::string &file, const std::string &path) {
    if (!submission_put(file.c_str(), path.c_str())) throw std::runtime_error("could not put " + file);
}

/// Copy a file the student's code made to the grader. Throws if there is none, it is larger than
/// 10 MB or it was uploaded by the student.
inline void get(const std::string &path, const std::string &file) {
    if (!submission_get(path.c_str(), file.c_str())) throw std::runtime_error("could not get " + path);
}

}  // namespace stepladder::submission

#endif
