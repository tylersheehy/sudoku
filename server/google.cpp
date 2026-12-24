#include "google.hpp"
#include <algorithm>
#include <sstream>
#ifdef _WIN32
#include <windows.h>
#include <winhttp.h>
#include <memory>
#else
#include <httplib.h>
#endif
namespace online {
namespace {
struct Answer {
  int status = 0;  // 0: Google couldn't be reached
  std::string body;
};
// Both versions check Google's certificate, and give up after a few seconds.
#ifdef _WIN32
struct Close {
  void operator()(void* handle) const { WinHttpCloseHandle(handle); }
};
using Handle = std::unique_ptr<void, Close>;
Answer ask(const std::string& token) {
  const Handle session(WinHttpOpen(L"sudoku-server", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0));
  if (!session || !WinHttpSetTimeouts(session.get(), 5000, 5000, 5000, 5000)) return {};
  const Handle site(WinHttpConnect(session.get(), L"oauth2.googleapis.com", INTERNET_DEFAULT_HTTPS_PORT, 0));
  if (!site) return {};
  const Handle request(
      WinHttpOpenRequest(site.get(), L"POST", L"/tokeninfo", nullptr, nullptr, nullptr, WINHTTP_FLAG_SECURE));
  if (!request) return {};
  DWORD never = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
  if (!WinHttpSetOption(request.get(), WINHTTP_OPTION_REDIRECT_POLICY, &never, sizeof never)) return {};
  // The token is plain ASCII, so widening each character is enough.
  const auto headers = L"Content-Type: application/x-www-form-urlencoded\r\nAuthorization: Bearer " +
                       std::wstring(token.begin(), token.end());
  if (!WinHttpSendRequest(request.get(), headers.c_str(), static_cast<DWORD>(-1), nullptr, 0, 0, 0) ||
      !WinHttpReceiveResponse(request.get(), nullptr))
    return {};
  DWORD status = 0;
  DWORD size = sizeof status;
  if (!WinHttpQueryHeaders(request.get(), WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &status,
                           &size, nullptr))
    return {};
  Answer answer{static_cast<int>(status), {}};
  std::array<char, 4096> part{};
  DWORD read = 0;
  do {
    if (!WinHttpReadData(request.get(), part.data(), static_cast<DWORD>(part.size()), &read)) return {};
    answer.body.append(part.data(), read);
  } while (read > 0 && answer.body.size() < 65536);
  return answer;
}
#else
Answer ask(const std::string& token) {
  httplib::SSLClient google("oauth2.googleapis.com");
  google.set_connection_timeout(5);
  google.set_read_timeout(5);
  google.set_write_timeout(5);
  google.set_max_timeout(10'000);
  auto reply =
      google.Post("/tokeninfo", {{"Authorization", "Bearer " + token}}, "", "application/x-www-form-urlencoded");
  if (!reply) return {};
  return {reply->status, reply->body};
}
#endif
}  // namespace

std::optional<Identity> read_token_info(const std::string& body, const std::vector<std::string>& clients, Number now) {
  try {
    auto info = Json::parse(body);
    auto audience = info.at("aud").get<std::string>();
    if (audience.empty() || std::ranges::find(clients, audience) == clients.end() ||
        info.value("azp", audience) != audience)
      return {};
    std::istringstream scopes(info.at("scope").get<std::string>());
    if (std::find(std::istream_iterator<std::string>(scopes), {}, "openid") == std::istream_iterator<std::string>())
      return {};
    // Google sends this number as text.
    const auto& left = info.at("expires_in");
    const auto seconds = left.is_string() ? decimal(left.get<std::string>()) : left.get<Number>();
    auto subject = info.at("sub").get<std::string>();
    if (subject.empty() || subject.size() > 255 || seconds <= 0 || seconds > 86400) return {};
    return Identity{std::move(subject), std::move(audience), now + seconds * 1000};
  } catch (const std::exception&) { return {}; }
}

std::optional<Identity> Google::verify(const std::string& token) {
  // Anything else could not be a token, and must not reach the request's headers.
  const bool plain = std::all_of(token.begin(), token.end(), [](char c) { return c > ' ' && c < 127; });
  if (token.empty() || token.size() > 4096 || !plain) return {};
  auto answer = ask(token);
  if (answer.status == 400 || answer.status == 401) return {};
  require(answer.status == 200, 503, "Google could not be reached");
  return read_token_info(answer.body, clients, clock());
}
}  // namespace online
