FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates cmake ninja-build clang-16 libssl-dev
WORKDIR /src
COPY CMakeLists.txt .
COPY engine/ engine/
COPY tests/engine/ tests/engine/
COPY tests/server/ tests/server/
COPY server/ server/
RUN cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_C_COMPILER=clang-16 -DCMAKE_CXX_COMPILER=clang++-16 && \
    cmake --build build --target server --parallel 2

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 curl && \
    mkdir /data && chown 10001:10001 /data
COPY --from=build /src/build/server/server /usr/local/bin/server
USER 10001:10001
ENV SUDOKU_DB=/data/sudoku.db SUDOKU_BIND_ALL=1
EXPOSE 8080
HEALTHCHECK CMD curl -fsS "http://127.0.0.1:${SUDOKU_PORT:-8080}/health" || exit 1
ENTRYPOINT ["/usr/local/bin/server"]
