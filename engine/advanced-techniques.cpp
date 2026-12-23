// Pairs, triples, X-Wing, Swordfish, XY-Wing and forcing chains. Each stops at the first pattern that
// crosses something out, except forcing, which tests every candidate once.
#include <algorithm>
#include <bit>

#include "sudoku.hpp"

namespace sudoku {

namespace {
struct Option {
  uint8_t id;
  uint16_t mask;
};  // a cell, digit or line, and what it covers

// Looks for n options that together cover exactly n things, in order. `use` returns true to accept.
template <typename Use>
bool choose(std::span<const Option> options, int n, size_t start, int count, unsigned mask,
            std::array<uint8_t, 3>& chosen, const Use& use) {
  if (count == n) return std::popcount(mask) == n && use(mask);
  for (size_t k = start; k < options.size(); k++) {
    const unsigned m = mask | options[k].mask;
    if (std::popcount(m) > n) continue;
    chosen[count] = options[k].id;
    if (choose(options, n, k + 1, count + 1, m, chosen, use)) return true;
  }
  return false;
}
}  // namespace

bool Solver::naked_subset(int n) {
  for (int u = 0; u < 27; u++) {
    std::array<Option, 9> options;
    size_t count = 0;
    for (int i : kTables.units[u]) {
      const int size = std::popcount(cand_[i]);
      if (!grid_[i] && size >= 2 && size <= n) options[count++] = {static_cast<uint8_t>(i), cand_[i]};
    }
    std::array<uint8_t, 3> chosen{};
    const auto use = [&](unsigned mask) {
      bool any = false;
      for (int i : kTables.units[u]) {
        const bool mine = std::find(chosen.begin(), chosen.begin() + n, i) != chosen.begin() + n;
        if (!grid_[i] && !mine && (cand_[i] & mask)) {
          cand_[i] &= ~mask;
          any = true;
        }
      }
      if (!any) return false;
      Pattern p;
      p.type = n == 2 ? kNakedPair : kNakedTriple;
      p.unit = static_cast<uint8_t>(u);
      p.mask = static_cast<uint16_t>(mask);
      for (int k = 0; k < n; k++) p.add_cell(chosen[k]);
      pattern_ = p;
      return true;
    };
    if (choose({options.data(), count}, n, 0, 0, 0, chosen, use)) return true;
  }
  return false;
}

bool Solver::hidden_subset(int n) {
  for (int u = 0; u < 27; u++) {
    const auto& unit = kTables.units[u];
    std::array<Option, 9> options;
    size_t count = 0;
    for (int d = 1; d <= 9; d++) {
      unsigned places = 0;
      for (int k = 0; k < 9; k++)
        if (!grid_[unit[k]] && (cand_[unit[k]] & bit_of(d))) places |= 1u << k;
      const int size = std::popcount(places);
      if (size >= 2 && size <= n) options[count++] = {static_cast<uint8_t>(d), static_cast<uint16_t>(places)};
    }
    std::array<uint8_t, 3> chosen{};
    const auto use = [&](unsigned places) {
      uint16_t digits = 0;
      for (int k = 0; k < n; k++) digits |= bit_of(chosen[k]);
      bool any = false;
      Pattern p;
      for (int k = 0; k < 9; k++) {
        if (!(places >> k & 1)) continue;
        const int i = unit[k];
        p.add_cell(i);
        if (cand_[i] & ~digits) {
          cand_[i] &= digits;
          any = true;
        }
      }
      if (!any) return false;
      p.type = n == 2 ? kHiddenPair : kHiddenTriple;
      p.unit = static_cast<uint8_t>(u);
      p.mask = digits;
      pattern_ = p;
      return true;
    };
    if (choose({options.data(), count}, n, 0, 0, 0, chosen, use)) return true;
  }
  return false;
}

// X-Wing (n = 2) and Swordfish (n = 3): a digit's places in n lines fall in the same n crossing lines.
bool Solver::fish(int n) {
  for (int d = 1; d <= 9; d++) {
    const uint16_t bit = bit_of(d);
    for (const bool by_row : {true, false}) {
      const auto at = [&](int line, int k) { return by_row ? line * 9 + k : k * 9 + line; };
      std::array<Option, 9> options;
      size_t count = 0;
      for (int line = 0; line < 9; line++) {
        unsigned places = 0;
        for (int k = 0; k < 9; k++)
          if (cand_[at(line, k)] & bit) places |= 1u << k;
        const int size = std::popcount(places);
        if (size >= 2 && size <= n) options[count++] = {static_cast<uint8_t>(line), static_cast<uint16_t>(places)};
      }
      std::array<uint8_t, 3> chosen{};
      const auto use = [&](unsigned places) {
        bool any = false;
        for (int k = 0; k < 9; k++) {
          if (!(places >> k & 1)) continue;
          for (int line = 0; line < 9; line++) {
            if (std::find(chosen.begin(), chosen.begin() + n, line) != chosen.begin() + n) continue;
            uint16_t& c = cand_[at(line, k)];
            if (c & bit) {
              c &= ~bit;
              any = true;
            }
          }
        }
        if (!any) return false;
        Pattern p;
        p.type = n == 2 ? kXWing : kSwordfish;
        p.digit = static_cast<uint8_t>(d);
        p.by_row = by_row;
        p.mask = static_cast<uint16_t>(places);
        for (int j = 0; j < n; j++) {
          p.lines[p.line_count++] = chosen[j];
          for (int k = 0; k < 9; k++) {
            if ((places >> k & 1) && (cand_[at(chosen[j], k)] & bit)) p.add_cell(at(chosen[j], k));
          }
        }
        pattern_ = p;
        return true;
      };
      if (choose({options.data(), count}, n, 0, 0, 0, chosen, use)) return true;
    }
  }
  return false;
}

bool Solver::xy_wing() {
  const auto pair_at = [&](int i) { return !grid_[i] && std::popcount(cand_[i]) == 2; };
  for (int pivot = 0; pivot < 81; pivot++) {
    if (!pair_at(pivot)) continue;
    const unsigned pm = cand_[pivot];
    std::array<uint8_t, 20> wings;
    int count = 0;
    for (int i : kTables.peers[pivot])
      if (pair_at(i)) wings[count++] = static_cast<uint8_t>(i);
    for (int a = 0; a < count; a++) {
      for (int b = a + 1; b < count; b++) {
        const unsigned A = cand_[wings[a]], B = cand_[wings[b]], z = A & B;
        if (!std::has_single_bit(A & pm) || !std::has_single_bit(B & pm) || (A & pm) == (B & pm)) continue;
        if (!std::has_single_bit(z) || (z & pm)) continue;
        bool any = false;
        for (int i = 0; i < 81; i++) {
          if (!grid_[i] && (cand_[i] & z) && sees(i, wings[a]) && sees(i, wings[b])) {
            cand_[i] &= ~z;
            any = true;
          }
        }
        if (!any) continue;
        Pattern p;
        p.type = kXYWing;
        p.digit = static_cast<uint8_t>(digit_of(static_cast<uint16_t>(z)));
        p.pivot = static_cast<uint8_t>(pivot);
        p.wings = {wings[a], wings[b]};
        pattern_ = p;
        return true;
      }
    }
  }
  return false;
}

// Tries each candidate and crosses it out if following the singles leads to a contradiction. Every test
// starts from the board as it was when the sweep began, not from the candidates already crossed out.
bool Solver::forcing() {
  Masks base;
  for (int i = 0; i < 81; i++) base[i] = grid_[i] ? bit_of(grid_[i]) : cand_[i];
  bool any = false;
  for (int i = 0; i < 81; i++) {
    if (grid_[i]) continue;
    for (int d = 1; d <= 9; d++) {
      if (!(cand_[i] & bit_of(d))) continue;
      Masks test = base;
      if (assign(test, i, bit_of(d), nullptr)) continue;
      if (!pattern_) {
        pattern_.emplace();
        pattern_->type = kForcing;
        pattern_->digit = static_cast<uint8_t>(d);
        pattern_->add_cell(i);
        test = base;
        assign(test, i, bit_of(d), &pattern_->trace);
      }
      cand_[i] &= ~bit_of(d);
      any = true;
    }
  }
  return any;
}

}  // namespace sudoku
