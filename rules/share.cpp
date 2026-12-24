// Viral sharing, friend challenge codes (with unique-solution verification) and unit completion masks.
// Kept separate from engine/ so daily puzzle seeds and generator version never change.
#include <algorithm>
#include <array>
#include <bit>
#include <cstdint>
#include <string>
#include <string_view>
#include "rules.hpp"

namespace rules {
namespace {
constexpr std::string_view kBase62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
constexpr size_t kChallengeBytes = 46;  // 1 hdr + 2 target_s + 41 nibbles + 2 CRC-16

uint16_t crc16_ccitt(std::span<const uint8_t> data) {
  uint16_t crc = 0xFFFF;
  for (uint8_t byte : data) {
    crc ^= uint16_t(byte) << 8;
    for (int i = 0; i < 8; i++) crc = (crc & 0x8000) ? uint16_t((crc << 1) ^ 0x1021) : uint16_t(crc << 1);
  }
  return crc;
}

std::string encode_base62(std::span<const uint8_t, kChallengeBytes> bytes) {
  std::array<uint8_t, kChallengeBytes> buf{};
  std::copy(bytes.begin(), bytes.end(), buf.begin());
  std::string out;
  out.reserve(64);
  while (true) {
    uint32_t rem = 0;
    bool nonzero = false;
    for (uint8_t& b : buf) {
      const uint32_t cur = (rem << 8) | b;
      b = uint8_t(cur / 62);
      rem = cur % 62;
      if (b != 0) nonzero = true;
    }
    out.push_back(kBase62[rem]);
    if (!nonzero) break;
  }
  std::reverse(out.begin(), out.end());
  return out;
}

bool decode_base62(std::string_view text, std::array<uint8_t, kChallengeBytes>& out) {
  if (text.empty() || text.size() > 80) return false;
  out.fill(0);
  for (char ch : text) {
    const size_t val = kBase62.find(ch);
    if (val == std::string_view::npos) return false;
    uint32_t carry = uint32_t(val);
    for (size_t i = kChallengeBytes; i > 0; i--) {
      const uint32_t cur = uint32_t(out[i - 1]) * 62U + carry;
      out[i - 1] = uint8_t(cur & 0xFFU);
      carry = cur >> 8;
    }
    if (carry != 0) return false;
  }
  return true;
}

struct FastSolver {
  std::array<uint8_t, 81> grid{};
  std::array<uint16_t, 9> row_mask{}, col_mask{}, box_mask{};
  std::array<uint8_t, 81> first_solution{};
  int count = 0;

  static constexpr int box_of(int cell) { return ((cell / 9) / 3) * 3 + (cell % 9) / 3; }

  bool init(std::span<const uint8_t, 81> clues) {
    grid.fill(0);
    row_mask.fill(0);
    col_mask.fill(0);
    box_mask.fill(0);
    for (int i = 0; i < 81; i++) {
      const uint8_t d = clues[size_t(i)];
      if (d > 9) return false;
      if (d == 0) continue;
      const uint16_t bit = uint16_t(1U << (d - 1));
      const int r = i / 9, c = i % 9, b = box_of(i);
      if ((row_mask[size_t(r)] & bit) || (col_mask[size_t(c)] & bit) || (box_mask[size_t(b)] & bit)) return false;
      grid[size_t(i)] = d;
      row_mask[size_t(r)] |= bit;
      col_mask[size_t(c)] |= bit;
      box_mask[size_t(b)] |= bit;
    }
    return true;
  }

  void search() {
    if (count >= 2) return;
    int best = -1;
    uint16_t best_cands = 0;
    int best_len = 10;
    for (int i = 0; i < 81; i++) {
      if (grid[size_t(i)] != 0) continue;
      const int r = i / 9, c = i % 9, b = box_of(i);
      const uint16_t used = uint16_t(row_mask[size_t(r)] | col_mask[size_t(c)] | box_mask[size_t(b)]);
      const uint16_t cands = uint16_t((~used) & 0x1FFU);
      const int len = std::popcount(cands);
      if (len == 0) return;
      if (len < best_len) {
        best = i;
        best_cands = cands;
        best_len = len;
        if (len == 1) break;
      }
    }
    if (best < 0) {
      if (count == 0) first_solution = grid;
      count++;
      return;
    }
    const int r = best / 9, c = best % 9, b = box_of(best);
    uint16_t rem = best_cands;
    while (rem != 0 && count < 2) {
      const int d0 = std::countr_zero(rem);
      const uint16_t bit = uint16_t(1U << d0);
      rem = uint16_t(rem & (rem - 1));
      grid[size_t(best)] = uint8_t(d0 + 1);
      row_mask[size_t(r)] |= bit;
      col_mask[size_t(c)] |= bit;
      box_mask[size_t(b)] |= bit;
      search();
      grid[size_t(best)] = 0;
      row_mask[size_t(r)] = uint16_t(row_mask[size_t(r)] & ~bit);
      col_mask[size_t(c)] = uint16_t(col_mask[size_t(c)] & ~bit);
      box_mask[size_t(b)] = uint16_t(box_mask[size_t(b)] & ~bit);
    }
  }
};

std::string iso_day(int day) {
  const int y = day / 10000, m = (day / 100) % 100, d = day % 100;
  auto pad2 = [](int v) { return (v < 10 ? "0" : "") + std::to_string(v); };
  return std::to_string(y) + "-" + pad2(m) + "-" + pad2(d);
}

bool cell_correct(std::span<const uint8_t, 81> board, std::span<const uint8_t, 81> solution, int cell) {
  const uint8_t s = solution[size_t(cell)];
  return s >= 1 && s <= 9 && board[size_t(cell)] == s;
}
}  // namespace

uint64_t completed_units(std::span<const uint8_t, 81> before, std::span<const uint8_t, 81> after,
                         std::span<const uint8_t, 81> solution) {
  uint64_t mask = 0;
  for (int u = 0; u < 27; u++) {
    bool was_done = true, now_done = true;
    for (int k = 0; k < 9; k++) {
      int cell = 0;
      if (u < 9) cell = u * 9 + k;
      else if (u < 18) cell = k * 9 + (u - 9);
      else {
        const int b = u - 18;
        cell = ((b / 3) * 3 + k / 3) * 9 + (b % 3) * 3 + (k % 3);
      }
      if (!cell_correct(before, solution, cell)) was_done = false;
      if (!cell_correct(after, solution, cell)) now_done = false;
    }
    if (!was_done && now_done) mask |= (uint64_t{1} << u);
  }
  for (int d = 1; d <= 9; d++) {
    int needed = 0, before_ok = 0, after_ok = 0;
    for (int i = 0; i < 81; i++) {
      if (solution[size_t(i)] != d) continue;
      needed++;
      if (before[size_t(i)] == d) before_ok++;
      if (after[size_t(i)] == d) after_ok++;
    }
    if (needed == 9 && before_ok < 9 && after_ok == 9) mask |= (uint64_t{1} << (26 + d));
  }
  return mask;
}

std::string daily_share_card(int day, int level, int seconds, int mistakes, int hints_used, int streak,
                             std::span<const uint8_t, 81> clues, std::span<const uint8_t, 81> hinted) {
  std::string out = "Sudoku for Fun \xC2\xB7 ";
  if (day > 0) out += "Daily " + iso_day(day) + " (" + level_info(level).label + ")";
  else out += level_info(level).label;
  out += "\nSolved in " + format_time(seconds) + " \xC2\xB7 ";
  out += mistakes == 0 ? "No mistakes" : count_word(mistakes, "mistake");
  if (hints_used > 0) out += " \xC2\xB7 " + count_word(hints_used, "hint");
  if (day > 0 && streak > 1) out += " \xC2\xB7 " + std::to_string(streak) + "-day streak";
  out.push_back('\n');
  for (int br = 0; br < 3; br++) {
    for (int bc = 0; bc < 3; bc++) {
      bool any_open = false, any_hint = false;
      for (int dr = 0; dr < 3; dr++) {
        for (int dc = 0; dc < 3; dc++) {
          const size_t idx = size_t((br * 3 + dr) * 9 + (bc * 3 + dc));
          if (clues[idx] == 0) any_open = true;
          if (hinted[idx] != 0) any_hint = true;
        }
      }
      if (!any_open) out += "\xE2\xAC\x9C";          // white square
      else if (any_hint) out += "\xF0\x9F\x9F\xA8";  // yellow square
      else out += "\xF0\x9F\x9F\xA6";                // blue square
    }
    if (br < 2) out.push_back('\n');
  }
  return out;
}

std::string ranked_share_card(int points, int change, int level, int seconds, int streak, bool won, bool promoted) {
  const auto r = rank_of(points);
  std::string out = "Sudoku for Fun \xC2\xB7 Ranked\n";
  out += r.name + " (" + signed_points(change) + " pts)";
  if (promoted) out += " \xC2\xB7 Promoted!";
  out.push_back('\n');
  out += (won ? "Won " : "Played ") + std::string(level_info(level).label) + " in " + format_time(seconds);
  if (won && streak > 1) out += " \xC2\xB7 " + std::to_string(streak) + " win streak";
  out.push_back('\n');
  const int filled = std::clamp(r.into / 10, 0, 10);
  for (int i = 0; i < 10; i++) out += i < filled ? "\xE2\x96\xB0" : "\xE2\x96\xB1";
  out += r.next.empty() ? " Legend III" : " " + std::to_string(r.into) + "/100";
  return out;
}

std::string encode_challenge(int level, std::span<const uint8_t, 81> clues, int target_seconds) {
  if (level < 0 || level >= kLevelCount) return {};
  int clue_count = 0;
  for (uint8_t v : clues) {
    if (v > 9) return {};
    if (v != 0) clue_count++;
  }
  if (clue_count < 17) return {};
  const int clamped = std::clamp(target_seconds, 0, 65535);
  std::array<uint8_t, kChallengeBytes> bytes{};
  bytes[0] = uint8_t((1U << 4) | uint32_t(level));
  bytes[1] = uint8_t(clamped & 0xFF);
  bytes[2] = uint8_t((clamped >> 8) & 0xFF);
  for (size_t i = 0; i < 81; i++) {
    const size_t at = 3 + i / 2;
    if ((i & 1) == 0) bytes[at] |= uint8_t(clues[i] & 0x0F);
    else bytes[at] |= uint8_t((clues[i] & 0x0F) << 4);
  }
  const uint16_t crc = crc16_ccitt(std::span<const uint8_t>(bytes.data(), 44));
  bytes[44] = uint8_t(crc & 0xFF);
  bytes[45] = uint8_t((crc >> 8) & 0xFF);
  return encode_base62(bytes);
}

ChallengeData decode_challenge(std::string_view code) {
  ChallengeData out;
  std::array<uint8_t, kChallengeBytes> bytes{};
  if (!decode_base62(code, bytes)) return out;
  const uint16_t want = uint16_t(bytes[44]) | uint16_t(uint16_t(bytes[45]) << 8);
  if (crc16_ccitt(std::span<const uint8_t>(bytes.data(), 44)) != want) return out;
  if ((bytes[0] >> 4) != 1) return out;
  const int level = bytes[0] & 0x0F;
  if (level >= kLevelCount) return out;
  int clue_count = 0;
  for (size_t i = 0; i < 81; i++) {
    const uint8_t b = bytes[3 + i / 2];
    const uint8_t d = (i & 1) == 0 ? uint8_t(b & 0x0F) : uint8_t(b >> 4);
    if (d > 9) return out;
    out.clues[i] = d;
    if (d != 0) clue_count++;
  }
  if (clue_count < 17) return out;
  if ((bytes[43] & 0xF0) != 0) return out;
  FastSolver solver;
  if (!solver.init(out.clues)) return out;
  solver.search();
  if (solver.count != 1) return out;
  out.valid = true;
  out.level = level;
  out.target_seconds = int(uint16_t(bytes[1]) | uint16_t(uint16_t(bytes[2]) << 8));
  out.solution = solver.first_solution;
  return out;
}

}  // namespace rules
