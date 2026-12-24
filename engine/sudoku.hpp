// The Sudoku engine: solver, difficulty rating, puzzle maker, game rules and saved-game format.
// No files, network or clock: the caller passes in seeds and times, so results repeat everywhere.
#pragma once
#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <vector>

#include "prng.hpp"

namespace sudoku {

using Grid = std::array<uint8_t, 81>;    // digits 1-9, 0 = empty
using Masks = std::array<uint16_t, 81>;  // bit 0 = digit 1 ... bit 8 = digit 9

// Changing how puzzles are made or rated changes every daily. If you must, raise this number and keep the
// old behaviour for days before the change.
inline constexpr uint16_t kGeneratorVersion = 1;
inline constexpr uint16_t kAbiVersion = 1;
inline constexpr uint32_t kMaxAttempts = 4096;
inline constexpr uint8_t kNone = 0xFF;
inline constexpr uint8_t kNestedGuessing = 0xFE;

/* ---------- Grid (sudoku.cpp) ---------- */
constexpr int row_of(int i) { return i / 9; }
constexpr int col_of(int i) { return i % 9; }
constexpr int box_of(int i) { return i / 27 * 3 + i % 9 / 3; }
constexpr uint16_t bit_of(int digit) { return static_cast<uint16_t>(1u << (digit - 1)); }

struct Tables {
  std::array<std::array<uint8_t, 9>, 27> units{};   // rows 0-8, columns 9-17, boxes 18-26
  std::array<std::array<uint8_t, 20>, 81> peers{};  // in ascending order
};
extern const Tables kTables;
bool sees(int a, int b);
int digit_of(uint16_t bit);
bool is_solved_grid(const Grid& g);

struct SearchResult {
  int count = 0;
  Grid solution{};  // the first one found
};
// Stops after `limit` solutions. With `rng`, digits are tried in random order.
SearchResult search(const Grid& grid, int limit, SplitMix64* rng);
void shuffle(std::span<uint8_t> items, SplitMix64& rng);

/* ---------- Following the consequences of a digit (sudoku.cpp) ---------- */
struct TraceEntry {
  uint8_t cell = kNone, unit = kNone, digit = 0, none = 0;  // none: nothing fits here, a contradiction
};
using Trace = std::vector<TraceEntry>;
bool eliminate(Masks& m, int cell, uint16_t bit, Trace* trace);
bool assign(Masks& m, int cell, uint16_t bit, Trace* trace);

/* ---------- Techniques (techniques.cpp, advanced-techniques.cpp) ---------- */
enum PatternType : uint8_t {
  kNakedSingle,
  kHiddenSingle,
  kPointing,
  kClaiming,
  kNakedPair,
  kHiddenPair,
  kNakedTriple,
  kHiddenTriple,
  kXWing,
  kXYWing,
  kSwordfish,
  kForcing,
  kPatternTypes
};

struct Pattern {
  uint8_t type = kNone, digit = 0, unit = kNone, box = kNone, by_row = kNone, pivot = kNone;
  std::array<uint8_t, 2> wings{kNone, kNone};
  uint16_t mask = 0;
  std::array<uint8_t, 9> cells{};
  uint8_t cell_count = 0;
  std::array<uint8_t, 3> lines{};
  uint8_t line_count = 0;
  Trace trace;
  void add_cell(int i) { cells[cell_count++] = static_cast<uint8_t>(i); }
};

// Naked single, Hidden single, Locked candidates, Naked pair, Hidden pair, Naked triple, Hidden triple,
// X-Wing, XY-Wing, Swordfish, Forcing chain
inline constexpr std::array<uint8_t, 11> kTechniqueLevels{1, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6};

// Solves the way a person would: each step applies the simplest technique that makes progress.
class Solver {
 public:
  explicit Solver(const Grid& start);
  int step();  // the technique used, or -1 if stuck
  bool solved() const { return empties_ == 0; }
  const Pattern& pattern() const { return *pattern_; }  // NOLINT(bugprone-unchecked-optional-access): set by step()
  const Grid& grid() const { return grid_; }
  const Masks& candidates() const { return cand_; }

 private:
  bool apply(int technique);
  void place(int cell, int digit);
  bool naked_single();
  bool hidden_single();
  bool locked();
  bool naked_subset(int n);
  bool hidden_subset(int n);
  bool fish(int n);
  bool xy_wing();
  bool forcing();

  Grid grid_;
  Masks cand_{};
  int empties_ = 0;
  std::optional<Pattern> pattern_;  // the first pattern found in this step
};

struct Rating {
  bool solved = false;
  uint8_t level = 7;
  uint8_t hardest = kNestedGuessing;
  std::vector<uint8_t> used;  // PatternTypes, in the order first needed
  bool uses(int type) const;
};
Rating rate(const Grid& puzzle);

/* rate_steps bytes. Header: solved, level, hardest technique, 0, step count (u16), starting board.
   Each step: technique, level, pattern, board after the step.
   Board: 81 x u16, 0x8000 | digit if filled, otherwise the candidates.
   Pattern: type, digit, unit, box, by-row, pivot, wing, wing, mask (u16), cell count, cells, line count,
   lines, trace count (u16), then per trace entry: cell, unit, digit, contradiction. */
std::vector<uint8_t> encode_steps(const Grid& puzzle);

/* ---------- Puzzle maker (puzzle-maker.cpp) ---------- */
struct Difficulty {
  uint8_t level, cap;
};
// Easy, Medium, Hard, Expert, Evil, Insane
inline constexpr std::array<Difficulty, 6> kDifficulties{{{1, 1}, {2, 2}, {3, 3}, {4, 4}, {5, 5}, {6, 99}}};

struct Puzzle {
  Grid clues{}, solution{};
  Rating rating;
  uint8_t clue_count = 0;
  bool hit = false;  // matches what was asked for; otherwise the closest one found
  uint32_t attempt = 0;
};
Puzzle generate(uint64_t seed, int difficulty, int technique, uint32_t max_attempts);  // technique -1 = any
bool is_date(uint32_t yyyymmdd);
Puzzle generate_daily_puzzle(uint32_t yyyymmdd, int difficulty);

/* ---------- Game (game-state.cpp) ---------- */
enum class Status : uint8_t { kPlaying, kWon, kFailed, kGaveUp };
enum class Action : int32_t { kEnter = 1, kNote, kErase, kUndo, kHint, kKeepPlaying, kGiveUp, kTick };
enum GameFlags : uint8_t {
  kDaily = 1,
  kUnlimited = 2,
  kPractice = 4,
  kPracticeMissed = 8,
  kLogOverflow = 16,
  kOneMistake = 32,  // ranked games: the first wrong digit ends the game. Only together with kDaily
};

inline constexpr int kMaxMistakes = 3, kStartHints = 3;
inline constexpr size_t kMaxUndo = 300, kMaxSavedUndo = 100, kMaxLog = 2048;

struct Snapshot {
  Grid values;
  Masks notes;
};
struct Move {
  uint32_t dt_ms;
  uint8_t cell, value;
};
enum LogValue : uint8_t { kLogErase = 0, kLogNote = 0x10, kLogHint = 0x20, kLogUndo = 0x40, kLogKeepPlaying = 0x41 };

struct Hint {
  uint8_t cell = kNone, digit = 0, technique = kNone, unit = kNone;
};

struct Game {
  Grid clues{}, solution{}, values{}, hinted{}, revealed{}, awarded{}, tries{};
  Masks notes{};
  std::vector<Snapshot> undo;
  std::vector<Move> log;  // dailies only
  uint8_t flags = 0, difficulty = 0, technique = kNone, hardest = kNone, hints = kStartHints;
  Status status = Status::kPlaying;
  uint32_t day = 0, elapsed_s = 0;
  uint16_t generator_version = kGeneratorVersion, score = 0, mistakes = 0;
  uint64_t started_ms = 0, last_event_ms = 0;

  bool locked(int cell) const { return clues[cell] || (values[cell] && values[cell] == solution[cell]); }
  // cell -1 = none selected. No value if there is nothing to hint.
  std::optional<Hint> hint(int cell) const;
  // False if the move isn't allowed; the game is then unchanged.
  bool apply(Action action, int cell, int value, uint64_t now_ms);

 private:
  void remember();
  void clear_peer_notes(int cell, int digit);
  void after_change();
  void record(int cell, int value, uint64_t now_ms);
};

/* ---------- Saved games (state-format.cpp) ---------- */
inline constexpr size_t kHeaderSize = 52, kMinState = 385, kMaxState = 32768;
enum class ImportError { kOk, kCorrupt, kVersion };
uint32_t crc32(std::span<const uint8_t> bytes);
std::vector<uint8_t> write_header(const Game& g, size_t undo_count, uint32_t body_size);
std::vector<uint8_t> export_game(const Game& g);
std::vector<uint8_t> export_log(const Game& g);
ImportError import_game(std::span<const uint8_t> bytes, Game& out);  // `out` changes only on success

inline void put_u16(std::vector<uint8_t>& out, uint32_t v) {
  out.push_back(v & 255);
  out.push_back(v >> 8 & 255);
}

}  // namespace sudoku
