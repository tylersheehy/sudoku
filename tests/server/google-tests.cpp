// Reading Google's answers, without contacting Google.
#include <doctest.h>
#include "google.hpp"
using namespace online;
namespace {
std::optional<Identity> read(const Json& changes) {
  Json info{{"aud", "app"}, {"azp", "app"}, {"sub", "42"}, {"scope", "openid"}, {"expires_in", "3599"}};
  info.merge_patch(changes);  // null removes a field
  return read_token_info(info.dump(), {"app", "iphone"}, 1000);
}
}  // namespace
TEST_CASE("A token issued to this game is accepted") {
  auto id = read(Json::object()).value_or(Identity{});
  CHECK(id.subject == "42");
  CHECK(id.audience == "app");
  CHECK(id.expires == 3'600'000);
  CHECK(read({{"azp", nullptr}}));
  CHECK(read({{"expires_in", 10}}));
  CHECK(read({{"scope", "email openid"}}));
  // The iPhone app's client ID is accepted too, so both apps reach the same account.
  auto phone = read({{"aud", "iphone"}, {"azp", "iphone"}}).value_or(Identity{});
  CHECK(phone.subject == "42");
  CHECK(phone.audience == "iphone");
  CHECK_FALSE(phone.apple);
}
TEST_CASE("Any other answer from Google is refused") {
  for (const auto& changes : std::vector<Json>{{{"aud", "other"}},
                                               {{"aud", nullptr}},
                                               {{"azp", "other"}},
                                               {{"aud", "iphone"}},
                                               {{"aud", ""}, {"azp", nullptr}},
                                               {{"azp", 5}},
                                               {{"sub", ""}},
                                               {{"sub", nullptr}},
                                               {{"sub", 42}},
                                               {{"sub", std::string(256, '1')}},
                                               {{"scope", "email"}},
                                               {{"scope", "openid2"}},
                                               {{"scope", nullptr}},
                                               {{"expires_in", "0"}},
                                               {{"expires_in", "-5"}},
                                               {{"expires_in", "soon"}},
                                               {{"expires_in", nullptr}},
                                               {{"expires_in", "9999999999999"}}}) {
    CAPTURE(changes.dump());
    CHECK_FALSE(read(changes));
  }
  for (const auto* body : {"", "[]", "null", "not json", "{}"}) CHECK_FALSE(read_token_info(body, {"app"}, 0));
  CHECK_FALSE(read_token_info(R"({"aud":"","sub":"1","scope":"openid","expires_in":"5"})", {""}, 0));
  CHECK_FALSE(read_token_info(R"({"aud":"app","sub":"1","scope":"openid","expires_in":"5"})", {}, 0));
}
TEST_CASE("Text that can't be a token is refused without asking Google") {
  Google google({"app"}, [] { return Number{0}; });
  for (const auto& token :
       {std::string(), std::string("a b"), std::string("a\r\nX: y"), std::string("\xc3\xa9"), std::string(4097, 'a')})
    CHECK_FALSE(google.verify(token));
}
