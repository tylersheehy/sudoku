// Plain C functions exported by rules/api.cpp for WebAssembly (Chrome) and Swift (iPhone).
// Text functions write UTF-8 into `out` (never null-terminated beyond length) and return the byte count,
// or a negative error code: -1 bad argument, -2 buffer too small.
#ifndef RULES_API_H
#define RULES_API_H
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Levels & time
int32_t rules_level_total(int32_t level, int32_t points);
int32_t rules_level_multiplier_text(int32_t level, uint8_t* out, uint32_t cap);
int32_t rules_format_time(int32_t seconds, uint8_t* out, uint32_t cap);
int32_t rules_count_word(int32_t n, const uint8_t* word, uint32_t word_len, uint8_t* out, uint32_t cap);

// Dates & streaks
int32_t rules_day_number(double epoch_ms);
int32_t rules_day_before(int32_t day);
int32_t rules_daily_level(int32_t day);
int32_t rules_week_of(int32_t day, int32_t* out7);
double rules_ms_to_next_day(double now_ms);
int32_t rules_until_next(double now_ms, uint8_t* out, uint32_t cap);
int32_t rules_streak_current(int32_t streak_day, int32_t streak_count, int32_t today);
// Writes updated {day, count, best} into out3.
int32_t rules_streak_add(int32_t streak_day, int32_t streak_count, int32_t streak_best, int32_t day, int32_t* out3);

// Ranks
// Writes {rank, division, into, has_next} into out4.
int32_t rules_rank_of(int32_t points, int32_t* out4);
int32_t rules_rank_name(int32_t points, uint8_t* out, uint32_t cap);
int32_t rules_points_to_next(int32_t points, uint8_t* out, uint32_t cap);
int32_t rules_placement_progress(int32_t games_left, int32_t losses, int32_t after, uint8_t* out, uint32_t cap);
int32_t rules_placement_stakes(int32_t points, int32_t losses, uint8_t* out, uint32_t cap);
int32_t rules_first_games_text(int32_t points, int32_t placements_left, int32_t placement_active, int32_t games_left,
                               int32_t losses, uint8_t* out, uint32_t cap);
int32_t rules_decay_text(int32_t points, int32_t lost, double starts_at_ms, int32_t soon, double now_ms, uint8_t* out,
                         uint32_t cap);
int32_t rules_signed_points(int32_t n, uint8_t* out, uint32_t cap);
int32_t rules_rank_change_text(int32_t won, int32_t change, uint8_t* out, uint32_t cap);
int32_t rules_rank_news_text(int32_t won, int32_t before, int32_t after, int32_t change, int32_t was_placement,
                             int32_t placement_active, uint8_t* out, uint32_t cap);
int32_t rules_rank_loss_text(const uint8_t* reason, uint32_t reason_len, int32_t one_mistake, uint8_t* out,
                             uint32_t cap);
int32_t rules_rank_after_text(int32_t points, int32_t placements_left, int32_t was_placement, int32_t placement_active,
                              int32_t games_left, int32_t losses, uint8_t* out, uint32_t cap);
int32_t rules_rank_start_text(int32_t level, uint8_t* out, uint32_t cap);

// Game messages (bold_html: 0 = **markdown**, 1 = <b>html</b>)
int32_t rules_hint_text(int32_t cell, int32_t digit, int32_t technique, int32_t unit, uint8_t* out, uint32_t cap);
int32_t rules_solved_text(int32_t level, int32_t raw_score, int32_t seconds, int32_t mistakes, int32_t hints_left,
                          int32_t day, int32_t place, int32_t streak, int32_t bold_html, uint8_t* out, uint32_t cap);
int32_t rules_practice_solved_text(int32_t seconds, int32_t mistakes, int32_t bold_html, uint8_t* out, uint32_t cap);
int32_t rules_gave_up_text(uint8_t* out, uint32_t cap);

// Save inspection & sync decisions
// Writes 12 int64_t values:
// [level, day, status, started_ms, last_move_ms, elapsed_s, hints, mistakes, practice_tech, flags_bits, moves_off,
//  moves_len]
// flags_bits: bit 0 = too_many_moves, bit 1 = touched. Returns 0 on valid save, -1 on invalid.
int32_t rules_read_save_meta(const uint8_t* bytes, uint32_t len, int64_t* out12);
// Returns 0 = keep both, 1 = keep cloud, 2 = keep local.
int32_t rules_choose_sync_copy(int32_t flags, int32_t known_rev, double known_edited_ms, double local_edited_ms,
                               int32_t local_day, int32_t cloud_rev, double cloud_edited_ms, int32_t cloud_day,
                               double clock_offset_ms);

// Completion waves, share cards & friend challenges
// Houses: bits 0..8 rows, 9..17 columns, 18..26 boxes. Digits: bits 0..8 for digits 1..9.
uint32_t rules_completed_houses(const uint8_t* before81, const uint8_t* after81, const uint8_t* solution81);
uint32_t rules_completed_digits(const uint8_t* before81, const uint8_t* after81, const uint8_t* solution81);
int32_t rules_daily_share_card(int32_t day, int32_t level, int32_t seconds, int32_t mistakes, int32_t hints_used,
                               int32_t streak, const uint8_t* clues81, const uint8_t* hinted81, uint8_t* out,
                               uint32_t cap);
int32_t rules_ranked_share_card(int32_t points, int32_t change, int32_t level, int32_t seconds, int32_t streak,
                                int32_t won, int32_t promoted, uint8_t* out, uint32_t cap);
int32_t rules_encode_challenge(int32_t level, const uint8_t* clues81, int32_t target_seconds, uint8_t* out,
                               uint32_t cap);
// Writes 81 clues, 81 solution digits, and {level, target_seconds}. Returns 0 if valid & uniquely solvable, else -1.
int32_t rules_decode_challenge(const uint8_t* code, uint32_t code_len, uint8_t* out_clues81, uint8_t* out_solution81,
                               int32_t* out_meta2);

#ifdef __cplusplus
}
#endif
#endif
