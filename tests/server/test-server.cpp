// The real server with a pretend Google, for tests/browser/online.spec.mjs. Never ship or host it: any text signs in.
// Usage: test-server <database file> <extension origin>. Prints the port it chose.
#include <httplib.h>
#include <chrono>
#include <iostream>
#include <random>
#include "http.hpp"
using namespace online;
namespace {
struct PretendGoogle final : GoogleVerifier {
  std::optional<Identity> verify(const std::string& token) override { return Identity{token, "app", INT64_MAX}; }
};
// For trying the iPhone app's Sign in with Apple against this server: any token and nonce sign in.
struct PretendApple final : AppleVerifier {
  std::optional<Identity> verify(const std::string& token, const std::string&) override {
    return Identity{token, "app", INT64_MAX, true};
  }
};
int run(char** argv) {
  PretendGoogle google;
  PretendApple apple;
  Config config;
  config.path = argv[1];
  config.origin = argv[2];
  config.audiences = {"app"};
  config.apple_audience = "app";
  config.key_id = "test";
  config.verifier = &google;
  config.apple = &apple;
  std::random_device random;
  for (int i = 0; i < 32; ++i) config.keys["test"] += static_cast<char>(random() & 255);
  config.clock = [] {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
  };
  httplib::Server server;
  routes(server, config);
  const int port = server.bind_to_any_port("127.0.0.1");
  if (port <= 0) return 1;
  std::cout << port << '\n' << std::flush;
  return server.listen_after_bind() ? 0 : 1;
}
}  // namespace
int main(int argc, char** argv) {
  if (argc != 3) return 2;
  try {
    return run(argv);
  } catch (...) {
    std::cerr << "The test server could not start.\n";
    return 1;
  }
}
