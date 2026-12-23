#include <exception>
#pragma once
#include <sqlite3.h>
#include <cstdint>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace online {
using Bytes = std::vector<uint8_t>;
using Number = int64_t;
inline void check(int rc) {
  if (rc != SQLITE_OK) throw std::runtime_error("database error");
}
class Query {
  std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)> stmt{nullptr, sqlite3_finalize};
  void bind(int i, Number n) { check(sqlite3_bind_int64(stmt.get(), i, n)); }
  void bind(int i, const std::string& s) {
    check(sqlite3_bind_text(stmt.get(), i, s.data(), int(s.size()), SQLITE_TRANSIENT));
  }
  void bind(int i, const Bytes& b) {
    check(sqlite3_bind_blob(stmt.get(), i, b.data(), int(b.size()), SQLITE_TRANSIENT));
  }

 public:
  template <class... Args>
  Query(sqlite3* db, const char* sql, const Args&... args) {
    sqlite3_stmt* raw = nullptr;
    check(sqlite3_prepare_v2(db, sql, -1, &raw, nullptr));
    stmt.reset(raw);
    int index = 0;
    (bind(++index, args), ...);
  }
  bool next() {
    int rc = sqlite3_step(stmt.get());
    if (rc == SQLITE_ROW) return true;
    if (rc != SQLITE_DONE) check(rc);
    return false;
  }
  Number num(int i = 0) const { return sqlite3_column_int64(stmt.get(), i); }
  std::string str(int i = 0) const {
    auto* s = sqlite3_column_text(stmt.get(), i);
    return s ? reinterpret_cast<const char*>(s) : "";
  }
  Bytes bytes(int i = 0) const {
    auto* p = static_cast<const uint8_t*>(sqlite3_column_blob(stmt.get(), i));
    return p ? Bytes(p, p + sqlite3_column_bytes(stmt.get(), i)) : Bytes{};
  }
};
class Database {
  std::unique_ptr<sqlite3, decltype(&sqlite3_close_v2)> db{nullptr, sqlite3_close_v2};

 public:
  explicit Database(const char* path);
  template <class... Args>
  Query query(const char* sql, const Args&... args) {
    return Query(db.get(), sql, args...);
  }
  template <class... Args>
  void exec(const char* sql, const Args&... args) {
    query(sql, args...).next();
  }
  void backup(const char* path);
};
class Transaction {
  Database& db;
  bool active = true;

 public:
  explicit Transaction(Database& connection) : db(connection) { db.exec("BEGIN IMMEDIATE"); }
  void commit() {
    db.exec("COMMIT");
    active = false;
  }
  ~Transaction() {
    if (active) {
      try {
        db.exec("ROLLBACK");
      } catch (...) { std::terminate(); }
    }
  }
};
}  // namespace online
