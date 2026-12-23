#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include "http.hpp"
namespace {
std::string env(const char* name) {
  const char* value = std::getenv(name);
  return value ? value : "";
}
}  // namespace
int main(int argc, char** argv) {
  using namespace online;
  try {
    Config config;
    config.path = env("SUDOKU_DB");
    require(!config.path.empty());
    if (argc == 3 && std::string_view(argv[1]) == "backup") {
      require(std::filesystem::is_regular_file(config.path));
      Database(config.path.c_str()).backup(argv[2]);
      return 0;
    }
    require(argc == 1);
    config.origin = env("SUDOKU_ORIGIN");
    require(config.origin.empty() || config.origin.starts_with("chrome-extension://"));
    config.key_id = env("SUDOKU_KEY_ID");
    auto previous = env("SUDOKU_PREVIOUS_ID");
    config.keys.emplace(config.key_id, env("SUDOKU_KEY"));
    if (!previous.empty()) {
      require(previous != config.key_id);
      config.keys.emplace(previous, env("SUDOKU_PREVIOUS_KEY"));
    }
    for (const auto& [id, key] : config.keys)
      require(!id.empty() && id.size() <= 32 &&
              id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") ==
                  std::string::npos &&
              key.size() >= 32);
    config.clock = []() {
      using namespace std::chrono;
      return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
    };
    auto port_text = env("SUDOKU_PORT");
    auto port = port_text.empty() ? 8080 : decimal(port_text);
    require(port >= 1 && port <= 65535);
    return listen(config, env("SUDOKU_BIND_ALL") == "1" ? "0.0.0.0" : "127.0.0.1", static_cast<int>(port)) ? 0 : 1;
  } catch (...) {
    std::cerr << "Check server settings and database access.\n";
    return 1;
  }
}
