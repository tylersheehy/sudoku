// Makes puzzles: a random full grid, then cells removed one at a time while the puzzle stays unique and
// no harder than its level allows. Repeats until one matches, or returns the closest after the limit.
#include <cstdlib>
#include <numeric>

#include "sudoku.hpp"

namespace sudoku {

static Puzzle attempt(int difficulty, SplitMix64& rng) {
  const int cap = kDifficulties[difficulty].cap;
  Puzzle p;
  p.solution = search(Grid{}, 1, &rng).solution;
  p.clues = p.solution;
  p.clue_count = 81;
  std::array<uint8_t, 81> order;
  std::iota(order.begin(), order.end(), uint8_t{0});
  shuffle(order, rng);
  for (int i : order) {
    const uint8_t keep = p.clues[i];
    p.clues[i] = 0;
    if (search(p.clues, 2, nullptr).count != 1 || (cap < 99 && rate(p.clues).level > cap)) {
      p.clues[i] = keep;
      continue;
    }
    p.clue_count--;
  }
  p.rating = rate(p.clues);
  return p;
}

Puzzle generate(uint64_t seed, int difficulty, int technique, uint32_t max_attempts) {
  const int want = kDifficulties[difficulty].level, cap = kDifficulties[difficulty].cap;
  const auto distance = [&](const Puzzle& p) { return std::abs(p.rating.level - want); };
  Puzzle best;
  for (uint32_t k = 0; k < max_attempts; k++) {
    SplitMix64 rng = attempt_stream(seed, k);
    Puzzle p = attempt(difficulty, rng);
    p.attempt = k;
    p.hit = technique >= 0 ? p.rating.uses(technique) : p.rating.level >= want && p.rating.level <= cap;
    if (p.hit) return p;
    if (k == 0 || technique >= 0 || distance(p) < distance(best)) best = std::move(p);
  }
  return best;
}

bool is_date(uint32_t yyyymmdd) {
  const uint32_t y = yyyymmdd / 10000, m = yyyymmdd / 100 % 100, d = yyyymmdd % 100;
  if (y < 2000 || y > 9999 || m < 1 || m > 12 || d < 1) return false;
  constexpr std::array<uint8_t, 12> days{31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  const bool leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
  return d <= days[m - 1] + (m == 2 && leap ? 1u : 0u);
}

Puzzle generate_daily_puzzle(uint32_t yyyymmdd, int difficulty) {
  const uint64_t seed = mix64(uint64_t{yyyymmdd} << 16 | uint64_t(difficulty) << 8 | kGeneratorVersion);
  return generate(seed, difficulty, -1, kMaxAttempts);
}

}  // namespace sudoku
