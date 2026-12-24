// Saved games as bytes, version 1. All numbers are little-endian.
//
//   0 "SDKU"        4 version         5 flags           6 difficulty      7 status
//   8 day (u32)    12 generator (u16) 14 technique     15 hardest        16 elapsed seconds (u32)
//  20 started (u64)                  28 last event (u64)
//  36 score (u16)  38 mistakes (u16) 40 hints          41 zero           42 undo count (u16)
//  44 log count (u16)                46 zero (u16)     48 body size (u32)
//  52 clues, solution, values: 41 bytes each, 4 bits per cell
// 175 notes: 92 bytes, 9 bits per cell       267 hinted, revealed, awarded: 11 bytes each, 1 bit per cell
// 300 tries: 81 bytes                        381 undo snapshots: 133 bytes each (values, notes)
//     moves: 6 bytes each (u32 milliseconds, cell, value), then a CRC-32 of everything before it
#include <algorithm>

#include "sudoku.hpp"

namespace sudoku {

namespace {
constexpr size_t kFixedBody = 329, kSnapshotSize = 133, kMoveSize = 6;
constexpr uint8_t kAllFlags = kDaily | kUnlimited | kPractice | kPracticeMissed | kLogOverflow | kOneMistake;

void put(std::vector<uint8_t>& out, uint64_t v, int bytes) {
  for (int i = 0; i < bytes; i++) out.push_back(static_cast<uint8_t>(v >> (8 * i)));
}

// Packs 81 small numbers, `width` bits each, lowest bit first. Unused bits at the end are zero.
template <typename Cells>
void pack(std::vector<uint8_t>& out, const Cells& cells, int width) {
  uint32_t buffer = 0;
  int bits = 0;
  for (const auto v : cells) {
    buffer |= uint32_t(v) << bits;
    for (bits += width; bits >= 8; bits -= 8, buffer >>= 8) out.push_back(buffer & 255);
  }
  if (bits) out.push_back(buffer & 255);
}

class Reader {
 public:
  explicit Reader(std::span<const uint8_t> bytes) : bytes_(bytes) {}
  // The caller has already checked the total size, so reads never run past the end.
  uint64_t number(int bytes) {
    uint64_t v = 0;
    for (int i = 0; i < bytes; i++) v |= uint64_t{bytes_[at_++]} << (8 * i);
    return v;
  }
  // False if a value is too big or a padding bit is set.
  template <typename Cells>
  bool unpack(Cells& cells, int width, uint32_t max) {
    uint32_t buffer = 0;
    int bits = 0;
    bool ok = true;
    for (auto& cell : cells) {
      while (bits < width) {
        buffer |= uint32_t{bytes_[at_++]} << bits;
        bits += 8;
      }
      const uint32_t v = buffer & ((1u << width) - 1);
      ok = ok && v <= max;
      cell = static_cast<typename Cells::value_type>(v);
      buffer >>= width;
      bits -= width;
    }
    return ok && buffer == 0;
  }

 private:
  std::span<const uint8_t> bytes_;
  size_t at_ = 0;
};

bool valid_move(const Move& m) {
  if (m.value == kLogUndo || m.value == kLogKeepPlaying) return m.cell == kNone;
  const int kind = m.value & 0xF0, digit = m.value & 0x0F;
  if (m.cell > 80) return false;
  return m.value == kLogErase || ((kind == 0 || kind == kLogNote || kind == kLogHint) && digit >= 1 && digit <= 9);
}

// Clues must match the solution, and the board must still show every clue.
bool consistent(const Game& g) {
  if (!is_solved_grid(g.solution)) return false;
  const auto keeps_clues = [&](const Grid& values) {
    for (int i = 0; i < 81; i++)
      if (g.clues[i] && values[i] != g.clues[i]) return false;
    return true;
  };
  if (!keeps_clues(g.solution) || !keeps_clues(g.values)) return false;
  return std::all_of(g.undo.begin(), g.undo.end(), [&](const Snapshot& s) { return keeps_clues(s.values); });
}
}  // namespace

uint32_t crc32(std::span<const uint8_t> bytes) {
  uint32_t crc = ~0u;
  for (const uint8_t b : bytes) {
    crc ^= b;
    for (int k = 0; k < 8; k++) crc = crc >> 1 ^ (crc & 1 ? 0xEDB88320u : 0u);
  }
  return ~crc;
}

std::vector<uint8_t> write_header(const Game& g, size_t undo_count, uint32_t body_size) {
  std::vector<uint8_t> out{'S', 'D', 'K', 'U', 1, g.flags, g.difficulty, static_cast<uint8_t>(g.status)};
  put(out, g.day, 4);
  put(out, g.generator_version, 2);
  put(out, g.technique, 1);
  put(out, g.hardest, 1);
  put(out, g.elapsed_s, 4);
  put(out, g.started_ms, 8);
  put(out, g.last_event_ms, 8);
  put(out, g.score, 2);
  put(out, g.mistakes, 2);
  put(out, g.hints, 1);
  put(out, 0, 1);
  put(out, undo_count, 2);
  put(out, g.log.size(), 2);
  put(out, 0, 2);
  put(out, body_size, 4);
  return out;
}

std::vector<uint8_t> export_log(const Game& g) {
  std::vector<uint8_t> out;
  for (const Move& m : g.log) {
    put(out, m.dt_ms, 4);
    out.push_back(m.cell);
    out.push_back(m.value);
  }
  return out;
}

std::vector<uint8_t> export_game(const Game& g) {
  const size_t undo_count = std::min(g.undo.size(), kMaxSavedUndo);
  const size_t body = kFixedBody + undo_count * kSnapshotSize + g.log.size() * kMoveSize;
  std::vector<uint8_t> out = write_header(g, undo_count, static_cast<uint32_t>(body));
  for (const Grid* cells : {&g.clues, &g.solution, &g.values}) pack(out, *cells, 4);
  pack(out, g.notes, 9);
  for (const Grid* cells : {&g.hinted, &g.revealed, &g.awarded}) pack(out, *cells, 1);
  out.insert(out.end(), g.tries.begin(), g.tries.end());
  for (size_t i = g.undo.size() - undo_count; i < g.undo.size(); i++) {
    pack(out, g.undo[i].values, 4);
    pack(out, g.undo[i].notes, 9);
  }
  const std::vector<uint8_t> log = export_log(g);
  out.insert(out.end(), log.begin(), log.end());
  put(out, crc32(out), 4);
  return out;
}

ImportError import_game(std::span<const uint8_t> bytes, Game& out) {
  if (bytes.size() < kMinState || bytes.size() > kMaxState) return ImportError::kCorrupt;
  Reader in(bytes);
  if (in.number(4) != 0x554B4453) return ImportError::kCorrupt;  // "SDKU"
  if (in.number(1) != 1) return ImportError::kVersion;

  Game g;
  g.flags = static_cast<uint8_t>(in.number(1));
  g.difficulty = static_cast<uint8_t>(in.number(1));
  const auto status = static_cast<uint8_t>(in.number(1));
  g.day = static_cast<uint32_t>(in.number(4));
  g.generator_version = static_cast<uint16_t>(in.number(2));
  g.technique = static_cast<uint8_t>(in.number(1));
  g.hardest = static_cast<uint8_t>(in.number(1));
  g.elapsed_s = static_cast<uint32_t>(in.number(4));
  g.started_ms = in.number(8);
  g.last_event_ms = in.number(8);
  g.score = static_cast<uint16_t>(in.number(2));
  g.mistakes = static_cast<uint16_t>(in.number(2));
  g.hints = static_cast<uint8_t>(in.number(1));
  const uint64_t zero_a = in.number(1), undo_count = in.number(2), log_count = in.number(2), zero_b = in.number(2);
  const uint64_t body = in.number(4);

  if (undo_count > kMaxSavedUndo || log_count > kMaxLog) return ImportError::kCorrupt;
  const uint64_t expected = kFixedBody + undo_count * kSnapshotSize + log_count * kMoveSize;
  if (body != expected || bytes.size() != kHeaderSize + expected + 4) return ImportError::kCorrupt;
  if (Reader(bytes.last(4)).number(4) != crc32(bytes.first(bytes.size() - 4))) return ImportError::kCorrupt;

  const bool daily = g.flags & kDaily;
  if (zero_a || zero_b || (g.flags & ~kAllFlags) || g.difficulty > 5 || status > 3 || g.hints > kStartHints ||
      (g.technique >= kPatternTypes && g.technique != kNone) ||
      (g.hardest >= kTechniqueLevels.size() && g.hardest != kNestedGuessing && g.hardest != kNone) ||
      (daily ? !is_date(g.day) : g.day != 0 || log_count != 0 || (g.flags & kOneMistake))) {
    return ImportError::kCorrupt;
  }
  g.status = static_cast<Status>(status);

  bool ok = in.unpack(g.clues, 4, 9) && in.unpack(g.solution, 4, 9) && in.unpack(g.values, 4, 9) &&
            in.unpack(g.notes, 9, 511) && in.unpack(g.hinted, 1, 1) && in.unpack(g.revealed, 1, 1) &&
            in.unpack(g.awarded, 1, 1);
  if (!ok) return ImportError::kCorrupt;
  for (uint8_t& t : g.tries) t = static_cast<uint8_t>(in.number(1));
  g.undo.resize(undo_count);
  for (Snapshot& s : g.undo) ok = ok && in.unpack(s.values, 4, 9) && in.unpack(s.notes, 9, 511);
  if (!ok) return ImportError::kCorrupt;
  g.log.resize(log_count);
  for (Move& m : g.log) {
    m.dt_ms = static_cast<uint32_t>(in.number(4));
    m.cell = static_cast<uint8_t>(in.number(1));
    m.value = static_cast<uint8_t>(in.number(1));
    if (!valid_move(m)) return ImportError::kCorrupt;
  }
  if (!consistent(g)) return ImportError::kCorrupt;
  out = std::move(g);
  return ImportError::kOk;
}

}  // namespace sudoku
