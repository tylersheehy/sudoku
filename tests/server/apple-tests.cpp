// Checking Sign in with Apple tokens, without contacting Apple. The key below was made for these tests only.
#include <doctest.h>
#include "apple.hpp"
using namespace online;
namespace {
constexpr Number kNow = 2'000'000'300'000;  // between the token's iat and exp
const std::string kModulus =
    "0SgNW26O8PVg_S-bGl_3mipxv1AEaE2Hvnm0sbvZ5vDdxrJbhS2MdkSh2IqppNm9i1xq3P1OFSq2oLlaAbdfm0knEkvhaJCj2KXz"
    "LOhUVJ52QYeiyxT-qE7eCfZxhI-y0hLu5cnbeJtYeHQegVBetk1yjwuvP5WCa9WkN0j4HUmCwczkGgBgFSigUwi1pKGaUkmEBgkQ"
    "DAFjU6DDF56wTPfOzVGJd_baAge7wxz8YXsQbRUgh-CVNB1acYN2FA1wmZ6hqqKbDSK2g3LOEgb29gvOO1b5DGip6sRuqIMqC9RB"
    "2-qkusbFKXRTvMq_wGVINVNcEH3LdWo7ywnMlDisNQ";
const std::string kToken =
    "eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3Qta2V5In0.eyJpc3MiOiJodHRwczovL2FwcGxlaWQuYXBwbGUuY29tIiwiYXVkIjoi"
    "Y29tLmV4YW1wbGUuc3Vkb2t1IiwiZXhwIjoyMDAwMDAwNjAwLCJpYXQiOjIwMDAwMDAwMDAsInN1YiI6IjAwMTIzNC5hcHBsZS51"
    "c2VyIiwibm9uY2UiOiIyYzVkMTA3OTM4MDUzYTIyNzVmMDIyYzE1M2M5YTcxZjY1ZWUwNzc1NGI4YmNhNTQzZWU5N2EwYzNjYzY2"
    "OTkwIn0.XbPhjd3ULs9HeY4Q12jKS6IQ-GLxoSSyi6nZVGRGPqTZDZrQOBvQ_U0k8YePcK7CpSWxgFMNlnbT_IUK9rxFwu1mU4eg"
    "O00hUmL7GK06un1EvbrK6QWUgOdfyjP5MGvNECt4TuHhfQNe2ELb0T1yNtu9AYViOOP6eY5id4ErDJ5TYNrcOx80jhbdgKOou6n3"
    "lSxSKk5Esdv6c9NVSg6Wc3R44B_TDuMqISatTbCyH1hKcXGf822nNWeUTEO_UzEh-HOZH6KpObSxs1Ezfo5dFEjEOcFRGSfTVDwc"
    "CRQbpNLKLFmMSXgz-qJuzmxT6PwLsXjpQZ5atEMhKxG4sle50g";
Json claims(const Json& changes = Json::object()) {
  Json c{
      {"iss", "https://appleid.apple.com"}, {"aud", "com.example.sudoku"},     {"exp", 2000000600}, {"iat", 2000000000},
      {"sub", "001234.apple.user"},         {"nonce", sha256_hex("raw-nonce")}};
  c.merge_patch(changes);  // null removes a field
  return c;
}
}  // namespace
TEST_CASE("Base64url and SHA-256 helpers") {
  CHECK(from_base64url("") == "");
  CHECK(from_base64url("TWFu") == "Man");
  CHECK(from_base64url("TWE") == "Ma");
  CHECK(from_base64url("TQ") == "M");
  CHECK(from_base64url("-_8") == "\xfb\xff");
  for (const auto* bad : {"T", "TWFu=", "TW+u", "TW/u", "TR"}) CHECK_THROWS_AS(from_base64url(bad), Error);
  CHECK(sha256_hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
}
TEST_CASE("Claims issued by Apple to this app are accepted") {
  auto id = read_apple_claims(claims(), "com.example.sudoku", "raw-nonce", kNow).value_or(Identity{});
  CHECK(id.subject == "001234.apple.user");
  CHECK(id.audience == "com.example.sudoku");
  CHECK(id.expires == 2'000'000'600'000);
  CHECK(id.apple);
}
TEST_CASE("Any other claims are refused") {
  for (const auto& changes : std::vector<Json>{{{"iss", "https://example.com"}},
                                               {{"iss", nullptr}},
                                               {{"aud", "other"}},
                                               {{"aud", nullptr}},
                                               {{"nonce", sha256_hex("other")}},
                                               {{"nonce", nullptr}},
                                               {{"exp", 2000000300}},
                                               {{"exp", "2000000600"}},
                                               {{"iat", 2000000500}},
                                               {{"iat", 1000000000}},
                                               {{"sub", ""}},
                                               {{"sub", nullptr}},
                                               {{"sub", 5}},
                                               {{"sub", std::string(256, '1')}}}) {
    CAPTURE(changes.dump());
    CHECK_FALSE(read_apple_claims(claims(changes), "com.example.sudoku", "raw-nonce", kNow));
  }
  CHECK_FALSE(read_apple_claims(claims(), "", "raw-nonce", kNow));
  CHECK_FALSE(read_apple_claims(claims(), "com.example.sudoku", "", kNow));
  CHECK_FALSE(read_apple_claims(claims(), "com.example.sudoku", "other", kNow));
  CHECK_FALSE(read_apple_claims(Json::array(), "com.example.sudoku", "raw-nonce", kNow));
}
#ifndef _WIN32  // Sign in with Apple runs on the Linux server only
TEST_CASE("A token signed with Apple's key is accepted, and nothing else") {
  Apple apple("com.example.sudoku", [] { return kNow; });
  apple.use_keys(
      Json::array({{{"kty", "RSA"}, {"kid", "test-key"}, {"alg", "RS256"}, {"n", kModulus}, {"e", "AQAB"}}}));
  auto id = apple.verify(kToken, "raw-nonce").value_or(Identity{});
  CHECK(id.subject == "001234.apple.user");
  CHECK(id.apple);
  CHECK_FALSE(apple.verify(kToken, "other-nonce"));
  // A changed claim or signature breaks the signature.
  auto tampered = kToken;
  tampered[tampered.find('.') + 5] ^= 1;
  CHECK_FALSE(apple.verify(tampered, "raw-nonce"));
  auto resigned = kToken.substr(0, kToken.rfind('.') + 1) + std::string(342, 'A');
  CHECK_FALSE(apple.verify(resigned, "raw-nonce"));
  for (const auto& bad : {std::string(), std::string("a.b"), std::string("a b.c.d"), std::string(8193, 'a')})
    CHECK_FALSE(apple.verify(bad, "raw-nonce"));
  // A key Apple doesn't list, or one for the wrong app, is refused.
  Apple other("com.example.other", [] { return kNow; });
  other.use_keys(Json::array({{{"kty", "RSA"}, {"kid", "test-key"}, {"n", kModulus}, {"e", "AQAB"}}}));
  CHECK_FALSE(other.verify(kToken, "raw-nonce"));
  Apple unknown("com.example.sudoku", [] { return kNow; });
  unknown.use_keys(Json::array({{{"kty", "RSA"}, {"kid", "rotated"}, {"n", kModulus}, {"e", "AQAB"}}}));
  CHECK_FALSE(unknown.verify(kToken, "raw-nonce"));
}
#endif
