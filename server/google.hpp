#pragma once
#include "access.hpp"
namespace online {
// Reads Google's answer about a token. Empty unless the token was issued to one of our own client IDs.
std::optional<Identity> read_token_info(const std::string& body, const std::vector<std::string>& clients, Number now);

// Asks Google who a token belongs to. Throws a 503 if Google can't be reached, so the player can try again.
class Google final : public GoogleVerifier {
  std::vector<std::string> clients;
  std::function<Number()> clock;

 public:
  Google(std::vector<std::string> client_ids, std::function<Number()> now)
      : clients(std::move(client_ids)), clock(std::move(now)) {}
  std::optional<Identity> verify(const std::string& token) override;
};
}  // namespace online
