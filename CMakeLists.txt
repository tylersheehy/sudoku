# Builds the Sudoku engine for tests (native) and for the extension (WebAssembly, via emcmake).
cmake_minimum_required(VERSION 3.24)
project(sudoku LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
option(SUDOKU_COVERAGE "Record which lines the tests run" OFF)
option(SUDOKU_SANITIZE "Stop on memory errors and undefined behaviour" OFF)

add_library(engine STATIC
  engine/sudoku.cpp engine/techniques.cpp engine/advanced-techniques.cpp engine/puzzle-maker.cpp
  engine/game-state.cpp engine/state-format.cpp engine/api.cpp)
target_include_directories(engine PUBLIC engine)
target_compile_options(engine PRIVATE -Wall -Wextra -Wshadow -Werror)

add_library(rules STATIC
  rules/dates.cpp rules/scores.cpp rules/ranks.cpp rules/text.cpp rules/sync.cpp rules/share.cpp rules/api.cpp)
target_include_directories(rules PUBLIC rules)
target_compile_options(rules PRIVATE -Wall -Wextra -Wshadow -Werror)

if(SUDOKU_SANITIZE)
  add_compile_options(-fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer)
  target_compile_options(engine PRIVATE -fsanitize=address,undefined -fno-sanitize-recover=all)
  target_compile_options(rules PRIVATE -fsanitize=address,undefined -fno-sanitize-recover=all)
  add_link_options(-fsanitize=address,undefined)
endif()

if(SUDOKU_COVERAGE)
  target_compile_options(engine PUBLIC -fprofile-instr-generate -fcoverage-mapping)
  target_compile_options(rules PUBLIC -fprofile-instr-generate -fcoverage-mapping)
  target_link_options(engine PUBLIC -fprofile-instr-generate)
endif()

if(EMSCRIPTEN)
  # engine/api.cpp and rules/api.cpp are compiled in directly so their exported functions are kept.
  add_executable(sudoku engine/api.cpp rules/api.cpp)
  target_link_libraries(sudoku PRIVATE engine rules)
  target_compile_options(engine PRIVATE -O3)
  target_compile_options(rules PRIVATE -O3)
  target_compile_options(sudoku PRIVATE -O3)
  # The stack is raised from 64 KB because following a digit's consequences recurses deeply.
  target_link_options(sudoku PRIVATE -O3
    "SHELL:-s WASM=1" "SHELL:-s MODULARIZE=1" "SHELL:-s EXPORT_ES6=1" "SHELL:-s DYNAMIC_EXECUTION=0"
    "SHELL:-s ENVIRONMENT=web,worker" "SHELL:-s ALLOW_MEMORY_GROWTH=0" "SHELL:-s INITIAL_MEMORY=16777216"
    "SHELL:-s STACK_SIZE=1048576" "SHELL:-s FILESYSTEM=0"
    "SHELL:-s EXPORTED_FUNCTIONS=_malloc,_free" "SHELL:-s EXPORTED_RUNTIME_METHODS=HEAPU8")
else()
  enable_testing()
  set(DOCTEST_DIR ${CMAKE_BINARY_DIR}/doctest)
  file(DOWNLOAD https://raw.githubusercontent.com/doctest/doctest/v2.5.3/doctest/doctest.h ${DOCTEST_DIR}/doctest.h
    EXPECTED_HASH SHA256=cfd518a3ef90f67e1f3ba514df23fb3627437de1a2feeba78cf5062a40021421)
  add_executable(engine-tests tests/engine/engine-tests.cpp tests/engine/game-tests.cpp)
  target_include_directories(engine-tests SYSTEM PRIVATE ${DOCTEST_DIR})
  target_link_libraries(engine-tests PRIVATE engine)
  add_test(NAME engine-tests COMMAND engine-tests)

  add_executable(rules-tests tests/rules/rules-tests.cpp)
  target_include_directories(rules-tests SYSTEM PRIVATE ${DOCTEST_DIR})
  target_link_libraries(rules-tests PRIVATE rules engine)
  add_test(NAME rules-tests COMMAND rules-tests)

  option(SUDOKU_SERVER "Build the native server" ON)
  if(SUDOKU_SERVER)
    if(MINGW AND NOT CMAKE_C_COMPILER)
      set(CMAKE_C_COMPILER clang)
    endif()
    enable_language(C)
    add_subdirectory(server)
  endif()

  # Checks the engine against what the original JavaScript did. Boards are split so they can run in parallel.
  add_executable(parity tests/engine/parity.cpp)
  target_link_libraries(parity PRIVATE engine)
  set(FIXTURES ${CMAKE_SOURCE_DIR}/tests/fixtures)
  foreach(kind dailies grids games)
    add_test(NAME parity-${kind} COMMAND parity ${kind} ${FIXTURES}/${kind}.txt 0 1)
  endforeach()
  foreach(part RANGE 7)
    add_test(NAME parity-boards-${part} COMMAND parity boards ${FIXTURES}/boards.txt ${part} 8)
    add_test(NAME parity-months-${part} COMMAND parity months ${FIXTURES}/months.txt ${part} 8)
  endforeach()
  # A hang should fail quickly instead of blocking the run.
  get_property(all_tests DIRECTORY PROPERTY TESTS)
  set(limit 120)
  if(SUDOKU_SANITIZE)
    set(limit 900) # these builds run many times slower
  endif()
  set_tests_properties(${all_tests} PROPERTIES TIMEOUT ${limit})
endif()
