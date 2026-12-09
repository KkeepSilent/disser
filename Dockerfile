FROM rust:1-slim AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src src
COPY assets assets
RUN cargo build --release --locked

FROM debian:stable-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/target/release/trademind /usr/local/bin/trademind
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
USER nobody
CMD ["trademind"]
