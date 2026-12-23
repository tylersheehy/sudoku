"""Exercise the real executable or two successive containers on the same volume."""
import argparse
from contextlib import closing, contextmanager
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import subprocess
import tempfile
import time


def docker(*args, env=None):
    return subprocess.check_output(["docker", *args], text=True, env=env).strip()


def request(port, path, expected=200, method="GET"):
    with closing(HTTPConnection("127.0.0.1", port, timeout=5)) as connection:
        connection.request(method, path, body=b"{}" if method == "POST" else None)
        reply = connection.getresponse()
        body = reply.read()
        if reply.status != expected:
            raise RuntimeError(f"{path} returned {reply.status}, expected {expected}")
        return json.loads(body)


def ready(port):
    for _ in range(100):
        try:
            if request(port, "/health").get("ok") is True:
                return
        except ConnectionError:
            pass
        time.sleep(0.1)
    raise RuntimeError("Server failed to start")


@contextmanager
def native(exe, folder, env):
    with closing(socket.socket()) as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    settings = dict(env, SUDOKU_DB=str(folder / "local.db"), SUDOKU_PORT=str(port))

    def backup(path):
        subprocess.run([exe, "backup", path], env=settings, check=True, timeout=15)

    with subprocess.Popen([exe], env=settings) as process:
        try:
            ready(port)
            if process.poll() is not None:
                raise RuntimeError("Server exited during startup")
            yield port, backup
        finally:
            process.kill()


@contextmanager
def container(image, volume, env):
    instance = docker("run", "-d", "-p", "127.0.0.1::8080", "-v", volume + ":/data",
                      "-e", "SUDOKU_KEY", "-e", "SUDOKU_KEY_ID", image, env=env)
    try:
        port = int(docker("port", instance, "8080/tcp").rsplit(":", 1)[1])
        ready(port)

        def backup(path):
            docker("exec", instance, "server", "backup", "/tmp/snapshot.db")
            docker("cp", instance + ":/tmp/snapshot.db", str(path))

        yield port, backup
    finally:
        docker("rm", "-f", instance)


def check(start, folder):
    with start() as (port, _):
        request(port, "/v1/auth/google", 503, "POST")
        puzzle = request(port, "/v1/daily?day=20260101&difficulty=0")
        clues = bytes(puzzle["clues"])
        if len(clues) != 81 or "solution" in puzzle:
            raise RuntimeError("Invalid daily response")

    # Read the backup before requesting any puzzles from the replacement.
    # Otherwise the deterministic generator could conceal data loss.
    with start() as (_, backup):
        snapshot = folder / "snapshot.db"
        backup(snapshot)
    with closing(sqlite3.connect(snapshot.as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise RuntimeError("Backup integrity check failed")
        cached = db.execute("SELECT clues FROM daily_puzzles WHERE day=20260101 AND difficulty=0").fetchone()
        if cached != (clues,):
            raise RuntimeError("Replacement lost the daily puzzle")
    print("Restart, backup integrity and puzzle persistence passed.")


def moderation(exe, folder, env):
    db_path = folder / "local.db"
    settings = dict(env, SUDOKU_DB=str(db_path))

    def command(*args, success=True):
        run = subprocess.run([exe, *args], env=settings, capture_output=True, text=True, timeout=10)
        if (run.returncode == 0) != success:
            raise RuntimeError(f"Unexpected result from {args[0]}")
        return run.stdout.splitlines()[1:]

    with closing(sqlite3.connect(db_path)) as db:
        for name in ["First", "Second", "Third", "Fourth"]:
            db.execute("INSERT INTO users(google_sub,nickname,created_at) VALUES(?,?,0)", (secrets.token_hex(16), name))
        db.execute("INSERT INTO daily_scores VALUES(20260101,0,1,0,10000,0,0,X'00',1)")
        db.executemany("INSERT INTO nickname_reports VALUES(?,?,0)", [(2, 1), (3, 1), (4, 1), (1, 2)])
        db.execute("UPDATE users SET hidden=1 WHERE id=1")
        db.commit()
    if command("reports") != ["1\t3\thidden\tFirst", "2\t1\tvisible\tSecond"]:
        raise RuntimeError("Incorrect reports")
    command("restore", "1")
    if command("reports") != ["2\t1\tvisible\tSecond"]:
        raise RuntimeError("Restore should clear only the target's reports")
    with native(exe, folder, env) as (port, _):
        board = "/v1/leaderboard?day=20260101&difficulty=0"
        if len(request(port, board)["entries"]) != 1:
            raise RuntimeError("Restore did not return player to leaderboard")
        command("hide", "1")
        if request(port, board)["entries"] or "1\t0\thidden\tFirst" not in command("reports"):
            raise RuntimeError("Manual hide failed")
        command("restore", "1")
        command("hide", "999", success=False)
        command("restore", "1x", success=False)
        if len(request(port, board)["entries"]) != 1:
            raise RuntimeError("Manual restore failed")


def main():
    parser = argparse.ArgumentParser()
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--server")
    target.add_argument("--image")
    args = parser.parse_args()
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("SUDOKU_")}
    env.update(SUDOKU_KEY=secrets.token_hex(32), SUDOKU_KEY_ID="test")
    with tempfile.TemporaryDirectory() as directory:
        folder = Path(directory).resolve()
        if args.server:
            check(lambda: native(args.server, folder, env), folder)
            moderation(args.server, folder, env)
        else:
            volume = docker("volume", "create")
            try:
                check(lambda: container(args.image, volume, env), folder)
            finally:
                docker("volume", "rm", volume)


if __name__ == "__main__":
    main()
