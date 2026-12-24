// UTC daily dates, week progression and daily streak rules (see shared/daily-dates.js).
#include <algorithm>
#include <chrono>
#include <cmath>
#include "rules.hpp"

namespace rules {
namespace {
using namespace std::chrono;

// Sunday first, matching Date.getUTCDay(): Evil on Sunday, Easy Mon/Tue, Medium Wed/Thu, Hard Fri, Expert Sat.
constexpr std::array<int, 7> kWeekLevels{4, 0, 0, 1, 1, 2, 3};

sys_days to_sys_days(int day) { return year(day / 10000) / unsigned(day / 100 % 100) / unsigned(day % 100); }

int from_sys_days(sys_days d) {
  const year_month_day ymd(d);
  return int(ymd.year()) * 10000 + int(unsigned(ymd.month())) * 100 + int(unsigned(ymd.day()));
}
}  // namespace

int day_number(int64_t epoch_ms) {
  const auto d = floor<days>(sys_time<milliseconds>(milliseconds(epoch_ms)));
  return from_sys_days(d);
}

int day_before(int day) { return from_sys_days(to_sys_days(day) - days(1)); }

int daily_level(int day) {
  const weekday wd(to_sys_days(day));
  return kWeekLevels[wd.c_encoding()];  // 0 = Sunday .. 6 = Saturday
}

std::array<int, 7> week_of(int day) {
  const sys_days d = to_sys_days(day);
  const int offset = (int(weekday(d).c_encoding()) + 6) % 7;  // Monday = 0 .. Sunday = 6
  const sys_days monday = d - days(offset);
  std::array<int, 7> out{};
  for (int i = 0; i < 7; i++) out[size_t(i)] = from_sys_days(monday + days(i));
  return out;
}

int64_t ms_to_next_day(int64_t now_ms) {
  const int64_t mod = ((now_ms % kDayMs) + kDayMs) % kDayMs;
  return kDayMs - mod;
}

std::string until_next_text(int64_t now_ms) {
  const int64_t left_ms = ms_to_next_day(now_ms);
  const int minutes = int((left_ms + 59'999) / 60'000);
  const int hours = minutes / 60;
  const int mins = minutes % 60;
  if (hours > 0) return std::to_string(hours) + " h " + std::to_string(mins) + " min";
  return std::to_string(mins) + " min";
}

int streak_current(const Streak& streak, int today) {
  if (streak.count <= 0) return 0;
  return (streak.day == today || streak.day == day_before(today)) ? streak.count : 0;
}

Streak streak_add(const Streak& streak, int day) {
  if (streak.day >= day && streak.count > 0) return streak;
  const int count = streak_current(streak, day) + 1;
  return Streak{day, count, std::max(streak.best, count)};
}

}  // namespace rules
