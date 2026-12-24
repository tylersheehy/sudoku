// The rules of a game in progress: entering digits, notes, erase, undo, hints, mistakes and score.
#include "sudoku.hpp"

#include <algorithm>

namespace sudoku {

static constexpr std::array<uint8_t, 3> kPoints{10, 3, 1};  // first, second, third try; nothing after that

void Game::remember() {
  if (undo.size() == kMaxUndo) undo.erase(undo.begin());
  undo.push_back({values, notes});
}

void Game::clear_peer_notes(int cell, int digit) {
  for (int p : kTables.peers[cell]) notes[p] &= ~bit_of(digit);
}

void Game::after_change() {
  const int limit = flags & kOneMistake ? 1 : kMaxMistakes;
  if (values == solution) status = Status::kWon;
  else if (mistakes >= limit && !(flags & kUnlimited)) status = Status::kFailed;
}

void Game::record(int cell, int value, uint64_t now_ms) {
  if (!(flags & kDaily)) return;
  // If the clock was turned back, the move counts as taking no time.
  const uint64_t dt = now_ms > last_event_ms ? now_ms - last_event_ms : 0;
  last_event_ms = now_ms;
  if (log.size() >= kMaxLog) {
    flags |= kLogOverflow;
    return;
  }
  log.push_back({static_cast<uint32_t>(std::min<uint64_t>(dt, UINT32_MAX)), static_cast<uint8_t>(cell),
                 static_cast<uint8_t>(value)});
}

// A selected open cell is simply filled in. Otherwise the solver finds the easiest next cell, and the hint
// names the hardest technique needed to get there. Wrong digits on the board are ignored.
std::optional<Hint> Game::hint(int cell) const {
  if (status != Status::kPlaying || hints == 0) return std::nullopt;
  if (cell >= 0 && cell < 81 && !locked(cell)) return Hint{static_cast<uint8_t>(cell), solution[cell], kNone, kNone};
  Grid known{};
  int first_open = -1;
  for (int i = 0; i < 81; i++) {
    if (locked(i)) known[i] = solution[i];
    else if (first_open < 0) first_open = i;
  }
  if (first_open < 0) return std::nullopt;
  Solver solver(known);
  int top = 0;
  for (int t; (t = solver.step()) >= 0;) {
    top = std::max(top, t);
    if (t > 1) continue;  // only singles place a digit
    const Pattern& p = solver.pattern();
    if (solution[p.cells[0]] != p.digit) break;
    return Hint{p.cells[0], p.digit, static_cast<uint8_t>(top), p.unit};
  }
  return Hint{static_cast<uint8_t>(first_open), solution[first_open], kNestedGuessing, kNone};
}

bool Game::apply(Action action, int cell, int value, uint64_t now_ms) {
  if (action == Action::kKeepPlaying) {
    if (status != Status::kFailed) return false;
    flags |= kUnlimited;
    status = Status::kPlaying;
    record(kNone, kLogKeepPlaying, now_ms);
    return true;
  }
  if (status != Status::kPlaying) return false;
  const bool on_cell = action == Action::kEnter || action == Action::kNote || action == Action::kErase;
  if (on_cell && (cell < 0 || cell > 80 || locked(cell))) return false;
  if ((action == Action::kEnter || action == Action::kNote) && (value < 1 || value > 9)) return false;

  switch (action) {
    case Action::kNote:
      if (values[cell]) return false;
      remember();
      notes[cell] ^= bit_of(value);
      record(cell, kLogNote | value, now_ms);
      return true;

    case Action::kEnter: {
      if (values[cell] == value) return false;
      remember();
      const uint8_t attempt = tries[cell];
      if (tries[cell] < UINT8_MAX) tries[cell]++;
      values[cell] = static_cast<uint8_t>(value);
      notes[cell] = 0;
      if (value == solution[cell]) {
        if (!awarded[cell]) {
          awarded[cell] = 1;
          if (attempt < kPoints.size()) score += kPoints[attempt];
        }
        clear_peer_notes(cell, value);
      } else if (mistakes < UINT16_MAX) {
        mistakes++;
      }
      record(cell, value, now_ms);
      after_change();
      return true;
    }

    case Action::kErase:
      if (!values[cell] && !notes[cell]) return false;
      remember();
      values[cell] = 0;
      notes[cell] = 0;
      record(cell, kLogErase, now_ms);
      return true;

    case Action::kUndo:
      if (undo.empty()) return false;
      values = undo.back().values;
      notes = undo.back().notes;
      undo.pop_back();
      // Hints are spent for good, so a hinted cell stays filled in.
      for (int i = 0; i < 81; i++) {
        if (!hinted[i]) continue;
        values[i] = solution[i];
        notes[i] = 0;
        clear_peer_notes(i, solution[i]);
      }
      record(kNone, kLogUndo, now_ms);
      return true;

    case Action::kHint: {
      const auto h = hint(cell);
      if (!h) return false;
      hints--;  // no undo step is saved: a hint can't be taken back
      values[h->cell] = h->digit;
      notes[h->cell] = 0;
      hinted[h->cell] = 1;
      awarded[h->cell] = 1;  // hinted cells earn nothing
      clear_peer_notes(h->cell, h->digit);
      record(h->cell, kLogHint | h->digit, now_ms);
      after_change();
      return true;
    }

    case Action::kGiveUp:
      for (int i = 0; i < 81; i++) {
        if (!locked(i)) revealed[i] = 1;
        values[i] = solution[i];
        notes[i] = 0;
      }
      status = Status::kGaveUp;
      return true;

    case Action::kTick:  // seconds played; a daily's time comes from its move log instead
      if (value < 1 || value > 86400 || (flags & kDaily)) return false;
      elapsed_s += static_cast<uint32_t>(value);
      return true;

    default: return false;
  }
}

}  // namespace sudoku
