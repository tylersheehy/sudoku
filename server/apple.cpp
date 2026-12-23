#include "apple.hpp"
#include <algorithm>
#include <array>
#include <memory>
#ifdef _WIN32
#include <windows.h>

#include <bcrypt.h>
#else
#include <httplib.h>
#include <openssl/bn.h>
#include <openssl/core_names.h>
#include <openssl/evp.h>
#include <openssl/param_build.h>
#include <openssl/sha.h>
#endif
namespace online {
namespace {
constexpr Number kKeyRefresh = 10 * minute;  // ask Apple for new keys at most this often
constexpr std::string_view kIssuer = "https://appleid.apple.com";

bool plain(const std::string& text, size_t limit) {
  return !text.empty() && text.size() <= limit &&
         std::all_of(text.begin(), text.end(), [](char c) { return c > ' ' && c < 127; });
}

#ifndef _WIN32
template <auto Free>
struct Freer {
  template <class T>
  void operator()(T* p) const {
    Free(p);
  }
};
template <class T, auto Free>
using Owned = std::unique_ptr<T, Freer<Free>>;
const unsigned char* bytes(const std::string& s) { return reinterpret_cast<const unsigned char*>(s.data()); }

// Apple's current public keys. Throws a 503 if Apple can't be reached, so the player can try again.
Json fetch_keys() {
  httplib::SSLClient apple("appleid.apple.com");
  apple.set_connection_timeout(5);
  apple.set_read_timeout(5);
  apple.set_max_timeout(10'000);
  auto reply = apple.Get("/auth/keys");
  require(reply && reply->status == 200, 503, "Apple could not be reached");
  try {
    auto keys = Json::parse(reply->body).at("keys");
    require(keys.is_array(), 503, "Apple could not be reached");
    return keys;
  } catch (const Json::exception&) { throw Error{503, "Apple could not be reached"}; }
}
#endif
}  // namespace

std::string from_base64url(std::string_view text) {
  std::string out;
  uint32_t buffer = 0;
  int bits = 0;
  for (char c : text) {
    int v = c >= 'A' && c <= 'Z'   ? c - 'A'
            : c >= 'a' && c <= 'z' ? c - 'a' + 26
            : c >= '0' && c <= '9' ? c - '0' + 52
            : c == '-'             ? 62
            : c == '_'             ? 63
                                   : -1;
    require(v >= 0, 401, "invalid token");
    buffer = buffer << 6 | uint32_t(v);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += char(buffer >> bits & 255);
    }
  }
  require(bits < 6 && (buffer & ((1u << bits) - 1)) == 0, 401, "invalid token");  // no stray characters or bits
  return out;
}

std::string sha256_hex(const std::string& text) {
  std::array<uint8_t, 32> digest{};
#ifdef _WIN32
  auto* data = reinterpret_cast<PUCHAR>(const_cast<char*>(text.data()));
  require(BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0, data, ULONG(text.size()), digest.data(), 32) == 0, 500,
          "hashing error");
#else
  SHA256(bytes(text), text.size(), digest.data());
#endif
  return hex(digest);
}

bool verify_rs256(const std::string& data, const std::string& signature, const std::string& modulus,
                  const std::string& exponent) {
#ifdef _WIN32
  (void)data, (void)signature, (void)modulus, (void)exponent;
  return false;  // Sign in with Apple runs on the Linux server only
#else
  const auto n = from_base64url(modulus), e = from_base64url(exponent);
  if (n.size() < 256 || n.size() > 512 || e.empty() || e.size() > 8 || signature.size() != n.size()) return false;
  using Big = Owned<BIGNUM, BN_free>;
  const Big big_n(BN_bin2bn(bytes(n), int(n.size()), nullptr)), big_e(BN_bin2bn(bytes(e), int(e.size()), nullptr));
  const Owned<OSSL_PARAM_BLD, OSSL_PARAM_BLD_free> build(OSSL_PARAM_BLD_new());
  if (!big_n || !big_e || !build || !OSSL_PARAM_BLD_push_BN(build.get(), OSSL_PKEY_PARAM_RSA_N, big_n.get()) ||
      !OSSL_PARAM_BLD_push_BN(build.get(), OSSL_PKEY_PARAM_RSA_E, big_e.get()))
    return false;
  const Owned<OSSL_PARAM, OSSL_PARAM_free> params(OSSL_PARAM_BLD_to_param(build.get()));
  const Owned<EVP_PKEY_CTX, EVP_PKEY_CTX_free> maker(EVP_PKEY_CTX_new_from_name(nullptr, "RSA", nullptr));
  EVP_PKEY* raw = nullptr;
  if (!params || !maker || EVP_PKEY_fromdata_init(maker.get()) != 1 ||
      EVP_PKEY_fromdata(maker.get(), &raw, EVP_PKEY_PUBLIC_KEY, params.get()) != 1)
    return false;
  const Owned<EVP_PKEY, EVP_PKEY_free> key(raw);
  const Owned<EVP_MD_CTX, EVP_MD_CTX_free> check(EVP_MD_CTX_new());
  return check && EVP_DigestVerifyInit(check.get(), nullptr, EVP_sha256(), nullptr, key.get()) == 1 &&
         EVP_DigestVerify(check.get(), bytes(signature), signature.size(), bytes(data), data.size()) == 1;
#endif
}

std::optional<Identity> read_apple_claims(const Json& claims, const std::string& audience, const std::string& nonce,
                                          Number now) {
  try {
    if (audience.empty() || !plain(nonce, 256) || claims.at("iss").get<std::string>() != kIssuer) return {};
    if (claims.at("aud").get<std::string>() != audience) return {};
    if (claims.at("nonce").get<std::string>() != sha256_hex(nonce)) return {};  // the app sends Apple the hash
    const auto expires = claims.at("exp").get<Number>(), issued = claims.at("iat").get<Number>();
    if (expires <= now / 1000 || issued > now / 1000 + 120 || expires - issued > 86400) return {};
    auto subject = claims.at("sub").get<std::string>();
    if (subject.empty() || subject.size() > 255) return {};
    return Identity{std::move(subject), audience, expires * 1000, true};
  } catch (const Json::exception&) { return {}; }
}

std::optional<Identity> Apple::verify(const std::string& token, const std::string& nonce) {
  if (!plain(token, 8192) || std::ranges::count(token, '.') != 2) return {};
  const auto first = token.find('.'), second = token.rfind('.');
  Json header, claims;
  try {
    header = Json::parse(from_base64url(std::string_view(token).substr(0, first)));
    claims = Json::parse(from_base64url(std::string_view(token).substr(first + 1, second - first - 1)));
    if (header.at("alg") != "RS256" || !header.at("kid").is_string()) return {};
  } catch (const Json::exception&) { return {}; }
  const auto signature = from_base64url(std::string_view(token).substr(second + 1));
  const auto kid = header.at("kid").get<std::string>();
  Json key;
  {
    const std::scoped_lock guard(lock);
    auto find = [&] {
      auto match = std::ranges::find_if(keys, [&](const Json& k) { return k.value("kid", "") == kid; });
      return match == keys.end() ? Json() : *match;
    };
    key = find();
    // A key we haven't seen may be one Apple has just added.
    if (key.is_null() && asks_apple && (fetched == 0 || clock() - fetched >= kKeyRefresh)) {
#ifdef _WIN32
      throw Error{503, "Apple sign-in unavailable"};
#else
      keys = fetch_keys();
      fetched = clock();
      key = find();
#endif
    }
  }
  if (!key.is_object() || key.value("kty", "") != "RSA") return {};
  try {
    if (!verify_rs256(token.substr(0, second), signature, key.at("n").get<std::string>(),
                      key.at("e").get<std::string>()))
      return {};
  } catch (const Json::exception&) { return {}; }
  return read_apple_claims(claims, audience, nonce, clock());
}
}  // namespace online
