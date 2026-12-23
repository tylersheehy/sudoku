// The random number generator. Fixed and simple, so every build makes the same puzzle from the same seed.
// tools/fixtures/random.mjs is the JavaScript twin; the two must match.
#pragma once
#include <cstdint>

namespace sudoku {

inline constexpr uint64_t kGamma = 0x9E3779B97F4A7C15ull;

constexpr uint64_t mix64(uint64_t z) {
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return z ^ (z >> 31);
}

class SplitMix64 {
 public:
  constexpr explicit SplitMix64(uint64_t state) : state_(state) {}
  constexpr uint64_t next() { return mix64(state_ += kGamma); }
  // A number from 0 to n - 1, using whole numbers only.
  constexpr uint32_t below(uint32_t n) { return static_cast<uint32_t>(((next() >> 32) * n) >> 32); }

 private:
  uint64_t state_;
};

// Every attempt at making a puzzle gets its own stream of numbers.
constexpr SplitMix64 attempt_stream(uint64_t seed, uint32_t attempt) {
  return SplitMix64(mix64(seed + attempt * kGamma));
}

}  // namespace sudoku
