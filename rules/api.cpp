// Plain C exports for shared rules (WebAssembly and Swift). Same caller-owned buffer contract as engine/api.cpp.
#include <algorithm>
#include "rules-api.h"
#include "rules.hpp"

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define RULES_API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define RULES_API extern "C"
#endif

namespace {
enum : int32_t { kBadArg = -1, kTooSmall = -2 };

int32_t copy_text(const std::string& text, uint8_t* out, uint32_t cap) {
  if (!out) return kBadArg;
  if (text.size() > cap) return kTooSmall;
  if (!text.empty()) std::copy(text.begin(), text.end(), out);
  return static_cast<int32_t>(text.size());
}
}  // namespace

RULES_API int32_t rules_level_total(int32_t level, int32_t points) {
  if (level < 0 || level >= rules::kLevelCount) return kBadArg;
  return rules::level_total(level, points);
}

RULES_API int32_t rules_format_time(int32_t seconds, uint8_t* out, uint32_t cap) {
  return copy_text(rules::format_time(seconds), out, cap);
}

RULES_API int32_t rules_day_number(double epoch_ms) { return rules::day_number(static_cast<int64_t>(epoch_ms)); }

RULES_API int32_t rules_day_before(int32_t day) { return rules::day_before(day); }

RULES_API int32_t rules_daily_level(int32_t day) { return rules::daily_level(day); }

RULES_API int32_t rules_week_of(int32_t day, int32_t* out7) {
  if (!out7) return kBadArg;
  const auto w = rules::week_of(day);
  for (size_t i = 0; i < 7; i++) out7[i] = w[i];
  return 7;
}

RULES_API double rules_ms_to_next_day(double now_ms) {
  return static_cast<double>(rules::ms_to_next_day(static_cast<int64_t>(now_ms)));
}

RULES_API int32_t rules_until_next(double now_ms, uint8_t* out, uint32_t cap) {
  return copy_text(rules::until_next_text(static_cast<int64_t>(now_ms)), out, cap);
}

RULES_API int32_t rules_streak_current(int32_t streak_day, int32_t streak_count, int32_t today) {
  return rules::streak_current({streak_day, streak_count, 0}, today);
}

RULES_API int32_t rules_streak_add(int32_t streak_day, int32_t streak_count, int32_t streak_best, int32_t day,
                                   int32_t* out3) {
  if (!out3) return kBadArg;
  const auto next = rules::streak_add({streak_day, streak_count, streak_best}, day);
  out3[0] = next.day;
  out3[1] = next.count;
  out3[2] = next.best;
  return 0;
}

RULES_API int32_t rules_rank_of(int32_t points, int32_t* out4) {
  if (!out4) return kBadArg;
  const auto info = rules::rank_of(points);
  out4[0] = info.rank;
  out4[1] = info.division;
  out4[2] = info.into;
  out4[3] = info.next.empty() ? 0 : 1;
  return 0;
}

RULES_API int32_t rules_rank_name(int32_t points, uint8_t* out, uint32_t cap) {
  return copy_text(rules::rank_of(points).name, out, cap);
}

RULES_API int32_t rules_points_to_next(int32_t points, uint8_t* out, uint32_t cap) {
  return copy_text(rules::points_to_next(points), out, cap);
}

RULES_API int32_t rules_placement_progress(int32_t games_left, int32_t losses, int32_t after, uint8_t* out,
                                           uint32_t cap) {
  return copy_text(rules::placement_progress({true, games_left, losses}, after != 0), out, cap);
}

RULES_API int32_t rules_placement_stakes(int32_t points, int32_t losses, uint8_t* out, uint32_t cap) {
  rules::RankedPlayerInfo p;
  p.points = points;
  p.placement = {true, 0, losses};
  return copy_text(rules::placement_stakes(p), out, cap);
}

RULES_API int32_t rules_decay_text(int32_t points, int32_t lost, double starts_at_ms, int32_t soon, double now_ms,
                                   uint8_t* out, uint32_t cap) {
  rules::RankedPlayerInfo p;
  p.points = points;
  p.decay = {true, static_cast<int64_t>(starts_at_ms), lost};
  return copy_text(rules::decay_text(p, soon != 0, static_cast<int64_t>(now_ms)), out, cap);
}

RULES_API int32_t rules_rank_start_text(int32_t level, uint8_t* out, uint32_t cap) {
  return copy_text(rules::rank_start_text(level), out, cap);
}

RULES_API int32_t rules_hint_text(int32_t cell, int32_t digit, int32_t technique, int32_t unit, uint8_t* out,
                                  uint32_t cap) {
  return copy_text(rules::hint_text(cell, digit, technique, unit), out, cap);
}

RULES_API int32_t rules_solved_text(int32_t level, int32_t raw_score, int32_t seconds, int32_t mistakes,
                                    int32_t hints_left, int32_t day, int32_t place, int32_t streak, int32_t bold_html,
                                    uint8_t* out, uint32_t cap) {
  const auto style = bold_html != 0 ? rules::BoldStyle::kHtml : rules::BoldStyle::kMarkdown;
  return copy_text(rules::solved_text(level, raw_score, seconds, mistakes, hints_left, day, place, streak, style), out,
                   cap);
}

RULES_API int32_t rules_practice_solved_text(int32_t seconds, int32_t mistakes, int32_t bold_html, uint8_t* out,
                                             uint32_t cap) {
  const auto style = bold_html != 0 ? rules::BoldStyle::kHtml : rules::BoldStyle::kMarkdown;
  return copy_text(rules::practice_solved_text(seconds, mistakes, style), out, cap);
}

RULES_API int32_t rules_read_save_meta(const uint8_t* bytes, uint32_t len, int64_t* out12) {
  if (!bytes || !out12) return kBadArg;
  const auto m = rules::read_save_meta({bytes, len});
  if (!m.valid) return kBadArg;
  out12[0] = m.level;
  out12[1] = m.day;
  out12[2] = m.status;
  out12[3] = m.started_ms;
  out12[4] = m.last_move_ms;
  out12[5] = m.elapsed_s;
  out12[6] = m.hints;
  out12[7] = m.mistakes;
  out12[8] = m.practice_technique;
  out12[9] = (m.too_many_moves ? 1 : 0) | (m.touched ? 2 : 0);
  out12[10] = m.moves_offset;
  out12[11] = m.moves_length;
  return 0;
}

RULES_API int32_t rules_choose_sync_copy(int32_t flags, int32_t known_rev, double known_edited_ms,
                                         double local_edited_ms, int32_t local_day, int32_t cloud_rev,
                                         double cloud_edited_ms, int32_t cloud_day, double clock_offset_ms) {
  rules::SyncSlotInput in;
  in.is_daily = (flags & 1) != 0;
  in.is_progress = (flags & 2) != 0;
  in.has_known = (flags & 4) != 0;
  in.has_cloud = (flags & 8) != 0;
  in.known_revision = known_rev;
  in.known_edited_ms = static_cast<int64_t>(known_edited_ms);
  in.local_edited_ms = static_cast<int64_t>(local_edited_ms);
  in.local_day = local_day;
  in.cloud_revision = cloud_rev;
  in.cloud_edited_ms = static_cast<int64_t>(cloud_edited_ms);
  in.cloud_day = cloud_day;
  in.clock_offset_ms = static_cast<int64_t>(clock_offset_ms);
  return static_cast<int32_t>(rules::choose_sync_copy(in));
}
