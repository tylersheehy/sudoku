// The functions the extension calls. Plain numbers and byte buffers only; the caller owns every buffer, and
// nothing here keeps a pointer to one. Zero or more means success.
#include <algorithm>
#include <cstring>

#include "sudoku.hpp"

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif

using namespace sudoku;

namespace {
enum : int32_t { kBadArgument = -1, kBufferTooSmall = -2, kCorrupt = -3, kUnsupported = -4, kNotAllowed = -5 };
Game current;  // the one game this copy of the engine is playing
bool has_game = false;

bool is_time(double ms) { return ms >= 0 && ms <= 9007199254740991.0; }  // also false for NaN

int32_t copy_out(const std::vector<uint8_t>& bytes, uint8_t* out, uint32_t cap) {
  if (!out) return kBadArgument;
  if (bytes.size() > cap) return kBufferTooSmall;
  if (!bytes.empty()) std::memcpy(out, bytes.data(), bytes.size());
  return static_cast<int32_t>(bytes.size());
}

bool read_grid(const uint8_t* in, Grid& out) {
  if (!in) return false;
  std::copy_n(in, 81, out.begin());
  return std::all_of(out.begin(), out.end(), [](uint8_t v) { return v <= 9; });
}

void write_puzzle(const Puzzle& p, uint8_t* clues, uint8_t* solution) {
  std::copy(p.clues.begin(), p.clues.end(), clues);
  std::copy(p.solution.begin(), p.solution.end(), solution);
}
}  // namespace

API uint32_t engine_version() { return uint32_t{kAbiVersion} << 16 | kGeneratorVersion; }

// Returns the hardest technique the puzzle needs.
API int32_t generate_daily(uint32_t yyyymmdd, int32_t difficulty, uint8_t* out_clues, uint8_t* out_solution) {
  if (!is_date(yyyymmdd) || difficulty < 0 || difficulty > 5 || !out_clues || !out_solution) return kBadArgument;
  const Puzzle p = generate_daily_puzzle(yyyymmdd, difficulty);
  write_puzzle(p, out_clues, out_solution);
  return p.rating.hardest;
}

// out_meta is 8 bytes: matched the request, level, hardest technique, number of clues, then zeros.
API int32_t generate_puzzle(uint32_t seed_lo, uint32_t seed_hi, int32_t difficulty, int32_t technique,
                            uint32_t max_attempts, uint8_t* out_clues, uint8_t* out_solution, uint8_t* out_meta) {
  if (difficulty < 0 || difficulty > 5 || technique < -1 || technique >= kPatternTypes || !out_clues || !out_solution ||
      !out_meta || max_attempts < 1 || max_attempts > kMaxAttempts) {
    return kBadArgument;
  }
  const Puzzle p = generate(uint64_t{seed_hi} << 32 | seed_lo, difficulty, technique, max_attempts);
  write_puzzle(p, out_clues, out_solution);
  const uint8_t meta[8] = {p.hit, p.rating.level, p.rating.hardest, p.clue_count, 0, 0, 0, 0};
  std::memcpy(out_meta, meta, sizeof meta);
  return p.hit;
}

API int32_t rate_steps(const uint8_t* clues, uint8_t* out, uint32_t cap) {
  Grid g;
  if (!read_grid(clues, g)) return kBadArgument;
  return copy_out(encode_steps(g), out, cap);
}

API int32_t game_new(const uint8_t* clues, const uint8_t* solution, int32_t difficulty, uint32_t day, int32_t technique,
                     uint32_t flags, double now_ms) {
  Game g;
  if (!read_grid(clues, g.clues) || !read_grid(solution, g.solution) || !is_solved_grid(g.solution))
    return kBadArgument;
  for (int i = 0; i < 81; i++)
    if (g.clues[i] && g.clues[i] != g.solution[i]) return kBadArgument;
  const bool daily = flags & kDaily;
  if (difficulty < 0 || difficulty > 5 || technique < -1 || technique >= kPatternTypes || !is_time(now_ms) ||
      (flags & ~uint32_t(kDaily | kPractice | kPracticeMissed | kOneMistake)) ||
      (daily ? !is_date(day) : day != 0 || (flags & kOneMistake))) {
    return kBadArgument;
  }
  g.values = g.clues;
  g.difficulty = static_cast<uint8_t>(difficulty);
  g.day = day;
  g.technique = technique < 0 ? kNone : static_cast<uint8_t>(technique);
  g.flags = static_cast<uint8_t>(flags);
  g.hardest = rate(g.clues).hardest;
  g.started_ms = g.last_event_ms = static_cast<uint64_t>(now_ms);
  current = std::move(g);
  has_game = true;
  return 0;
}

// The actions are listed in enum class Action.
API int32_t game_action(int32_t action, int32_t cell, int32_t value, double now_ms) {
  if (!is_time(now_ms) || cell < -1 || cell > 80) return kBadArgument;
  if (!has_game) return kNotAllowed;
  return current.apply(static_cast<Action>(action), cell, value, static_cast<uint64_t>(now_ms)) ? 0 : kNotAllowed;
}

// Everything the screen needs: the 52-byte saved-game header (with the full undo count and a zero body
// size), then 81 bytes each of clues, solution, values, hinted, revealed, awarded, tries, then 81 x u16 notes.
API int32_t game_view(uint8_t* out, uint32_t cap) {
  if (!has_game) return kNotAllowed;
  std::vector<uint8_t> bytes = write_header(current, current.undo.size(), 0);
  for (const Grid* g : {&current.clues, &current.solution, &current.values, &current.hinted, &current.revealed,
                        &current.awarded, &current.tries}) {
    bytes.insert(bytes.end(), g->begin(), g->end());
  }
  for (const uint16_t n : current.notes) put_u16(bytes, n);
  return copy_out(bytes, out, cap);
}

// out is 4 bytes: cell, digit, hardest technique needed (0xFF if the cell was chosen by the player), unit.
API int32_t get_hint(int32_t selected_cell, uint8_t* out) {
  if (!out || selected_cell < -1 || selected_cell > 80) return kBadArgument;
  const auto h = has_game ? current.hint(selected_cell) : std::nullopt;
  if (!h) return kNotAllowed;
  const uint8_t bytes[4] = {h->cell, h->digit, h->technique, h->unit};
  std::memcpy(out, bytes, sizeof bytes);
  return 0;
}

API int32_t export_move_log(uint8_t* out, uint32_t cap) {
  return has_game ? copy_out(export_log(current), out, cap) : kNotAllowed;
}

API int32_t export_state(uint8_t* out, uint32_t cap) {
  return has_game ? copy_out(export_game(current), out, cap) : kNotAllowed;
}

API int32_t import_state(const uint8_t* in, uint32_t len) {
  if (!in) return kBadArgument;
  switch (import_game({in, len}, current)) {
    case ImportError::kOk: has_game = true; return 0;
    case ImportError::kVersion: return kUnsupported;
    default: return kCorrupt;
  }
}
