#include "access.hpp"
#include <array>
#ifdef _WIN32
#include <windows.h>

#include <bcrypt.h>
#else
#include <openssl/hmac.h>
#endif
namespace online {
static std::string signature(const std::string& key, const std::string& data) {
  std::array<unsigned char, 32> digest{};
#ifdef _WIN32
  auto bytes = [](const std::string& s) { return reinterpret_cast<PUCHAR>(const_cast<char*>(s.data())); };
  require(BCryptHash(BCRYPT_HMAC_SHA256_ALG_HANDLE, bytes(key), key.size(), bytes(data), data.size(), digest.data(),
                     digest.size()) == 0,
          500, "signing error");
#else
  require(HMAC(EVP_sha256(), key.data(), int(key.size()), reinterpret_cast<const unsigned char*>(data.data()),
               data.size(), digest.data(), nullptr) != nullptr,
          500, "signing error");
#endif
  return hex(digest);
}
std::string issue(const Config& c, Session s, Number now) {
  auto body = "1." + c.key_id + "." + std::to_string(s.user) + "." + std::to_string(s.epoch) + "." +
              std::to_string(now) + "." + std::to_string(now + 30 * day_ms);
  return body + "." + signature(c.keys.at(c.key_id), body);
}
static void authenticated(bool ok) { require(ok, 401, "invalid token"); }
Session authorize(Database& db, const Config& c, const std::string& bearer, Number now) {
  authenticated(bearer.starts_with("Bearer 1.") && bearer.size() < 512);
  std::string_view rest(bearer);
  rest.remove_prefix(9);
  std::array<std::string_view, 5> fields{};
  for (auto& field : fields) {
    auto end = rest.find('.');
    authenticated(end != std::string_view::npos);
    field = rest.substr(0, end);
    rest.remove_prefix(end + 1);
  }
  auto key = c.keys.find(std::string(fields[0]));
  authenticated(key != c.keys.end() && rest.size() == 64);
  auto expected = signature(key->second, bearer.substr(7, bearer.size() - 7 - 65));
  // Consume every byte even on a mismatch.
  volatile unsigned difference = 0;
  for (size_t i = 0; i < 64; ++i) difference = difference | unsigned(expected[i] ^ rest[i]);
  authenticated(difference == 0);
  Session s{decimal(fields[1]), decimal(fields[2]), decimal(fields[3])};
  authenticated(s.issued <= now + 2 * minute && decimal(fields[4]) > now);
  auto row = db.query("SELECT token_epoch FROM users WHERE id=?", s.user);
  authenticated(row.next() && row.num() == s.epoch);
  return s;
}
Login login(Database& db, const Config& c, const std::optional<Identity>& identity, Number now) {
  if (!identity) throw Error{401, "invalid token"};
  const auto& id = identity.value();
  const bool known = id.apple ? !c.apple_audience.empty() && id.audience == c.apple_audience
                              : std::ranges::find(c.audiences, id.audience) != c.audiences.end();
  authenticated(!id.subject.empty() && !id.audience.empty() && known && id.expires > now);
  // The same Google account is the same player in Chrome and on iPhone. Apple accounts are kept apart by a prefix;
  // Google's account numbers are digits only, so the two can't collide.
  const auto subject = id.apple ? "apple:" + id.subject : id.subject;
  db.exec("INSERT INTO users(google_sub,created_at) VALUES(?,?) ON CONFLICT(google_sub) DO NOTHING", subject, now);
  auto row = db.query("SELECT id,token_epoch,nickname FROM users WHERE google_sub=?", subject);
  authenticated(row.next());
  return {{row.num(), row.num(1), now}, row.str(2)};
}
void Limits::take(const std::string& caller, const std::string& path, Number now) {
  if (now >= cleanup) {
    std::erase_if(requests, [now](const auto& item) { return item.second.back() <= now - minute; });
    cleanup = now + minute;
  }
  std::string group = "read";
  size_t cap = 120;
  if (path == "/v1/auth/google" || path == "/v1/auth/apple") {
    group = "auth";
    cap = 10;
  } else if (path == "/v1/daily/submit") {
    group = "submit";
    cap = 10;
  } else if (path.starts_with("/v1/ranked/")) {
    group = "ranked";
    cap = 20;
  } else if (path.starts_with("/v1/sync")) {
    group = "sync";
    cap = 60;
  }
  auto& times = requests[group + ":" + caller];
  while (!times.empty() && times.front() <= now - minute) times.pop_front();
  require(times.size() < cap, 429, "rate limit");
  times.push_back(now);
}
}  // namespace online
