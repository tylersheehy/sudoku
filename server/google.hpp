#pragma once
#include "access.hpp"
namespace online {
// Reads Google's answer about a token. Empty unless the token was issued to our own client ID.
std::optional<Identity> read_token_info(const std::string& body, const std::string& client, Number now);

// Asks Google who a token belongs to. Throws a 503 if Google can't be reached, so the player can try again.
class Google final : public GoogleVerifier {
  std::string client;
  std::function<Number()> clock;

 public:
  Google(std::string client_id, std::function<Number()> now) : client(std::move(client_id)), clock(std::move(now)) {}
  std::optional<Identity> verify(const std::string& token) override;
};
}  // namespace online
