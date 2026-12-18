# Indivisible Fair Oaks-Carmichael — self-hosted Podman image.
#
# Build from the repository root on the backend, with the deployment env
# supplied as a build secret so it never lands in an image layer:
#
# Rootless Podman cannot build on a named network, so use --network=host and
# point SUPABASE_INTERNAL_URL at http://127.0.0.1:8000 for the build secret.
#
#   podman build --network=host --secret id=env,src=.env.local \
#     --build-arg GITHUB_SHA="$(git rev-parse HEAD)" \
#     -t localhost/indivisible-web:latest -f Containerfile .
#
# The image is intentionally built with the production `.env.local` because
# Next prerenders pages that read Supabase. `--mount=type=secret` is scoped to
# the build RUN; it is not copied into the result.
#
# Runtime: the Next standalone server on port 3000, running as uid 1001 under
# rootless Podman. The Quadlet unit is deploy/indivisible-web.container.

# syntax=docker/dockerfile:1
FROM docker.io/oven/bun:1.4.5 AS build

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY . .
# Cache the Bun install store across builds without adding it to a layer.
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

ARG GITHUB_SHA=unknown
ENV GITHUB_SHA=$GITHUB_SHA \
    NODE_ENV=production \
    NEXT_SKIP_ENV_VALIDATION=1 \
    NEXT_STANDALONE=1

RUN --mount=type=secret,id=env,target=/app/.env.local \
    bun run build

# The image ships `.next/standalone`, a different artifact shape from the
# normal Next build. Prove the E2E fixture stayed out of this one too before a
# broken test-only module can become the live image.
RUN bun scripts/check-e2e-fixture-bundle.mjs production

FROM docker.io/oven/bun:1.4.5 AS runtime

ARG GITHUB_SHA=unknown
LABEL org.opencontainers.image.title="Indivisible Fair Oaks-Carmichael"
LABEL org.opencontainers.image.source="https://github.com/organicnz/indivisiblefairoaks"
LABEL org.opencontainers.image.revision=$GITHUB_SHA
LABEL org.opencontainers.image.version=$GITHUB_SHA

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    HOME=/tmp \
    BUN_RUNTIME_TRANSPILER_CACHE_PATH=/tmp/bun

COPY --from=build --chown=1001:1001 /app/public ./public
COPY --from=build --chown=1001:1001 /app/.next/standalone ./
COPY --from=build --chown=1001:1001 /app/.next/static ./.next/static

USER 1001:1001
EXPOSE 3000

CMD ["bun", "server.js"]
