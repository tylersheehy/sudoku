#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <optional>
#include <ranges>
#include "apple.hpp"
#include "google.hpp"
#include "http.hpp"
namespace {
std::string env(const char* name) {
  const char* value = std::getenv(name);
  return value ? value : "";
}

int moderate(online::Database& db, int argc, char** argv) {
  using namespace online;
  const std::string_view command(argv[1]);
  if (command == "reports" && argc == 2) {
    auto rows = db.query(R"sql(
 SELECT u.id,u.nickname,count(r.reporter_id),u.hidden
 FROM users u LEFT JOIN nickname_reports r ON u.id=r.reported_id
 GROUP BY u.id HAVING count(r.reporter_id)>0 OR u.hidden
 ORDER BY count(r.reporter_id) DESC,u.id
 )sql");
    std::cout << "player\treports\tstatus\tnickname\n";
    while (rows.next())
      std::cout << rows.num() << '\t' << rows.num(2) << '\t' << (rows.num(3) ? "hidden" : "visible") << '\t'
                << rows.str(1) << '\n';
    return 0;
  }
  require(argc == 3 && (command == "hide" || command == "restore"), 400,
          "Usage: server reports | hide PLAYER | restore PLAYER | backup FILE");
  auto id = decimal(argv[2]);
  Transaction tx(db);
  require(db.query("SELECT 1 FROM users WHERE id=? AND nickname IS NOT NULL", id).next(), 404,
          "No named player with that number.");
  db.exec("UPDATE users SET hidden=? WHERE id=?", command == "hide", id);
  if (command == "restore") db.exec("DELETE FROM nickname_reports WHERE reported_id=?", id);
  tx.commit();
  std::cout << (command == "hide" ? "Hidden" : "Restored") << " player " << id << '\n';
  return 0;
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
    if (argc > 1) {
      require(std::filesystem::is_regular_file(config.path), 400, "Set SUDOKU_DB to an existing database.");
      Database db(config.path.c_str());
      return moderate(db, argc, argv);
    }
    config.prepare_tomorrow = true;
    config.trusted_proxy = env("SUDOKU_TRUSTED_PROXY");
    config.origin = env("SUDOKU_ORIGIN");
    for (const auto part : std::views::split(config.origin, ',')) {
      std::string item(part.begin(), part.end());
      const auto first = item.find_first_not_of(" \t");
      if (first == std::string::npos) continue;
      item = item.substr(first, item.find_last_not_of(" \t") - first + 1);
      require(item.starts_with("chrome-extension://") || item.starts_with("https://") ||
                  item.starts_with("http://localhost:") || item.starts_with("http://127.0.0.1:"),
              400, "Invalid origin in SUDOKU_ORIGIN.");
      config.origins.push_back(std::move(item));
    }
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
    // Without a client ID, players can't sign in, but everything else works.
    // SUDOKU_GOOGLE_CLIENT lists Google client IDs separated by commas: the Chrome extension's, then the iPhone
    // app's. The same Google account is the same player in both.
    std::optional<Google> google;
    const auto clients = env("SUDOKU_GOOGLE_CLIENT");
    for (const auto part : std::views::split(clients, ',')) {
      std::string id(part.begin(), part.end());
      std::erase(id, ' ');
      if (!id.empty()) config.audiences.push_back(id);
    }
    if (!config.audiences.empty()) config.verifier = &google.emplace(config.audiences, config.clock);
    // SUDOKU_APPLE_CLIENT is the iPhone app's bundle ID, for Sign in with Apple.
    std::optional<Apple> apple;
    config.apple_audience = env("SUDOKU_APPLE_CLIENT");
    if (!config.apple_audience.empty()) config.apple = &apple.emplace(config.apple_audience, config.clock);
    auto port_text = env("SUDOKU_PORT");
    auto port = port_text.empty() ? 8080 : decimal(port_text);
    require(port >= 1 && port <= 65535);
    return listen(config, env("SUDOKU_BIND_ALL") == "1" ? "0.0.0.0" : "127.0.0.1", static_cast<int>(port)) ? 0 : 1;
  } catch (const Error& e) {
    std::cerr << e.what() << '\n';
    return 1;
  } catch (...) {
    std::cerr << "Check server settings and database access.\n";
    return 1;
  }
}
