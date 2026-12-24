// Shared game rules: levels, dates, streaks, scores, statistics, ranks, wording, lesson explanations and sync
// decisions. Pure C++20 with no files, network or system clock so Chrome (WebAssembly) and iPhone (Swift) always agree.
#pragma once
#include <array>
#include <cstdint>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace rules {

inline constexpr int kLevelCount = 6;
inline constexpr int kTechniqueCount = 12;
inline constexpr int kMaxScores = 50;
inline constexpr int kRankCount = 8;
inline constexpr int kDivisionsPerRank = 3;
inline constexpr int kPlacementGames = 5;
inline constexpr int kPlacementLosses = 3;
inline constexpr int kPlacementTop = 1199;
inline constexpr int64_t kDayMs = 86'400'000;

/* ---------- Levels and scores (scores.cpp) ---------- */
struct LevelInfo {
  const char* key;
  const char* label;
  int multiplier_tenths;  // 10 = 1x, 15 = 1.5x, ..., 50 = 5x
};

const LevelInfo& level_info(int level);
int level_from_key(std::string_view key);
int level_total(int level, int points);
std::string level_multiplier_text(int level);

std::string format_time(int seconds);
std::string count_word(int n, std::string_view word);
std::string format_int(int64_t n);

struct ScoreEntry {
  std::string id;
  int score = 0;
  int level = 0;
  int seconds = 0;
  int mistakes = 0;
  int hints = 0;
  std::string date;
};

// Inserts `entry` into `scores` (sorted by highest score, then fastest time, capped at 50).
// Returns 1-based place in the list, or 0 if it did not make the top 50.
int add_score(std::vector<ScoreEntry>& scores, const ScoreEntry& entry);

struct LevelStats {
  int started = 0;
  int solved = 0;
  int perfect = 0;
  int best = 0;
  int fastest = 0;
  int total_time = 0;
};

struct StatsSummary {
  int started = 0;
  int solved = 0;
  int perfect = 0;
  int best = 0;
  int fastest = 0;
  int total_time = 0;
  bool missing_starts = false;
  double win_rate = 0.0;
  int average = 0;
};

void stats_add_start(std::array<LevelStats, kLevelCount>& stats, int level);
void stats_add_win(std::array<LevelStats, kLevelCount>& stats, const ScoreEntry& entry);
StatsSummary stats_summary(const std::array<LevelStats, kLevelCount>& stats, uint32_t level_mask);

/* ---------- Dates and streaks (dates.cpp) ---------- */
struct Streak {
  int day = 0;
  int count = 0;
  int best = 0;
};

int day_number(int64_t epoch_ms);
int day_before(int day);
int daily_level(int day);
std::array<int, 7> week_of(int day);
int64_t ms_to_next_day(int64_t now_ms);
std::string until_next_text(int64_t now_ms);
int streak_current(const Streak& streak, int today);
Streak streak_add(const Streak& streak, int day);

/* ---------- Ranks (ranks.cpp) ---------- */
struct RankInfo {
  int rank = 0;      // 0 (Bronze) .. 7 (Legend)
  int division = 0;  // 0 (I) .. 2 (III)
  int into = 0;      // 0 .. 100
  std::string name;
  std::string next;  // empty at Legend III
};

struct Placement {
  bool active = false;
  int games_left = 0;
  int losses = 0;
};

struct Decay {
  bool active = false;
  int64_t starts_at_ms = 0;
  int lost = 0;
};

struct RankedPlayerInfo {
  int points = 0;
  int wins = 0;
  int losses = 0;
  int streak = 0;
  int placements_left = 0;
  int can_choose = -1;  // -1 = unknown, 0 = false, 1 = true
  Placement placement;
  Decay decay;
};

struct RankedResultInfo {
  bool won = false;
  std::string reason;
  int before = 0;
  int change = 0;
  bool doubled = false;
  bool was_placement = false;
  RankedPlayerInfo player;
};

const char* rank_name(int rank);
int rank_puzzle_level(int rank);
RankInfo rank_of(int points);
bool may_choose_rank(const RankedPlayerInfo& player);
std::string points_to_next(int points);
std::string placement_progress(const Placement& p, bool after = false);
std::string placement_stakes(const RankedPlayerInfo& player);
std::string first_games_text(const RankedPlayerInfo& player);
std::string decay_text(const RankedPlayerInfo& player, bool soon, int64_t now_ms);
std::string signed_points(int n);
std::string rank_change_text(const RankedResultInfo& result);
std::string rank_news_text(const RankedResultInfo& result);
std::string rank_loss_text(std::string_view reason, bool one_mistake);
std::string rank_after_text(const RankedResultInfo& result);
std::string rank_start_text(int level);

/* ---------- Game and lesson wording (text.cpp) ---------- */
enum class BoldStyle { kMarkdown, kHtml };

std::string cell_name(int cell);
std::string unit_name(int unit);
std::string hint_text(int cell, int digit, int technique, int unit);
std::string solved_text(int level, int raw_score, int seconds, int mistakes, int hints_left, int day, int place,
                        int streak, BoldStyle style);
std::string practice_solved_text(int seconds, int mistakes, BoldStyle style);
std::string gave_up_text();

struct LessonTraceLink {
  int cell = -1;
  int unit = -1;
  int digit = 0;
  bool none = false;
};

struct LessonPattern {
  int type = 0;  // 0..11 matching engine PatternType
  int digit = 0;
  int unit = 0;
  int box = 0;
  bool by_row = false;
  int pivot = 0;
  std::array<int, 2> wings{-1, -1};
  int mask = 0;
  std::vector<int> cells;
  std::vector<int> lines;
  std::vector<LessonTraceLink> trace;
};

struct LessonElim {
  int cell = 0;
  int digit = 0;
};

struct LessonDescription {
  std::string pattern;
  std::string result;
};

LessonDescription describe_lesson(const LessonPattern& pat, std::span<const uint16_t, 81> cand,
                                  std::span<const LessonElim> elims, int placed_cell, int placed_digit,
                                  BoldStyle style);

/* ---------- Save inspection and sync decisions (sync.cpp) ---------- */
struct SaveMeta {
  bool valid = false;
  int level = 0;
  int day = 0;
  int status = 0;  // 0 playing, 1 won, 2 failed, 3 gaveup
  int64_t started_ms = 0;
  int64_t last_move_ms = 0;
  int elapsed_s = 0;
  int hints = 0;
  int mistakes = 0;
  int practice_technique = -1;  // -1 if not practice
  bool too_many_moves = false;
  bool touched = false;
  int moves_offset = 0;
  int moves_length = 0;
};

enum class SyncKeep : int32_t { kBoth = 0, kCloud = 1, kLocal = 2 };

struct SyncSlotInput {
  bool is_daily = false;
  bool is_progress = false;
  bool has_known = false;
  int known_revision = 0;
  int64_t known_edited_ms = 0;
  int64_t local_edited_ms = 0;
  int local_day = 0;
  bool has_cloud = false;
  int cloud_revision = 0;
  int64_t cloud_edited_ms = 0;
  int cloud_day = 0;
  int64_t clock_offset_ms = 0;
};

SaveMeta read_save_meta(std::span<const uint8_t> bytes);
int save_seconds(const SaveMeta& meta, int64_t now_ms);
SyncKeep choose_sync_copy(const SyncSlotInput& in);

/* ---------- Completion waves, share cards and friend challenges (share.cpp) ---------- */
struct ChallengeData {
  bool valid = false;
  int level = 0;
  int target_seconds = 0;
  std::array<uint8_t, 81> clues{};
  std::array<uint8_t, 81> solution{};
};

// Bits 0..8 rows, 9..17 columns, 18..26 boxes, 27..35 digits 1..9 completed between `before` and `after`.
uint64_t completed_units(std::span<const uint8_t, 81> before, std::span<const uint8_t, 81> after,
                         std::span<const uint8_t, 81> solution);
std::string daily_share_card(int day, int level, int seconds, int mistakes, int hints_used, int streak,
                             std::span<const uint8_t, 81> clues, std::span<const uint8_t, 81> hinted);
std::string ranked_share_card(int points, int change, int level, int seconds, int streak, bool won, bool promoted);
std::string encode_challenge(int level, std::span<const uint8_t, 81> clues, int target_seconds);
ChallengeData decode_challenge(std::string_view code);

}  // namespace rules
