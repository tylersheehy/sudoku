#pragma once
#include <mutex>
#include "access.hpp"
namespace online {
// Sign in with Apple, for the iPhone app. Apple sends the app a signed identity token (a JSON Web Token); the server
// checks its signature against Apple's public keys, then reads who it is for.

// Base64url without padding, as used in tokens. Throws a 401 on anything else.
std::string from_base64url(std::string_view text);
// SHA-256 of the text, as lowercase hex.
std::string sha256_hex(const std::string& text);
// Whether `signature` is an RS256 signature of `data` by the RSA key with this base64url modulus and exponent.
bool verify_rs256(const std::string& data, const std::string& signature, const std::string& modulus,
                  const std::string& exponent);
// Reads a token's claims, once its signature has been checked. Empty unless Apple issued it to our app, for the nonce
// the app sent with the sign-in, and it hasn't expired.
std::optional<Identity> read_apple_claims(const Json& claims, const std::string& audience, const std::string& nonce,
                                          Number now);

class Apple final : public AppleVerifier {
  std::string audience;
  std::function<Number()> clock;
  std::mutex lock;  // for the keys, which change when Apple rotates them
  Json keys = Json::array();
  Number fetched = 0;
  bool asks_apple = true;

 public:
  Apple(std::string bundle_id, std::function<Number()> now) : audience(std::move(bundle_id)), clock(std::move(now)) {}
  std::optional<Identity> verify(const std::string& token, const std::string& nonce) override;
  // For tests: use these keys and never ask Apple.
  void use_keys(Json fixed) {
    keys = std::move(fixed);
    asks_apple = false;
  }
};
}  // namespace online
