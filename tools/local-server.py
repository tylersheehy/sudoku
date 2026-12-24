"""Build, check and optionally run a private Windows development server."""
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="Stop after the tests")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Choose a port from 1 to 65535")

    root = Path(__file__).resolve().parents[1]
    tools = Path.home() / "cpp-tools"
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("SUDOKU_")}
    env["PATH"] = os.pathsep.join([str(tools / "llvm-mingw/bin"), str(tools / "pyenv/Scripts"), env["PATH"]])
    os.environ["PATH"] = env["PATH"]  # Windows looks up the executable in the parent's PATH.
    build = root / "build/native"

    def run(*command):
        subprocess.run(command, cwd=root, env=env, check=True)

    run("cmake", "-S", ".", "-B", build, "-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release",
        "-DCMAKE_CXX_COMPILER=clang++", "-DSUDOKU_SERVER=ON", "-DPython3_EXECUTABLE=" + sys.executable)
    run("cmake", "--build", build, "--target", "server", "server-tests", "--parallel")
    run("ctest", "--test-dir", build, "-L", "server", "--no-tests=error", "--output-on-failure")
    if args.check:
        return

    # Local only. Never inherit a deployment database, signing key or public bind setting.
    env.update(SUDOKU_DB=str(root / "build/local-server.db"), SUDOKU_PORT=str(args.port),
               SUDOKU_KEY_ID="local", SUDOKU_KEY=secrets.token_hex(32),
               # The Chrome extension's Google client, then the iPhone app's.
               SUDOKU_GOOGLE_CLIENT=json.loads((root / "manifest.json").read_text("utf-8"))["oauth2"]["client_id"]
               + ",621723618058-faosa03qgpklshi9eukkgjupmecuon2t.apps.googleusercontent.com",
               SUDOKU_APPLE_CLIENT="com.tylersheehy.sudokuforfun",
               SUDOKU_ORIGIN="chrome-extension://gclkflfijgbgdkmilpoljdhbndkanebm")
    print(f"Starting http://127.0.0.1:{args.port}/health (Ctrl+C to stop).", flush=True)
    run(build / "server/server.exe")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
