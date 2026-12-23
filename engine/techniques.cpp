// Rates a puzzle the way a person would solve it. The level is that of the hardest technique needed.
//   1 naked single   2 hidden single   3 locked candidates, pairs   4 triples, X-Wing
//   5 XY-Wing, Swordfish   6 forcing chains   7 needs guesses inside guesses
// The order in which patterns are looked for decides ratings and daily puzzles, so don't rearrange it.
#include <algorithm>
#include <bit>

#include "sudoku.hpp"

namespace sudoku {

Solver::Solver(const Grid& start) : grid_(start) {
  for (int i = 0; i < 81; i++) {
    if (grid_[i]) continue;
    empties_++;
    unsigned m = 511;
    for (int p : kTables.peers[i])
      if (grid_[p]) m &= ~unsigned(bit_of(grid_[p]));
    cand_[i] = static_cast<uint16_t>(m);
  }
}

void Solver::place(int cell, int digit) {
  grid_[cell] = static_cast<uint8_t>(digit);
  cand_[cell] = 0;
  for (int p : kTables.peers[cell]) cand_[p] &= ~bit_of(digit);
  empties_--;
}

int Solver::step() {
  for (int t = 0; t < static_cast<int>(kTechniqueLevels.size()); t++) {
    pattern_.reset();
    if (apply(t)) return t;
  }
  return -1;
}

bool Solver::apply(int technique) {
  switch (technique) {
    case 0: return naked_single();
    case 1: return hidden_single();
    case 2: return locked();
    case 3: return naked_subset(2);
    case 4: return hidden_subset(2);
    case 5: return naked_subset(3);
    case 6: return hidden_subset(3);
    case 7: return fish(2);
    case 8: return xy_wing();
    case 9: return fish(3);
    default: return forcing();
  }
}

// Singles sweep the whole board in one step.
bool Solver::naked_single() {
  bool changed = false;
  for (int i = 0; i < 81; i++) {
    if (grid_[i] || !std::has_single_bit(cand_[i])) continue;
    const int d = digit_of(cand_[i]);
    if (!pattern_) {
      pattern_.emplace();
      pattern_->type = kNakedSingle;
      pattern_->digit = static_cast<uint8_t>(d);
      pattern_->add_cell(i);
    }
    place(i, d);
    changed = true;
  }
  return changed;
}

bool Solver::hidden_single() {
  bool changed = false;
  for (int u = 0; u < 27; u++) {
    for (int d = 1; d <= 9; d++) {
      int cell = -1, n = 0;
      for (int i : kTables.units[u])
        if (!grid_[i] && (cand_[i] & bit_of(d))) {
          cell = i;
          n++;
        }
      if (n != 1) continue;
      if (!pattern_) {
        pattern_.emplace();
        pattern_->type = kHiddenSingle;
        pattern_->digit = static_cast<uint8_t>(d);
        pattern_->unit = static_cast<uint8_t>(u);
        pattern_->add_cell(cell);
      }
      place(cell, d);
      changed = true;
    }
  }
  return changed;
}

// Pointing: a digit's places in a box share a line. Claiming: its places in a line share a box.
bool Solver::locked() {
  const auto found = [&](uint8_t type, int d, int u, uint8_t box) {
    Pattern p;
    p.type = type;
    p.digit = static_cast<uint8_t>(d);
    p.unit = static_cast<uint8_t>(u);
    p.box = box;
    for (int i : kTables.units[u])
      if (!grid_[i] && (cand_[i] & bit_of(d))) p.add_cell(i);
    pattern_ = p;
    return true;
  };
  bool changed = false;
  const auto clear = [&](int i, uint16_t bit) {
    if (cand_[i] & bit) {
      cand_[i] &= ~bit;
      changed = true;
    }
  };

  for (int b = 0; b < 9; b++) {
    for (int d = 1; d <= 9; d++) {
      const uint16_t bit = bit_of(d);
      unsigned rows = 0, cols = 0;
      for (int i : kTables.units[18 + b])
        if (cand_[i] & bit) {
          rows |= 1u << row_of(i);
          cols |= 1u << col_of(i);
        }
      if (std::has_single_bit(rows)) {
        for (int i : kTables.units[std::countr_zero(rows)])
          if (box_of(i) != b) clear(i, bit);
      }
      if (std::has_single_bit(cols)) {
        for (int i : kTables.units[9 + std::countr_zero(cols)])
          if (box_of(i) != b) clear(i, bit);
      }
      if (changed) return found(kPointing, d, 18 + b, kNone);
    }
  }
  for (int k = 0; k < 18; k++) {
    for (int d = 1; d <= 9; d++) {
      const uint16_t bit = bit_of(d);
      unsigned boxes = 0;
      for (int i : kTables.units[k])
        if (cand_[i] & bit) boxes |= 1u << box_of(i);
      if (!std::has_single_bit(boxes)) continue;
      const int b = std::countr_zero(boxes);
      for (int i : kTables.units[18 + b]) {
        const bool in_line = k < 9 ? row_of(i) == k : col_of(i) == k - 9;
        if (!in_line) clear(i, bit);
      }
      if (changed) return found(kClaiming, d, k, static_cast<uint8_t>(b));
    }
  }
  return false;
}

bool Rating::uses(int type) const { return std::find(used.begin(), used.end(), type) != used.end(); }

namespace {
template <typename OnStep>
Rating run(Solver& solver, OnStep on_step) {
  Rating r;
  int top = 0;  // a puzzle with nothing left to solve counts as the easiest
  while (!solver.solved()) {
    const int t = solver.step();
    if (t < 0) return r;
    top = std::max(top, t);
    if (!r.uses(solver.pattern().type)) r.used.push_back(solver.pattern().type);
    on_step(t);
  }
  r.solved = true;
  r.level = kTechniqueLevels[top];
  r.hardest = static_cast<uint8_t>(top);
  return r;
}

void put_board(std::vector<uint8_t>& out, const Solver& s) {
  for (int i = 0; i < 81; i++) put_u16(out, s.grid()[i] ? 0x8000u | s.grid()[i] : s.candidates()[i]);
}

void put_pattern(std::vector<uint8_t>& out, const Pattern& p) {
  out.insert(out.end(), {p.type, p.digit, p.unit, p.box, p.by_row, p.pivot, p.wings[0], p.wings[1]});
  put_u16(out, p.mask);
  out.push_back(p.cell_count);
  out.insert(out.end(), p.cells.begin(), p.cells.begin() + p.cell_count);
  out.push_back(p.line_count);
  out.insert(out.end(), p.lines.begin(), p.lines.begin() + p.line_count);
  put_u16(out, static_cast<uint32_t>(p.trace.size()));
  for (const TraceEntry& t : p.trace) out.insert(out.end(), {t.cell, t.unit, t.digit, t.none});
}
}  // namespace

Rating rate(const Grid& puzzle) {
  Solver solver(puzzle);
  return run(solver, [](int) {});
}

std::vector<uint8_t> encode_steps(const Grid& puzzle) {
  Solver solver(puzzle);
  std::vector<uint8_t> out(6);
  put_board(out, solver);
  uint32_t steps = 0;
  const Rating r = run(solver, [&](int t) {
    steps++;
    out.push_back(static_cast<uint8_t>(t));
    out.push_back(kTechniqueLevels[t]);
    put_pattern(out, solver.pattern());
    put_board(out, solver);
  });
  out[0] = r.solved;
  out[1] = r.level;
  out[2] = r.hardest;
  out[4] = steps & 255;
  out[5] = steps >> 8 & 255;
  return out;
}

}  // namespace sudoku
