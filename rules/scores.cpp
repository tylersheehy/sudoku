// Difficulty levels, time formatting, top-50 high scores and per-level statistics (see shared/levels.js, scores.js).
#include <algorithm>
#include <cmath>
#include "rules.hpp"

namespace rules {
namespace {
constexpr std::array<LevelInfo, kLevelCount> kLevels{{
    {"easy", "Easy", 10},
    {"medium", "Medium", 15},
    {"hard", "Hard", 20},
    {"expert", "Expert", 30},
    {"evil", "Evil", 40},
    {"insane", "Insane", 50},
}};
}  // namespace

const LevelInfo& level_info(int level) {
  const int clamped = std::clamp(level, 0, kLevelCount - 1);
  return kLevels[size_t(clamped)];
}

int level_from_key(std::string_view key) {
  for (int i = 0; i < kLevelCount; i++) {
    if (key == kLevels[size_t(i)].key) return i;
  }
  return -1;
}

int level_total(int level, int points) {
  const double mult = double(level_info(level).multiplier_tenths) / 10.0;
  return int(std::llround(double(points) * mult));
}

std::string level_multiplier_text(int level) {
  const int tenths = level_info(level).multiplier_tenths;
  if (tenths % 10 == 0) return "\xC3\x97" + std::to_string(tenths / 10);
  return "\xC3\x97" + std::to_string(tenths / 10) + "." + std::to_string(tenths % 10);
}

std::string format_time(int seconds) {
  if (seconds < 0) seconds = 0;
  const auto two = [](int n) { return (n < 10 ? "0" : "") + std::to_string(n); };
  const int hours = seconds / 3600;
  const int mins = (seconds % 3600) / 60;
  const int secs = seconds % 60;
  return (hours > 0 ? std::to_string(hours) + ":" : "") + two(mins) + ":" + two(secs);
}

std::string count_word(int n, std::string_view word) {
  return std::to_string(n) + " " + std::string(word) + (n == 1 ? "" : "s");
}

std::string format_int(int64_t n) {
  const bool neg = n < 0;
  std::string raw = std::to_string(neg ? -n : n);
  std::string out;
  for (size_t i = 0; i < raw.size(); i++) {
    if (i > 0 && (raw.size() - i) % 3 == 0) out += ',';
    out += raw[i];
  }
  return neg ? "-" + out : out;
}

int add_score(std::vector<ScoreEntry>& scores, const ScoreEntry& entry) {
  scores.push_back(entry);
  std::stable_sort(scores.begin(), scores.end(), [](const ScoreEntry& a, const ScoreEntry& b) {
    if (a.score != b.score) return a.score > b.score;
    return a.seconds < b.seconds;
  });
  if (scores.size() > size_t(kMaxScores)) scores.resize(size_t(kMaxScores));
  for (size_t i = 0; i < scores.size(); i++) {
    if (scores[i].id == entry.id) return int(i) + 1;
  }
  return 0;
}

void stats_add_start(std::array<LevelStats, kLevelCount>& stats, int level) {
  if (level >= 0 && level < kLevelCount) stats[size_t(level)].started++;
}

void stats_add_win(std::array<LevelStats, kLevelCount>& stats, const ScoreEntry& entry) {
  if (entry.level < 0 || entry.level >= kLevelCount) return;
  LevelStats& s = stats[size_t(entry.level)];
  s.solved++;
  if (entry.mistakes == 0) s.perfect++;
  s.best = std::max(s.best, entry.score);
  s.fastest = s.fastest == 0 ? entry.seconds : std::min(s.fastest, entry.seconds);
  s.total_time += entry.seconds;
}

StatsSummary stats_summary(const std::array<LevelStats, kLevelCount>& stats, uint32_t level_mask) {
  StatsSummary sum;
  for (int i = 0; i < kLevelCount; i++) {
    if ((level_mask & (1u << i)) == 0) continue;
    const LevelStats& s = stats[size_t(i)];
    if (s.started == 0 && s.solved == 0 && s.perfect == 0 && s.best == 0 && s.fastest == 0 && s.total_time == 0) {
      continue;
    }
    if (s.started < s.solved) sum.missing_starts = true;
    sum.started += std::max(s.started, s.solved);
    sum.solved += s.solved;
    sum.perfect += s.perfect;
    sum.best = std::max(sum.best, s.best);
    if (s.fastest > 0) sum.fastest = sum.fastest > 0 ? std::min(sum.fastest, s.fastest) : s.fastest;
    sum.total_time += s.total_time;
  }
  sum.win_rate = sum.started > 0 ? double(sum.solved) / double(sum.started) : 0.0;
  sum.average = sum.solved > 0 ? int(std::llround(double(sum.total_time) / double(sum.solved))) : 0;
  return sum;
}

}  // namespace rules
