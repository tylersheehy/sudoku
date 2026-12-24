// Saved-game header reading and cloud-sync conflict resolution (see background/saved-games.js, cloud-sync.js).
#include <algorithm>
#include "rules.hpp"

namespace rules {
namespace {
constexpr size_t kHeaderSize = 52;
constexpr size_t kSmallestSave = 385;
constexpr size_t kFixedBody = 329;
constexpr size_t kSnapshotSize = 133;
constexpr size_t kMoveSize = 6;

uint64_t read_le(std::span<const uint8_t> b, size_t at, int width) {
  uint64_t v = 0;
  for (int i = 0; i < width; i++) v |= uint64_t(b[at + size_t(i)]) << (8 * i);
  return v;
}
}  // namespace

SaveMeta read_save_meta(std::span<const uint8_t> bytes) {
  SaveMeta m;
  if (bytes.size() < kSmallestSave) return m;
  if (bytes[0] != 'S' || bytes[1] != 'D' || bytes[2] != 'K' || bytes[3] != 'U') return m;
  if (bytes[4] != 1 || bytes[6] >= kLevelCount || bytes[7] > 3) return m;
  const size_t undo_count = size_t(read_le(bytes, 42, 2));
  const size_t move_count = size_t(read_le(bytes, 44, 2));
  const size_t moves_at = kHeaderSize + kFixedBody + undo_count * kSnapshotSize;
  const size_t moves_len = move_count * kMoveSize;
  if (bytes.size() != moves_at + moves_len + 4) return m;

  m.valid = true;
  m.level = int(bytes[6]);
  m.day = int(read_le(bytes, 8, 4));
  m.status = int(bytes[7]);
  m.started_ms = int64_t(read_le(bytes, 20, 8));
  m.last_move_ms = int64_t(read_le(bytes, 28, 8));
  m.elapsed_s = int(read_le(bytes, 16, 4));
  m.hints = int(bytes[40]);
  m.mistakes = int(read_le(bytes, 38, 2));
  m.practice_technique = (bytes[5] & 4) != 0 && bytes[14] < kTechniqueCount ? int(bytes[14]) : -1;
  m.too_many_moves = (bytes[5] & 16) != 0;
  m.touched = undo_count > 0 || m.hints < 3 || m.status != 0;
  m.moves_offset = int(moves_at);
  m.moves_length = int(moves_len);
  return m;
}

int save_seconds(const SaveMeta& meta, int64_t now_ms) {
  if (meta.day <= 0) return meta.elapsed_s;
  const int64_t end = (meta.status == 1 || meta.status == 3) ? meta.last_move_ms : now_ms;
  if (end <= meta.started_ms) return 0;
  return int((end - meta.started_ms) / 1000);
}

SyncKeep choose_sync_copy(const SyncSlotInput& in) {
  const SyncKeep changed =
      in.local_edited_ms > (in.has_known ? in.known_edited_ms : 0) ? SyncKeep::kLocal : SyncKeep::kBoth;
  if (!in.has_cloud) return changed;
  const bool is_new = !in.has_known || in.cloud_revision != in.known_revision;
  if (in.is_daily) {
    // Only the latest day's puzzle of each level is kept. Finishing an earlier one here must not replace it there.
    if (in.cloud_day < in.local_day) return changed;
    if (in.cloud_day > in.local_day) return is_new ? SyncKeep::kCloud : SyncKeep::kBoth;
    if (in.local_edited_ms == 0) return SyncKeep::kCloud;  // the same puzzle, only just opened here
  }
  if (!is_new) return changed;
  if (in.is_progress && !in.has_known) return SyncKeep::kCloud;  // the first time on this device
  if (changed == SyncKeep::kBoth || in.cloud_edited_ms >= in.local_edited_ms + in.clock_offset_ms) {
    return SyncKeep::kCloud;
  }
  return SyncKeep::kLocal;
}

}  // namespace rules
