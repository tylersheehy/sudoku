// Replays tests/fixtures/*.txt, recorded from the original JavaScript by tools/export-fixtures.mjs, and fails
// on any difference. Usage: parity <boards|dailies|months|grids|games> <file> <part> <parts>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

#include "sudoku.hpp"

using namespace sudoku;

static std::string text(const Grid& g) {
  std::string s;
  for (int v : g) s += static_cast<char>('0' + v);
  return s;
}
static Grid grid(const std::string& s) {
  Grid g{};
  for (int i = 0; i < 81; i++) g[i] = static_cast<uint8_t>(s.at(i) - '0');
  return g;
}
static std::string checksum(const std::vector<uint8_t>& bytes) {
  char buf[9];
  std::snprintf(buf, sizeof buf, "%08x", static_cast<unsigned>(crc32(bytes)));
  return buf;
}

// Each function returns the fixture line the engine would have written.
static std::string boards(std::istringstream& in) {
  uint64_t seed;
  int level, type;
  uint32_t limit;
  in >> seed >> level >> type >> limit;
  const Puzzle p = generate(seed, level, type, limit);
  std::ostringstream out;
  out << seed << ' ' << level << ' ' << type << ' ' << limit << ' ' << p.attempt << ' ' << p.hit << ' ' << text(p.clues)
      << ' ' << text(p.solution) << ' ' << int(p.rating.level) << ' ' << int(p.rating.hardest) << ' ';
  for (size_t i = 0; i < p.rating.used.size(); i++) out << (i ? "," : "") << int(p.rating.used[i]);
  out << ' ' << checksum(encode_steps(p.clues));
  return out.str();
}

static std::string dailies(std::istringstream& in) {
  uint32_t day;
  int level;
  in >> day >> level;
  const Puzzle p = generate_daily_puzzle(day, level);
  std::ostringstream out;
  out << day << ' ' << level << ' ' << text(p.clues) << ' ' << text(p.solution);
  return out.str();
}

// One checksum for every daily in a month, all six levels: "YYYYMM checksum". The file was written by this
// program (add "print" as a last argument); it freezes past dailies and is also checked against WebAssembly.
static std::string months(std::istringstream& in) {
  uint32_t month;
  in >> month;
  std::vector<uint8_t> bytes;
  for (uint32_t day = month * 100 + 1; is_date(day); day++) {
    for (int level = 0; level < 6; level++) {
      const Puzzle p = generate_daily_puzzle(day, level);
      bytes.insert(bytes.end(), p.clues.begin(), p.clues.end());
      bytes.insert(bytes.end(), p.solution.begin(), p.solution.end());
    }
  }
  return std::to_string(month) + ' ' + checksum(bytes);
}

static std::string grids(std::istringstream& in) {
  std::string cells;
  int limit;
  in >> cells >> limit;
  const Grid g = grid(cells);
  const SearchResult r = search(g, limit, nullptr);
  std::ostringstream out;
  out << cells << ' ' << limit << ' ' << r.count << ' ' << (r.count ? text(r.solution) : "-") << ' '
      << checksum(encode_steps(g));
  return out.str();
}

static std::vector<uint8_t> state_bytes(const Game& g) {
  std::vector<uint8_t> out(g.values.begin(), g.values.end());
  for (uint16_t n : g.notes) put_u16(out, n);
  for (const Grid* c : {&g.hinted, &g.revealed, &g.awarded, &g.tries}) out.insert(out.end(), c->begin(), c->end());
  put_u16(out, g.score);
  put_u16(out, g.mistakes);
  out.insert(out.end(), {g.hints, static_cast<uint8_t>(g.status), static_cast<uint8_t>((g.flags & kUnlimited) != 0)});
  put_u16(out, static_cast<uint32_t>(g.undo.size()));
  return out;
}

static std::string games(std::istringstream& in) {
  int level;
  std::string clues, solution, moves;
  in >> level >> clues >> solution >> moves;
  Game g;
  g.clues = g.values = grid(clues);
  g.solution = grid(solution);
  std::ostringstream out;
  out << level << ' ' << clues << ' ' << solution << ' ';
  std::istringstream list(moves);
  bool first = true;
  for (std::string move; std::getline(list, move, ',');) {
    char act;
    int cell, digit;
    if (std::sscanf(move.c_str(), "%c:%d:%d", &act, &cell, &digit) != 3) return "bad move " + move;
    const Action action = act == 'e'   ? Action::kEnter
                          : act == 'n' ? Action::kNote
                          : act == 'x' ? Action::kErase
                          : act == 'u' ? Action::kUndo
                          : act == 'h' ? Action::kHint
                          : act == 'k' ? Action::kKeepPlaying
                                       : Action::kGiveUp;
    g.apply(action, cell, digit, 0);
    out << (first ? "" : ",") << act << ':' << cell << ':' << digit << ':' << checksum(state_bytes(g));
    first = false;
  }
  return out.str();
}

int main(int argc, char** argv) {
  const bool print = argc == 6 && std::string(argv[5]) == "print";
  if (argc != 5 && !print) {
    std::cerr << "usage: parity <kind> <file> <part> <parts>\n";
    return 2;
  }
  const std::string kind = argv[1];
  const auto check = kind == "boards"    ? boards
                     : kind == "dailies" ? dailies
                     : kind == "grids"   ? grids
                     : kind == "months"  ? months
                                         : games;
  const int part = std::stoi(argv[3]), parts = std::stoi(argv[4]);
  std::ifstream file(argv[2]);
  int line_number = 0, checked = 0, failed = 0;
  for (std::string line; std::getline(file, line); line_number++) {
    if (line_number % parts != part) continue;
    if (!line.empty() && line.back() == '\r') line.pop_back();
    std::istringstream in(line);
    const std::string got = check(in);
    if (print) {
      std::cout << got << '\n';
      continue;
    }
    checked++;
    if (got == line) continue;
    if (failed++ < 3)
      std::cerr << "line " << line_number + 1 << "\n  JavaScript " << line << "\n  engine     " << got << '\n';
  }
  if (print) return 0;
  std::cout << kind << ": " << checked << " checked, " << failed << " different\n";
  return checked == 0 || failed ? 1 : 0;
}
