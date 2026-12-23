// The grid, a fast backtracking search, and following the consequences of placing a digit.
#include "sudoku.hpp"

#include <bit>
#include <utility>

namespace sudoku {

static constexpr Tables make_tables() {
  Tables t;
  for (int k = 0; k < 9; k++) {
    for (int j = 0; j < 9; j++) {
      t.units[k][j] = static_cast<uint8_t>(k * 9 + j);
      t.units[9 + k][j] = static_cast<uint8_t>(j * 9 + k);
      t.units[18 + k][j] = static_cast<uint8_t>((k / 3 * 3 + j / 3) * 9 + k % 3 * 3 + j % 3);
    }
  }
  for (int i = 0; i < 81; i++) {
    int n = 0;
    for (int k = 0; k < 81; k++) {
      if (k != i && (row_of(k) == row_of(i) || col_of(k) == col_of(i) || box_of(k) == box_of(i))) {
        t.peers[i][n++] = static_cast<uint8_t>(k);
      }
    }
  }
  return t;
}
constexpr Tables kBuiltTables = make_tables();
const Tables kTables = kBuiltTables;

bool sees(int a, int b) {
  return a != b && (row_of(a) == row_of(b) || col_of(a) == col_of(b) || box_of(a) == box_of(b));
}
int digit_of(uint16_t bit) { return std::bit_width(bit); }

bool is_solved_grid(const Grid& g) {
  for (const auto& unit : kTables.units) {
    unsigned seen = 0;
    for (int i : unit) {
      if (g[i] < 1 || g[i] > 9) return false;
      seen |= bit_of(g[i]);
    }
    if (seen != 511) return false;
  }
  return true;
}

void shuffle(std::span<uint8_t> items, SplitMix64& rng) {
  for (size_t i = items.size(); i-- > 1;) std::swap(items[i], items[rng.below(static_cast<uint32_t>(i + 1))]);
}

namespace {
// Tries the cell with the fewest candidates first; the lowest cell wins a tie.
struct Searcher {
  Grid g;
  int limit;
  SplitMix64* rng;
  std::array<uint16_t, 9> rows{}, cols{}, boxes{};
  SearchResult result;

  bool run() {
    int best = -1, fewest = 10;
    unsigned mask = 0;
    for (int i = 0; i < 81; i++) {
      if (g[i]) continue;
      const unsigned m = ~unsigned(rows[row_of(i)] | cols[col_of(i)] | boxes[box_of(i)]) & 511;
      const int n = std::popcount(m);
      if (n < fewest) {
        fewest = n;
        best = i;
        mask = m;
        if (n < 2) break;
      }
    }
    if (best < 0) {
      if (result.count++ == 0) result.solution = g;
      return result.count >= limit;
    }
    if (fewest == 0) return false;
    std::array<uint8_t, 9> digits;
    size_t count = 0;
    for (int d = 1; d <= 9; d++)
      if (mask & bit_of(d)) digits[count++] = static_cast<uint8_t>(d);
    if (rng) shuffle({digits.data(), count}, *rng);
    uint16_t &r = rows[row_of(best)], &c = cols[col_of(best)], &b = boxes[box_of(best)];
    for (size_t k = 0; k < count; k++) {
      const uint16_t bit = bit_of(digits[k]);
      g[best] = digits[k];
      r |= bit;
      c |= bit;
      b |= bit;
      if (run()) return true;
      g[best] = 0;
      r &= ~bit;
      c &= ~bit;
      b &= ~bit;
    }
    return false;
  }
};
}  // namespace

SearchResult search(const Grid& grid, int limit, SplitMix64* rng) {
  Searcher s{grid, limit, rng, {}, {}, {}, {}};
  for (int i = 0; i < 81; i++) {
    if (!grid[i]) continue;
    const uint16_t bit = bit_of(grid[i]);
    s.rows[row_of(i)] |= bit;
    s.cols[col_of(i)] |= bit;
    s.boxes[box_of(i)] |= bit;
  }
  s.run();
  return s.result;
}

// Removes a candidate, then follows what that forces. False means a contradiction was reached.
bool eliminate(Masks& m, int cell, uint16_t bit, Trace* trace) {
  if (!(m[cell] & bit)) return true;
  m[cell] &= ~bit;
  const auto at = static_cast<uint8_t>(cell);
  if (m[cell] == 0) {
    if (trace) trace->push_back({at, kNone, 0, 1});
    return false;
  }
  if (std::has_single_bit(m[cell])) {
    const uint16_t last = m[cell];
    if (trace) trace->push_back({at, kNone, static_cast<uint8_t>(digit_of(last)), 0});
    for (int p : kTables.peers[cell])
      if (!eliminate(m, p, last, trace)) return false;
  }
  const auto digit = static_cast<uint8_t>(digit_of(bit));
  for (int unit : {row_of(cell), 9 + col_of(cell), 18 + box_of(cell)}) {
    int where = -1, n = 0;
    for (int k : kTables.units[unit])
      if (m[k] & bit) {
        where = k;
        n++;
      }
    if (n == 0) {
      if (trace) trace->push_back({kNone, static_cast<uint8_t>(unit), digit, 1});
      return false;
    }
    if (n == 1 && m[where] != bit) {
      if (trace) trace->push_back({static_cast<uint8_t>(where), kNone, digit, 0});
      if (!assign(m, where, bit, trace)) return false;
    }
  }
  return true;
}

bool assign(Masks& m, int cell, uint16_t bit, Trace* trace) {
  unsigned others = m[cell] & ~bit;
  while (others) {
    const unsigned low = others & (~others + 1);
    others &= others - 1;
    if (!eliminate(m, cell, static_cast<uint16_t>(low), trace)) return false;
  }
  return true;
}

}  // namespace sudoku
