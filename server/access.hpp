#pragma once
#include <deque>
#include <functional>
#include <optional>
#include "routes.hpp"
namespace online {
struct Identity {
  std::string subject, audience;
  Number expires;
};
struct GoogleVerifier {
  virtual ~GoogleVerifier() = default;
  virtual std::optional<Identity> verify(const std::string& token) = 0;
};
struct Config {
  std::string path, origin, audience, key_id;
  std::map<std::string, std::string> keys;
  GoogleVerifier* verifier = nullptr;
  std::function<Number()> clock;
  bool prepare_tomorrow = false;
  std::string trusted_proxy;  // Empty unless one exact proxy address is configured.
};
struct Session {
  Number user = 0, epoch = 0, issued = 0;
};
std::string issue(const Config& config, Session session, Number now);
Session authorize(Database& db, const Config& config, const std::string& bearer, Number now);
struct Login {
  Session session;
  std::string nickname;
};
Login login(Database& db, const Config& config, const std::optional<Identity>& identity, Number now);
class Limits {
  std::map<std::string, std::deque<Number>> requests;
  Number cleanup = 0;

 public:
  void take(const std::string& caller, const std::string& path, Number now);
};
}  // namespace online
