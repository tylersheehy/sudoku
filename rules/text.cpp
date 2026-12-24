// Game messages and lesson explanations (see game/game-screen.js, learn/lesson-explain.js).
#include <algorithm>
#include <map>
#include "rules.hpp"

namespace rules {
namespace {
constexpr std::array<const char*, 11> kHintTechniques{
    "Naked single",  "Hidden single", "Locked candidates", "Naked pair", "Hidden pair",   "Naked triple",
    "Hidden triple", "X-Wing",        "XY-Wing",           "Swordfish",  "Forcing chain",
};
constexpr int kNestedGuessing = 0xFE;

std::string bold(std::string_view text, BoldStyle style) {
  if (style == BoldStyle::kHtml) return "<b>" + std::string(text) + "</b>";
  return "**" + std::string(text) + "**";
}

std::vector<int> mask_digits(int mask) {
  std::vector<int> out;
  for (int d = 1; d <= 9; d++) {
    if ((mask >> (d - 1)) & 1) out.push_back(d);
  }
  return out;
}

std::string join_list(const std::vector<std::string>& words) {
  if (words.empty()) return "";
  if (words.size() == 1) return words[0];
  std::string out;
  for (size_t i = 0; i + 1 < words.size(); i++) {
    if (i > 0) out += ", ";
    out += words[i];
  }
  return out + " and " + words.back();
}

std::string join_digits(const std::vector<int>& digits) {
  std::vector<std::string> words;
  words.reserve(digits.size());
  for (int d : digits) words.push_back(std::to_string(d));
  return join_list(words);
}

std::string join_cells(const std::vector<int>& cells) {
  std::vector<std::string> words;
  words.reserve(cells.size());
  for (int c : cells) words.push_back(cell_name(c));
  return join_list(words);
}

std::string pointing_line(const LessonPattern& p) {
  if (p.cells.empty()) return "";
  const int first = p.cells.front();
  const bool same_row = std::all_of(p.cells.begin(), p.cells.end(), [&](int c) { return c / 9 == first / 9; });
  return same_row ? "row " + std::to_string(first / 9 + 1) : "column " + std::to_string(first % 9 + 1);
}

std::string removals_text(std::span<const LessonElim> elims, BoldStyle style) {
  std::map<int, std::vector<int>> by_digit;
  for (const LessonElim& e : elims) by_digit[e.digit].push_back(e.cell);
  std::vector<std::string> parts;
  parts.reserve(by_digit.size());
  for (const auto& [digit, cells] : by_digit) {
    parts.push_back(bold(std::to_string(digit), style) + " from " + bold(join_cells(cells), style));
  }
  return "remove " + join_list(parts);
}
}  // namespace

std::string cell_name(int cell) { return "r" + std::to_string(cell / 9 + 1) + "c" + std::to_string(cell % 9 + 1); }

std::string unit_name(int unit) {
  if (unit < 9) return "row " + std::to_string(unit + 1);
  if (unit < 18) return "column " + std::to_string(unit - 8);
  return "box " + std::to_string(unit - 17);
}

std::string hint_text(int cell, int digit, int technique, int unit) {
  if (cell < 0 || cell > 80 || digit < 1 || digit > 9) return "";
  const std::string place = "row " + std::to_string(cell / 9 + 1) + ", column " + std::to_string(cell % 9 + 1);
  if (technique == 0) {
    return "Naked single: " + std::to_string(digit) + " is the only digit that fits in " + place + ".";
  }
  if (technique == 1) {
    return "Hidden single: in " + unit_name(unit) + ", " + std::to_string(digit) + " fits only in " + place + ".";
  }
  if (technique == kNestedGuessing) {
    return std::to_string(digit) + " goes in " + place + ". Only trial and error finds the next step here.";
  }
  if (technique >= 0 && size_t(technique) < kHintTechniques.size()) {
    return std::to_string(digit) + " goes in " + place +
           ". The hardest technique needed to find it: " + kHintTechniques[size_t(technique)] + ".";
  }
  return "";
}

std::string solved_text(int level, int raw_score, int seconds, int mistakes, int hints_left, int day, int place,
                        int streak, BoldStyle style) {
  const std::string time = style == BoldStyle::kHtml ? bold(format_time(seconds), style) : format_time(seconds);
  const std::string mist = count_word(mistakes, "mistake");
  const std::string total_str = format_int(level_total(level, raw_score));
  const std::string score = style == BoldStyle::kHtml ? bold(total_str, style) : total_str;
  if (day > 0) {
    std::string days;
    if (streak > 1) {
      const std::string s = std::to_string(streak) + " days in a row.";
      days = " " + (style == BoldStyle::kHtml ? bold(s, style) : s);
    } else if (streak == 1) {
      days = " Solve tomorrow\xE2\x80\x99s too to make it 2 days in a row.";
    }
    return "Daily puzzle solved in " + time + " with " + mist + " and " + count_word(3 - hints_left, "hint") +
           ". Score: " + score + "." + days + " Daily puzzles are kept apart from your high scores.";
  }
  const std::string rank =
      (place >= 1 && place <= 10) ? " That is #" + std::to_string(place) + " on your high scores." : "";
  return "Solved in " + time + " with " + mist + ". Score: " + score + "." + rank;
}

std::string practice_solved_text(int seconds, int mistakes, BoldStyle style) {
  const std::string time = style == BoldStyle::kHtml ? bold(format_time(seconds), style) : format_time(seconds);
  return "Practice solved in " + time + " with " + count_word(mistakes, "mistake") +
         ". Practice rounds do not count toward your high scores.";
}

std::string gave_up_text() {
  return "Solution revealed. Cells you did not fill are shown in grey. This round is not added to your high scores.";
}

LessonDescription describe_lesson(const LessonPattern& pat, std::span<const uint16_t, 81> cand,
                                  std::span<const LessonElim> elims, int placed_cell, int placed_digit,
                                  BoldStyle style) {
  const int first = pat.cells.empty() ? 0 : pat.cells.front();
  const auto b = [&](std::string_view s) { return bold(s, style); };
  const auto b_int = [&](int n) { return bold(std::to_string(n), style); };
  const std::string remove = "You can " + removals_text(elims, style) + ".";
  switch (pat.type) {
    case 0:  // naked-single
      return {
          b(cell_name(first)) + " has only one candidate left: " + b_int(pat.digit) +
              ". Every other digit already appears in its row, column or box.",
          placed_cell >= 0 ? "Place " + b_int(placed_digit) + " in " + b(cell_name(placed_cell)) + "." : "",
      };
    case 1:  // hidden-single
      return {
          "In " + b(unit_name(pat.unit)) + ", the digit " + b_int(pat.digit) +
              " fits in only one cell: " + b(cell_name(first)) + ". Its other candidates do not matter.",
          placed_cell >= 0 ? "Place " + b_int(placed_digit) + " in " + b(cell_name(placed_cell)) + "." : "",
      };
    case 2: {  // pointing
      const std::string line = pointing_line(pat);
      return {
          "In " + b(unit_name(pat.unit)) + ", every candidate for " + b_int(pat.digit) + " is in " + b(line) + ": " +
              join_cells(pat.cells) + ".",
          "The " + std::to_string(pat.digit) + " of that box has to be in " + line + ", so no other cell of " + line +
              " can be " + std::to_string(pat.digit) + ". " + remove,
      };
    }
    case 3:  // claiming
      return {
          "In " + b(unit_name(pat.unit)) + ", every candidate for " + b_int(pat.digit) + " is inside " +
              b("box " + std::to_string(pat.box + 1)) + ": " + join_cells(pat.cells) + ".",
          "The " + std::to_string(pat.digit) + " of " + unit_name(pat.unit) +
              " has to be in that box, so the rest of the box cannot be " + std::to_string(pat.digit) + ". " + remove,
      };
    case 4:  // naked-pair
    case 6:  // naked-triple
      return {
          b(join_cells(pat.cells)) + " use only " + b(join_digits(mask_digits(pat.mask))) +
              " between them, all within " + b(unit_name(pat.unit)) + ".",
          "Those digits must fill those cells, so the rest of " + unit_name(pat.unit) + " cannot use them. " + remove,
      };
    case 5:  // hidden-pair
    case 7:  // hidden-triple
      return {
          "In " + b(unit_name(pat.unit)) + ", the digits " + b(join_digits(mask_digits(pat.mask))) + " fit only in " +
              b(join_cells(pat.cells)) + ".",
          "Those cells have to hold those digits, so they cannot hold anything else. " + remove,
      };
    case 8:   // x-wing
    case 10:  // swordfish
    {
      const std::string along = pat.by_row ? "row" : "column";
      const std::string across = pat.by_row ? "column" : "row";
      std::vector<std::string> line_names;
      line_names.reserve(pat.lines.size());
      for (int l : pat.lines) line_names.push_back(along + " " + std::to_string(l + 1));
      std::vector<std::string> cross_names;
      for (int d : mask_digits(pat.mask)) cross_names.push_back(across + " " + std::to_string(d));
      return {
          "In " + b(join_list(line_names)) + ", the digit " + b_int(pat.digit) + " appears only in " +
              b(join_list(cross_names)) + ".",
          "The " + std::to_string(pat.digit) + " in each of those " + along + "s must use up one of those " + across +
              "s, so no other cell in them can be " + std::to_string(pat.digit) + ". " + remove,
      };
    }
    case 9: {  // xy-wing
      const auto p_digs = mask_digits(cand[size_t(pat.pivot)]);
      std::string wings_text;
      for (size_t i = 0; i < 2; i++) {
        if (pat.wings[i] < 0 || pat.wings[i] > 80) continue;
        if (!wings_text.empty()) wings_text += " and wing ";
        wings_text += b(cell_name(pat.wings[i])) + " holds " + b(join_digits(mask_digits(cand[size_t(pat.wings[i])])));
      }
      const int p0 = p_digs.empty() ? 0 : p_digs.front();
      const int p1 = p_digs.empty() ? 0 : p_digs.back();
      return {
          "Pivot " + b(cell_name(pat.pivot)) + " holds " + b(join_digits(p_digs)) + ". Wing " + wings_text +
              ". Both wings see the pivot and share the digit " + b_int(pat.digit) + ".",
          "If the pivot is " + std::to_string(p0) + ", one wing is forced to " + std::to_string(pat.digit) +
              ". If it is " + std::to_string(p1) + ", the other wing is. Either way " + std::to_string(pat.digit) +
              " lands in a wing, so a cell that sees both wings cannot be " + std::to_string(pat.digit) + ". " + remove,
      };
    }
    default: {  // forcing (11)
      std::string chain;
      int shown = 0;
      for (const LessonTraceLink& link : pat.trace) {
        if (shown >= 6) break;
        if (link.cell < 0 || link.digit == 0 || link.none || link.cell == first) continue;
        if (shown > 0) chain += ", ";
        chain += b(cell_name(link.cell) + " = " + std::to_string(link.digit));
        shown++;
      }
      std::string clash;
      for (const LessonTraceLink& link : pat.trace) {
        if (!link.none) continue;
        if (link.cell >= 0) {
          clash = " At that point " + b(cell_name(link.cell)) + " has no digit left.";
        } else {
          clash = " At that point " + b(unit_name(link.unit)) + " has no place left for " + b_int(link.digit) + ".";
        }
        break;
      }
      return {
          "Suppose " + b(cell_name(first)) + " is " + b_int(pat.digit) + ". The forced placements follow: " + chain +
              "." + clash,
          "The assumption breaks, so " + b(cell_name(first)) + " cannot be " + b_int(pat.digit) +
              ". Remove that candidate.",
      };
    }
  }
}

}  // namespace rules
