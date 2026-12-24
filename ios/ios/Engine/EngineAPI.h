// The engine's functions, as declared in engine/api.cpp, for Swift (the bridging header) to call.
// All return zero or more on success: -1 bad argument, -2 buffer too small, -3 corrupt, -4 unsupported, -5 not allowed.
#ifndef ENGINE_API_H
#define ENGINE_API_H
#include <stdint.h>
#include "../../../rules/rules-api.h"

uint32_t engine_version(void);
int32_t generate_daily(uint32_t yyyymmdd, int32_t difficulty, uint8_t *out_clues, uint8_t *out_solution);
int32_t generate_puzzle(uint32_t seed_lo, uint32_t seed_hi, int32_t difficulty, int32_t technique,
                        uint32_t max_attempts, uint8_t *out_clues, uint8_t *out_solution, uint8_t *out_meta);
int32_t rate_steps(const uint8_t *clues, uint8_t *out, uint32_t cap);
int32_t game_new(const uint8_t *clues, const uint8_t *solution, int32_t difficulty, uint32_t day, int32_t technique,
                 uint32_t flags, double now_ms);
int32_t game_action(int32_t action, int32_t cell, int32_t value, double now_ms);
int32_t game_view(uint8_t *out, uint32_t cap);
int32_t get_hint(int32_t selected_cell, uint8_t *out);
int32_t export_move_log(uint8_t *out, uint32_t cap);
int32_t export_state(uint8_t *out, uint32_t cap);
int32_t import_state(const uint8_t *in, uint32_t len);
#endif
