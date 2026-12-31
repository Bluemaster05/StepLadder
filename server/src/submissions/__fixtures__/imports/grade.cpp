#include <fstream>
#include <iostream>
#include <map>
#include <sstream>
#include <stepladder/submission.hpp>
#include <vector>

using namespace stepladder;

static bool gets(const std::string &path, const std::string &file) {
    try {
        submission::get(path, file);
        return true;
    } catch (const std::runtime_error &) {
        return false;
    }
}

static std::string read(const std::string &path) {
    std::ostringstream text;
    text << std::ifstream(path).rdbuf();
    return text.str();
}

int main() {
    auto crash = submission::call("solution.py", "crash");
    auto program = submission::run("python3 solution.py", {.input = "2 5\n"});
    auto slow = submission::run("sleep 30", {.timeout = 0.5});
    std::ofstream("words.txt") << "put here\n";
    submission::put("words.txt", "words.txt");
    std::map<std::string, bool> checks;
    checks["call"] = submission::call("solution.py", "power", 2, 5) == 32;
    checks["text"] = submission::call("solution.py", "greet", "Zoë \"Z\"\n") == "Hi, Zoë \"Z\"\n";
    checks["list"] = submission::call("solution.py", "evens", std::vector{1, 2, 3, 4}) == std::vector{2, 4};
    checks["thrown"] = submission::call("solution.py", "fail").thrown == "ValueError";
    checks["failure"] = crash != 32 && crash != nullptr && (crash.status == "signaled" || crash.status == "loadError");
    checks["run"] = program.output == "32\n" && program.exit_code == 0 && program.status == "exited";
    checks["timeout"] = slow.timed_out && !slow.exit_code && slow.duration > 0.4 && slow.duration < 5;
    checks["put"] = submission::run("cat words.txt").output == "put here\n";
    checks["uploaded"] = !gets("solution.py", "copy.py");
    checks["get"] = gets("made.txt", "made.txt") && read("made.txt") == "32\n";
    auto server = submission::start("python3 server.py");
    checks["server"] = server.read_line() == "listening" && server.read_line().value_or("").rfind("still", 0) == 0
        && server.is_running() && server.stop().status == "stopped";
    std::cout << submission::detail::json(checks) << std::endl;
}
