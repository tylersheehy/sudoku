include(FetchContent)
find_package(Threads REQUIRED)
FetchContent_Declare(sqlite
  URL https://sqlite.org/2026/sqlite-amalgamation-3530200.zip
  URL_HASH SHA256=8a310d0a16c7a90cacd4c884e70faa51c902afed2a89f63aaa0126ab83558a32
  DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(sqlite)
add_library(database STATIC ${sqlite_SOURCE_DIR}/sqlite3.c)
target_include_directories(database SYSTEM PUBLIC ${sqlite_SOURCE_DIR})
target_link_libraries(database PUBLIC Threads::Threads ${CMAKE_DL_LIBS})

set(headers ${CMAKE_BINARY_DIR}/headers)
file(DOWNLOAD https://raw.githubusercontent.com/yhirose/cpp-httplib/v0.28.0/httplib.h
  ${headers}/httplib.h EXPECTED_HASH SHA256=9e5cafaa227dad5c10e837990a736cecaff03258f50d37067cedeee1dba5d344)
file(DOWNLOAD https://raw.githubusercontent.com/nlohmann/json/v3.12.0/single_include/nlohmann/json.hpp
  ${headers}/json.hpp EXPECTED_HASH SHA256=aaf127c04cb31c406e5b04a63f1ae89369fccde6d8fa7cdda1ed4f32dfc5de63)

add_library(server-core STATIC http.cpp access.cpp google.cpp apple.cpp leaderboard.cpp ranked.cpp sync.cpp daily.cpp database.cpp)
target_include_directories(server-core PUBLIC .)
target_include_directories(server-core SYSTEM PUBLIC ${headers})
target_link_libraries(server-core PUBLIC engine database)
if(WIN32)
  target_compile_definitions(server-core PUBLIC _WIN32_WINNT=0x0A00)
  target_link_libraries(server-core PUBLIC ws2_32 bcrypt winhttp)
else()
  find_package(OpenSSL REQUIRED COMPONENTS SSL Crypto)
  target_link_libraries(server-core PUBLIC OpenSSL::SSL OpenSSL::Crypto)
  target_compile_definitions(server-core PUBLIC CPPHTTPLIB_OPENSSL_SUPPORT)  # HTTPS requests to Google and Apple
endif()
add_executable(server main.cpp)
target_link_libraries(server PRIVATE server-core)
add_executable(server-tests ../tests/server/server-tests.cpp ../tests/server/http-tests.cpp ../tests/server/ranked-tests.cpp
  ../tests/server/ranked-http-tests.cpp ../tests/server/placement-tests.cpp
  ../tests/server/decay-tests.cpp
  ../tests/server/google-tests.cpp ../tests/server/apple-tests.cpp)
target_include_directories(server-tests SYSTEM PRIVATE ${DOCTEST_DIR})
target_link_libraries(server-tests PRIVATE server-core)
add_test(NAME server-tests COMMAND server-tests)
# The server with a pretend Google, for the browser tests.
add_executable(test-server ../tests/server/test-server.cpp)
target_link_libraries(test-server PRIVATE server-core)
set_tests_properties(server-tests PROPERTIES LABELS server TIMEOUT 120)

# Run the packaged executable twice, without the test verifier.
find_package(Python3 3.9 COMPONENTS Interpreter QUIET)
if(Python3_Interpreter_FOUND)
  add_test(NAME server-restart COMMAND Python3::Interpreter
    ${CMAKE_SOURCE_DIR}/tests/server/restart.py --server $<TARGET_FILE:server>)
  set_tests_properties(server-restart PROPERTIES LABELS server TIMEOUT 60)
endif()
