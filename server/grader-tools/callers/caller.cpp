// Calls functions in a student's C++ file, which is included above this, with tokens.h.
// build.py writes one stepladder_call_N per function; the compiler works out the types.
#include <array>
#include <cxxabi.h>
#include <deque>
#include <exception>
#include <list>
#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <typeinfo>
#include <unordered_map>
#include <utility>
#include <vector>

namespace stepladder_caller {

template <class T> struct always_false : std::false_type {};

// ---- Arguments ----

template <class T, class = void> struct Read {
    static_assert(always_false<T>::value, "stepladder: this parameter type can't be passed");
};

template <class T> T read(const stepladder_value &value) { return Read<T>::from(value); }

template <class T> struct Read<T, std::enable_if_t<std::is_arithmetic_v<T>>> {
    static T from(const stepladder_value &value) {
        if constexpr (std::is_same_v<T, bool>) {
            return stepladder_whole(&value) != 0;
        } else if constexpr (std::is_same_v<T, char>) {
            return stepladder_letter(&value);
        } else if constexpr (std::is_floating_point_v<T>) {
            return static_cast<T>(stepladder_decimal(&value));
        } else {
            long long whole = stepladder_whole(&value);
            T fitted = static_cast<T>(whole);
            if (static_cast<long long>(fitted) != whole || (std::is_unsigned_v<T> && whole < 0)) {
                stepladder_problem = "a number is too large for its parameter's type";
            }
            return fitted;
        }
    }
};

template <> struct Read<std::string> {
    static std::string from(const stepladder_value &value) {
        const char *text = stepladder_string(&value);
        return text ? std::string(text, value.count) : std::string();
    }
};

template <class List> struct ReadList {
    static List from(const stepladder_value &value) {
        List list;
        if (value.kind != 'l') stepladder_problem = "an argument should be a list";
        else for (size_t i = 0; i < value.count; i++)
            list.push_back(read<typename List::value_type>(value.items[i]));
        return list;
    }
};
template <class T> struct Read<std::vector<T>> : ReadList<std::vector<T>> {};
template <class T> struct Read<std::deque<T>> : ReadList<std::deque<T>> {};
template <class T> struct Read<std::list<T>> : ReadList<std::list<T>> {};

template <class T, size_t N> struct Read<std::array<T, N>> {
    static std::array<T, N> from(const stepladder_value &value) {
        std::array<T, N> list{};
        if (value.kind != 'l' || value.count != N) stepladder_problem = "a list has the wrong length";
        else for (size_t i = 0; i < N; i++) list[i] = read<T>(value.items[i]);
        return list;
    }
};

template <class Map> struct ReadMap {
    static Map from(const stepladder_value &value) {
        Map map;
        if (value.kind != 'm') stepladder_problem = "an argument should be an object";
        else for (size_t i = 0; i < value.count; i += 2)
            map.emplace(read<std::string>(value.items[i]),
                        read<typename Map::mapped_type>(value.items[i + 1]));
        return map;
    }
};
template <class T> struct Read<std::map<std::string, T>> : ReadMap<std::map<std::string, T>> {};
template <class T>
struct Read<std::unordered_map<std::string, T>> : ReadMap<std::unordered_map<std::string, T>> {};

template <class T> struct Read<std::optional<T>> {
    static std::optional<T> from(const stepladder_value &value) {
        if (value.kind == 'n') return std::nullopt;
        return read<T>(value);
    }
};

/// Keeps what a parameter needs for as long as the call lasts
template <class T, class = void> struct Argument {
    using Plain = std::remove_cv_t<std::remove_reference_t<T>>;
    Plain value;
    explicit Argument(const stepladder_value &from) : value(read<Plain>(from)) {}
    T get() { return static_cast<T>(value); }
};
template <> struct Argument<std::string_view> {
    std::string value;
    explicit Argument(const stepladder_value &from) : value(read<std::string>(from)) {}
    std::string_view get() { return value; }
};
template <class T> struct Argument<T *> {
    using Item = std::remove_cv_t<T>;
    std::conditional_t<std::is_same_v<Item, char>, std::string, std::vector<Item>> value;
    bool missing;
    explicit Argument(const stepladder_value &from) : missing(from.kind == 'n') {
        static_assert(std::is_arithmetic_v<Item> && !std::is_same_v<Item, bool>,
                      "stepladder: this parameter type can't be passed");
        if (!missing) value = read<decltype(value)>(from);
    }
    T *get() { return missing ? nullptr : value.data(); }
};

// ---- Results ----

template <class T> struct is_pair : std::false_type {};
template <class... T> struct is_pair<std::tuple<T...>> : std::true_type {};
template <class A, class B> struct is_pair<std::pair<A, B>> : std::true_type {};
template <class T> struct is_optional : std::false_type {};
template <class T> struct is_optional<std::optional<T>> : std::true_type {};
template <class T, class = void> struct is_map : std::false_type {};
template <class T>
struct is_map<T, std::void_t<typename T::mapped_type>> : std::is_same<typename T::key_type, std::string> {};
template <class T, class = void> struct is_list : std::false_type {};
template <class T>
struct is_list<T, std::void_t<typename T::value_type, decltype(std::declval<const T &>().begin())>>
    : std::true_type {};
template <class T, class = void> struct has_key : std::false_type {};
template <class T> struct has_key<T, std::void_t<typename T::key_type>> : std::true_type {};

template <class T> void write(const T &value) {
    if constexpr (std::is_same_v<T, bool>) stepladder_out_bool(value);
    else if constexpr (std::is_same_v<T, char>) stepladder_out_text(&value, 1);
    else if constexpr (std::is_same_v<T, float>) stepladder_out_float(value);
    else if constexpr (std::is_floating_point_v<T>) stepladder_out_decimal(static_cast<double>(value));
    else if constexpr (std::is_integral_v<T> && std::is_unsigned_v<T>) stepladder_out_unsigned(value);
    else if constexpr (std::is_integral_v<T>) stepladder_out_whole(value);
    else if constexpr (std::is_same_v<T, std::string> || std::is_same_v<T, std::string_view>)
        stepladder_out_text(value.data(), value.size());
    else if constexpr (std::is_same_v<T, char *> || std::is_same_v<T, const char *>) {
        if (value) stepladder_out_text(value, strlen(value));
        else fputs("null", stepladder_results);
    } else if constexpr (is_optional<T>::value) {
        if (value) write(*value);
        else fputs("null", stepladder_results);
    } else if constexpr (is_pair<T>::value) {
        putc('[', stepladder_results);
        size_t at = 0;
        std::apply([&](const auto &...item) {
            ((at++ ? (void)putc(',', stepladder_results) : (void)0, write(item)), ...);
        }, value);
        putc(']', stepladder_results);
    } else if constexpr (is_map<T>::value) {
        putc('{', stepladder_results);
        bool first = true;
        for (const auto &[key, item] : value) {
            if (!first) putc(',', stepladder_results);
            first = false;
            write(key);
            putc(':', stepladder_results);
            write(item);
        }
        putc('}', stepladder_results);
    } else if constexpr (is_list<T>::value && !has_key<T>::value) {
        putc('[', stepladder_results);
        bool first = true;
        for (const auto &item : value) {
            if (!first) putc(',', stepladder_results);
            first = false;
            write(static_cast<typename T::value_type>(item));
        }
        putc(']', stepladder_results);
    } else {
        static_assert(always_false<T>::value, "stepladder: this return type can't be sent back");
    }
}

template <class R, class... A, size_t... I>
void call_with(R (*function)(A...), const stepladder_value *args, std::index_sequence<I...>) {
    std::tuple<Argument<A>...> values{Argument<A>(args->items[I])...};
    if (stepladder_problem) return stepladder_report("badArguments", nullptr, stepladder_problem);
    if constexpr (std::is_void_v<R>) {
        function(std::get<I>(values).get()...);
        stepladder_begin();
        fputs("null", stepladder_results);
    } else {
        const std::remove_cv_t<std::remove_reference_t<R>> result = function(std::get<I>(values).get()...);
        stepladder_begin();
        write(static_cast<const std::remove_cv_t<std::remove_reference_t<R>> &>(result));
    }
    stepladder_end();
}

template <class R, class... A> void call(R (*function)(A...), const stepladder_value *args) {
    if (args->count != sizeof...(A)) {
        return stepladder_report("badArguments", nullptr, "it takes a different number of arguments");
    }
    try {
        call_with(function, args, std::index_sequence_for<A...>{});
    } catch (const std::exception &err) {
        int status = 0;
        char *name = abi::__cxa_demangle(typeid(err).name(), nullptr, nullptr, &status);
        stepladder_report("threw", name ? name : "std::exception", err.what());
    } catch (...) {
        stepladder_report("threw", "unknown", "something that isn't a std::exception");
    }
}

}  // namespace stepladder_caller

/*FUNCTIONS*/

int main() {
    stepladder_results = fdopen(atoi(getenv("STEPLADDER_RESULTS")), "w");
    stepladder_value calls = stepladder_read();
    for (size_t i = 0; i < calls.count; i++) {
        const char *name = calls.items[i].items[0].text;
        const stepladder_value *args = &calls.items[i].items[1];
        stepladder_problem = nullptr;
        /*DISPATCH*/
        stepladder_report("notFound", nullptr, "there is no such function");
    }
    fflush(nullptr);
    _exit(0);
}
