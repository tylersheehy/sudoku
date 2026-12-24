// Ranks, placement wording, decay messages and ranked results (see shared/ranks.js, game/ranked-game.js).
#include <algorithm>
#include <cmath>
#include "rules.hpp"

namespace rules {
namespace {
constexpr std::array<const char*, kRankCount> kRankNames{
    "Bronze", "Silver", "Gold", "Emerald", "Diamond", "Master", "Grandmaster", "Legend",
};
constexpr std::array<const char*, kDivisionsPerRank> kDivisions{"I", "II", "III"};
constexpr std::array<int, kRankCount> kRankLevels{0, 1, 2, 3, 4, 5, 5, 5};
constexpr int kLastStep = kRankCount * kDivisionsPerRank - 1;

std::string step_label(int step) {
  return std::string(kRankNames[size_t(step / 3)]) + " " + kDivisions[size_t(step % 3)];
}
}  // namespace

const char* rank_name(int rank) { return kRankNames[size_t(std::clamp(rank, 0, kRankCount - 1))]; }

int rank_puzzle_level(int rank) { return kRankLevels[size_t(std::clamp(rank, 0, kRankCount - 1))]; }

RankInfo rank_of(int points) {
  const int step = std::min(kLastStep, std::max(0, points / 100));
  RankInfo info;
  info.rank = step / 3;
  info.division = step % 3;
  info.into = std::min(100, points - step * 100);
  info.name = step_label(step);
  if (step < kLastStep) info.next = step_label(step + 1);
  return info;
}

bool may_choose_rank(const RankedPlayerInfo& player) {
  if (player.can_choose >= 0) return player.can_choose != 0;
  return player.wins == 0 && player.losses == 0;
}

std::string points_to_next(int points) {
  const RankInfo info = rank_of(points);
  if (info.next.empty()) return "The top division. Your points have no limit.";
  return count_word(100 - info.into, "point") + " to " + info.next;
}

std::string placement_progress(const Placement& p, bool after) {
  if (after || p.losses >= kPlacementLosses) return count_word(p.games_left, "game") + " to go";
  return "game " + std::to_string(kPlacementGames + 1 - p.games_left) + " of " + std::to_string(kPlacementGames);
}

std::string placement_stakes(const RankedPlayerInfo& player) {
  const int left = kPlacementLosses - (player.placement.active ? player.placement.losses : 0);
  if (left > 0) {
    return left == 1 ? "One more loss moves you down a rank."
                     : std::to_string(left) + " more losses would move you down a rank.";
  }
  return rank_of(player.points).rank > 0 ? "Each loss now moves you down a rank."
                                         : "You are in the lowest rank, so a loss costs nothing.";
}

std::string first_games_text(const RankedPlayerInfo& player) {
  if (player.placement.active) {
    return "Placement: " + placement_progress(player.placement, false) + ". Wins count double. " +
           placement_stakes(player);
  }
  if (player.placements_left <= 0) return "";
  return "In your first 5 games, wins count double and losses cost nothing. " + std::to_string(player.placements_left) +
         " to go.";
}

std::string decay_text(const RankedPlayerInfo& player, bool soon, int64_t now_ms) {
  if (!player.decay.active) return "";
  if (player.decay.lost > 0) {
    const std::string lost = "You lost " + std::to_string(player.decay.lost) + " points by not playing.";
    return player.points >= 1200 ? lost + " Finish a ranked game to stop losing 10 a day."
                                 : lost + " You won\xE2\x80\x99t lose any more in Emerald.";
  }
  const int days = int(std::floor(double(player.decay.starts_at_ms - now_ms) / double(kDayMs)));
  if (soon && days >= 7) return "";
  const std::string when = days < 1 ? "today" : days == 1 ? "within a day" : "within " + std::to_string(days) + " days";
  return "Finish a ranked game " + when + " to keep your points.";
}

std::string signed_points(int n) {
  if (n > 0) return "+" + std::to_string(n);
  if (n < 0) return "\xE2\x88\x92" + std::to_string(-n);  // U+2212 minus sign
  return "0";
}

std::string rank_change_text(const RankedResultInfo& result) {
  if (result.change == 0 && !result.won) return "No points lost";
  return signed_points(result.change) + (std::abs(result.change) == 1 ? " point" : " points");
}

std::string rank_news_text(const RankedResultInfo& result) {
  const std::string was = rank_of(result.before).name;
  const std::string now = rank_of(result.player.points).name;
  if (result.was_placement && !result.player.placement.active) return "Placed in " + now;
  if (was == now || result.change == 0) return "";
  return result.change > 0 ? "Promoted to " + now : "You are now in " + now;
}

std::string rank_loss_text(std::string_view reason, bool one_mistake) {
  if (reason == "gave up") return "You gave up. The solution is on the board.";
  if (reason == "out of time") return "The game was not finished within a day.";
  return one_mistake ? "A wrong digit ended the game." : "Three mistakes ended the game.";
}

std::string rank_after_text(const RankedResultInfo& result) {
  if (result.was_placement && result.player.points == kPlacementTop) {
    return "Emerald III is the highest rank a placement can reach.";
  }
  if (result.player.placement.active) {
    return "Placement: " + placement_progress(result.player.placement, true) + ". " + placement_stakes(result.player);
  }
  if (result.player.placements_left <= 0) return "";
  return "First 5 games: wins count double and losses cost nothing. " + std::to_string(result.player.placements_left) +
         " to go.";
}

std::string rank_start_text(int level) {
  const std::string head = level > 0
                               ? "Play 5 games to find your rank, up to Emerald III. Your third loss moves you down."
                               : "The usual start. In your first 5 games, wins count double and losses cost nothing.";
  return head + " One wrong digit loses a game. You can choose only once.";
}

}  // namespace rules
