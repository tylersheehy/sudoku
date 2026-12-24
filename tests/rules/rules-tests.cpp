#define DOCTEST_CONFIG_IMPLEMENT_WITH_MAIN
#include <doctest.h>
#include <array>
#include <cstring>
#include <string>
#include "rules-api.h"
#include "rules.hpp"
#include "sudoku.hpp"

namespace {
std::string api_str(int32_t (*fn)(int32_t, uint8_t*, uint32_t), int32_t arg) {
  std::array<uint8_t, 512> buf{};
  const int32_t n = fn(arg, buf.data(), uint32_t(buf.size()));
  REQUIRE(n >= 0);
  return std::string(reinterpret_cast<const char*>(buf.data()), size_t(n));
}
}  // namespace

TEST_CASE("dates and streaks match the extension") {
  // 21 December 2026 is a Monday.
  std::array<int, 7> expected{0, 0, 1, 1, 2, 3, 4};
  for (int i = 0; i < 7; i++) CHECK(rules::daily_level(20261221 + i) == expected[size_t(i)]);

  CHECK(rules::day_before(20270101) == 20261231);
  CHECK(rules::day_before(20280301) == 20280229);
  CHECK(rules::day_number(1'798'761'599'000LL) == 20261231);
  CHECK(rules::day_number(1'798'761'600'000LL) == 20270101);

  const std::array<int, 7> week{20261221, 20261222, 20261223, 20261224, 20261225, 20261226, 20261227};
  CHECK(rules::week_of(20261224) == week);
  CHECK(rules::week_of(20261227) == week);
  CHECK(rules::until_next_text((86'400 - 5 * 3600 - 60) * 1000LL) == "5 h 1 min");

  const rules::Streak first = rules::streak_add({}, 20261231);
  CHECK(first.day == 20261231);
  CHECK(first.count == 1);
  CHECK(first.best == 1);
  const rules::Streak second = rules::streak_add(first, 20270101);
  CHECK(second.count == 2);
  CHECK(second.best == 2);
  CHECK(rules::streak_add(second, 20270101).count == 2);
  CHECK(rules::streak_current(second, 20270102) == 2);
  CHECK(rules::streak_current(second, 20270103) == 0);
  const rules::Streak reset = rules::streak_add(second, 20270103);
  CHECK(reset.count == 1);
  CHECK(reset.best == 2);
}

TEST_CASE("levels, scores and statistics") {
  CHECK(rules::level_from_key("hard") == 2);
  CHECK(rules::level_from_key("unknown") == -1);
  CHECK(rules::level_total(1, 333) == 500);
  CHECK(rules::level_multiplier_text(1) ==
        "\xC3\x97"
        "1.5");
  CHECK(rules::level_multiplier_text(2) ==
        "\xC3\x97"
        "2");
  CHECK(rules::format_time(75) == "01:15");
  CHECK(rules::format_time(3725) == "1:02:05");
  CHECK(rules::format_int(1234567) == "1,234,567");

  std::vector<rules::ScoreEntry> scores;
  CHECK(rules::add_score(scores, {"a", 500, 2, 90, 0, 0, ""}) == 1);
  CHECK(rules::add_score(scores, {"b", 500, 2, 80, 0, 0, ""}) == 1);
  CHECK(rules::add_score(scores, {"c", 500, 2, 95, 0, 0, ""}) == 3);
  for (int i = 0; i < 49; i++) rules::add_score(scores, {"x" + std::to_string(i), 1000 + i, 2, 60, 0, 0, ""});
  CHECK(rules::add_score(scores, {"low", 1, 2, 60, 0, 0, ""}) == 0);
  CHECK(scores.size() == size_t(rules::kMaxScores));

  std::array<rules::LevelStats, rules::kLevelCount> stats{};
  rules::stats_add_start(stats, 2);
  rules::stats_add_win(stats, {"a", 300, 2, 90, 1, 0, ""});
  rules::stats_add_win(stats, {"b", 200, 2, 60, 0, 0, ""});
  const auto sum = rules::stats_summary(stats, 0x3Fu);
  CHECK(sum.started == 2);
  CHECK(sum.solved == 2);
  CHECK(sum.perfect == 1);
  CHECK(sum.best == 300);
  CHECK(sum.fastest == 60);
  CHECK(sum.average == 75);
  CHECK(sum.missing_starts);
}

TEST_CASE("ranks, placements and decay wording") {
  CHECK(rules::rank_of(0).name == "Bronze I");
  const auto g2 = rules::rank_of(760);
  CHECK(g2.name == "Gold II");
  CHECK(g2.into == 60);
  CHECK(g2.next == "Gold III");
  CHECK(rules::rank_of(1199).name == "Emerald III");
  CHECK(rules::rank_of(1200).name == "Diamond I");
  const auto l3 = rules::rank_of(2640);
  CHECK(l3.name == "Legend III");
  CHECK(l3.into == 100);
  CHECK(l3.next.empty());

  CHECK(rules::points_to_next(760) == "40 points to Gold III");
  CHECK(rules::points_to_next(799) == "1 point to Gold III");
  CHECK(rules::placement_progress({true, 4, 1}) == "game 2 of 5");
  CHECK(rules::placement_progress({true, 1, 4}) == "1 game to go");

  rules::RankedPlayerInfo p;
  p.points = 900;
  p.placement = {true, 3, 2};
  CHECK(rules::placement_stakes(p) == "One more loss moves you down a rank.");

  p.points = 1300;
  p.placement.active = false;
  p.decay = {true, 10 * rules::kDayMs, 0};
  CHECK(rules::decay_text(p, true, 0).empty());
  CHECK(rules::decay_text(p, false, 7 * rules::kDayMs) == "Finish a ranked game within 3 days to keep your points.");

  p.points = 1250;
  p.decay = {true, 0, 20};
  CHECK(rules::decay_text(p, false, rules::kDayMs) ==
        "You lost 20 points by not playing. Finish a ranked game to stop losing 10 a day.");

  rules::RankedResultInfo res;
  res.won = true;
  res.before = 1100;
  res.change = 99;
  res.was_placement = true;
  res.player.points = 1199;
  CHECK(rules::rank_news_text(res) == "Placed in Emerald III");
  CHECK(rules::rank_change_text(res) == "+99 points");
  CHECK(rules::rank_after_text(res) == "Emerald III is the highest rank a placement can reach.");
}

TEST_CASE("hints, solved messages and lesson explanations") {
  CHECK(rules::hint_text(10, 4, 0, 255) == "Naked single: 4 is the only digit that fits in row 2, column 2.");
  CHECK(rules::hint_text(80, 7, 1, 26) == "Hidden single: in box 9, 7 fits only in row 9, column 9.");
  CHECK(rules::hint_text(0, 1, 7, 255) ==
        "1 goes in row 1, column 1. The hardest technique needed to find it: X-Wing.");
  CHECK(rules::hint_text(0, 1, 255, 255).empty());

  CHECK(rules::solved_text(2, 250, 75, 1, 3, 0, 2, 0, rules::BoldStyle::kMarkdown) ==
        "Solved in 01:15 with 1 mistake. Score: 500. That is #2 on your high scores.");
  CHECK(rules::solved_text(2, 250, 75, 1, 3, 0, 2, 0, rules::BoldStyle::kHtml) ==
        "Solved in <b>01:15</b> with 1 mistake. Score: <b>500</b>. That is #2 on your high scores.");

  // Pointing pair example (same as LessonTests.explanationsMatchTheExtension)
  rules::LessonPattern pointing;
  pointing.type = 2;
  pointing.digit = 6;
  pointing.unit = 21;
  pointing.cells = {27, 29};
  std::array<uint16_t, 81> cand{};
  std::array<rules::LessonElim, 1> elims{{{33, 6}}};
  const auto md = rules::describe_lesson(pointing, cand, elims, -1, 0, rules::BoldStyle::kMarkdown);
  CHECK(md.pattern == "In **box 4**, every candidate for **6** is in **row 4**: r4c1 and r4c3.");
  CHECK(md.result ==
        "The 6 of that box has to be in row 4, so no other cell of row 4 can be 6. You can remove **6** from "
        "**r4c7**.");
  const auto html = rules::describe_lesson(pointing, cand, elims, -1, 0, rules::BoldStyle::kHtml);
  CHECK(html.pattern == "In <b>box 4</b>, every candidate for <b>6</b> is in <b>row 4</b>: r4c1 and r4c3.");
}

TEST_CASE("save header reading and sync conflict decisions") {
  const sudoku::Puzzle p = sudoku::generate_daily_puzzle(20261224, 0);
  sudoku::Game g;
  g.clues = p.clues;
  g.solution = p.solution;
  g.values = p.clues;
  g.difficulty = 0;
  g.day = 20261224;
  g.flags = sudoku::kDaily;
  g.started_ms = 1'798'100'000'000ULL;
  g.last_event_ms = 1'798'100'015'000ULL;
  const auto saved = sudoku::export_game(g);

  const auto meta = rules::read_save_meta(saved);
  REQUIRE(meta.valid);
  CHECK(meta.level == 0);
  CHECK(meta.day == 20261224);
  CHECK(meta.status == 0);
  CHECK(!meta.touched);
  CHECK(rules::save_seconds(meta, 1'798'100'030'000LL) == 30);

  auto bad = saved;
  bad[4] = 2;
  CHECK(!rules::read_save_meta(bad).valid);

  // Sync decision: first time on a device takes cloud progress.
  rules::SyncSlotInput in;
  in.is_progress = true;
  in.has_cloud = true;
  in.cloud_revision = 1;
  in.local_edited_ms = 5000;
  in.cloud_edited_ms = 1000;
  CHECK(rules::choose_sync_copy(in) == rules::SyncKeep::kCloud);

  // Sync decision: newer local daily day wins over older cloud day.
  rules::SyncSlotInput daily;
  daily.is_daily = true;
  daily.has_known = true;
  daily.known_revision = 1;
  daily.known_edited_ms = 100;
  daily.local_edited_ms = 200;
  daily.local_day = 20261224;
  daily.has_cloud = true;
  daily.cloud_revision = 2;
  daily.cloud_edited_ms = 300;
  daily.cloud_day = 20261223;
  CHECK(rules::choose_sync_copy(daily) == rules::SyncKeep::kLocal);
}

TEST_CASE("C API exports work cleanly") {
  CHECK(rules_level_total(1, 333) == 500);
  CHECK(rules_level_total(99, 100) == -1);
  CHECK(api_str(rules_format_time, 75) == "01:15");
  CHECK(api_str(rules_rank_name, 760) == "Gold II");
  CHECK(api_str(rules_points_to_next, 760) == "40 points to Gold III");
  CHECK(rules_day_before(20270101) == 20261231);
  CHECK(rules_daily_level(20261221) == 0);
  std::array<int32_t, 4> rank_out{};
  CHECK(rules_rank_of(760, rank_out.data()) == 0);
  CHECK(rank_out[0] == 2);
  CHECK(rank_out[1] == 1);
  CHECK(rank_out[2] == 60);
  CHECK(rank_out[3] == 1);

  std::array<uint8_t, 256> short_buf{};
  const auto mult_n = rules_level_multiplier_text(1, short_buf.data(), uint32_t(short_buf.size()));
  REQUIRE(mult_n > 0);
  CHECK(std::string(reinterpret_cast<const char*>(short_buf.data()), size_t(mult_n)) ==
        "\xC3\x97"
        "1.5");
  const std::string_view word = "mistake";
  const auto cw_n = rules_count_word(1, reinterpret_cast<const uint8_t*>(word.data()), uint32_t(word.size()),
                                     short_buf.data(), uint32_t(short_buf.size()));
  REQUIRE(cw_n > 0);
  CHECK(std::string(reinterpret_cast<const char*>(short_buf.data()), size_t(cw_n)) == "1 mistake");
  const auto sp_n = rules_signed_points(-15, short_buf.data(), uint32_t(short_buf.size()));
  REQUIRE(sp_n > 0);
  CHECK(std::string(reinterpret_cast<const char*>(short_buf.data()), size_t(sp_n)) ==
        "\xE2\x88\x92"
        "15");
  const auto gu_n = rules_gave_up_text(short_buf.data(), uint32_t(short_buf.size()));
  CHECK(gu_n > 0);
}

TEST_CASE("completion waves, spoiler-free share cards and challenge codes") {
  const sudoku::Puzzle p = sudoku::generate_daily_puzzle(20261224, 0);
  // Completion wave: finish row 0, col 0, box 0 and a digit by placing the last missing cell.
  auto before = p.solution;
  before[0] = 0;
  const uint64_t mask = rules::completed_units(before, p.solution, p.solution);
  CHECK((mask & (uint64_t{1} << 0)) != 0);                     // row 0
  CHECK((mask & (uint64_t{1} << 9)) != 0);                     // col 0
  CHECK((mask & (uint64_t{1} << 18)) != 0);                    // box 0
  CHECK((mask & (uint64_t{1} << (26 + p.solution[0]))) != 0);  // digit
  CHECK(rules_completed_houses(before.data(), p.solution.data(), p.solution.data()) ==
        static_cast<uint32_t>(mask & 0x07FFFFFFULL));
  CHECK(rules_completed_digits(before.data(), p.solution.data(), p.solution.data()) ==
        static_cast<uint32_t>((mask >> 27) & 0x1FFULL));
  CHECK(rules_completed_houses(p.solution.data(), p.solution.data(), p.solution.data()) == 0);

  // Daily share card: contains date, level, time, streak, and 3x3 box grid with zero digits from solution.
  std::array<uint8_t, 81> hinted{};
  hinted[0] = p.clues[0] == 0 ? 1 : 0;
  const auto daily_card = rules::daily_share_card(20261224, 1, 145, 0, 1, 4, p.clues, hinted);
  CHECK(daily_card.find("Sudoku for Fun") != std::string::npos);
  CHECK(daily_card.find("2026-12-24") != std::string::npos);
  CHECK(daily_card.find("Medium") != std::string::npos);
  CHECK(daily_card.find("02:25") != std::string::npos);
  CHECK(daily_card.find("4-day streak") != std::string::npos);
  CHECK(daily_card.find("\xF0\x9F\x9F\xA6") != std::string::npos);  // blue box

  // Ranked share card: contains division, delta, level, time, streak and progress bar.
  const auto ranked_card = rules::ranked_share_card(760, 35, 2, 180, 3, true, true);
  CHECK(ranked_card.find("Gold II") != std::string::npos);
  CHECK(ranked_card.find("+35 pts") != std::string::npos);
  CHECK(ranked_card.find("Promoted!") != std::string::npos);
  CHECK(ranked_card.find("3 win streak") != std::string::npos);
  CHECK(ranked_card.find("60/100") != std::string::npos);

  // Challenge code round-trip + unique-solution decode + tamper rejection.
  const auto code = rules::encode_challenge(0, p.clues, 192);
  REQUIRE(!code.empty());
  const auto decoded = rules::decode_challenge(code);
  REQUIRE(decoded.valid);
  CHECK(decoded.level == 0);
  CHECK(decoded.target_seconds == 192);
  CHECK(decoded.clues == p.clues);
  CHECK(decoded.solution == p.solution);

  // Flip a character -> CRC must reject.
  std::string tampered = code;
  tampered[tampered.size() / 2] = tampered[tampered.size() / 2] == 'A' ? 'B' : 'A';
  CHECK(!rules::decode_challenge(tampered).valid);
  CHECK(!rules::decode_challenge("not-a-code").valid);

  // C ABI challenge round-trip.
  std::array<uint8_t, 128> c_code{};
  const int32_t code_len = rules_encode_challenge(0, p.clues.data(), 192, c_code.data(), uint32_t(c_code.size()));
  REQUIRE(code_len > 0);
  std::array<uint8_t, 81> out_clues{}, out_sol{};
  std::array<int32_t, 2> out_meta{};
  CHECK(rules_decode_challenge(c_code.data(), uint32_t(code_len), out_clues.data(), out_sol.data(), out_meta.data()) ==
        0);
  CHECK(out_clues == p.clues);
  CHECK(out_sol == p.solution);
  CHECK(out_meta[0] == 0);
  CHECK(out_meta[1] == 192);
}
