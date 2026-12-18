#!/bin/sh
set -eu

if [ -s ops/REVISION ]; then
  RELEASE_SHA="$(cat ops/REVISION)"
  export RELEASE_SHA
fi

extract_pg_user() {
  node -e 'try { const u = decodeURIComponent(new URL(process.argv[1]).username); if (/^[a-z_][a-z0-9_]*$/.test(u)) process.stdout.write(u); } catch {}' "$1"
}

APP_ROLE="$(extract_pg_user "${DATABASE_URL:-}")"
AUTH_ROLE="$(extract_pg_user "${DATABASE_AUTH_URL:-}")"
APP_ROLE="${APP_ROLE:-tezaccount_app}"
AUTH_ROLE="${AUTH_ROLE:-tezaccount_auth}"

migrate_database() {
  psql "$1" -v ON_ERROR_STOP=1 -f packages/db/src/sql/pre-push.sql
  DATABASE_ADMIN_URL="$1" ./packages/db/node_modules/.bin/drizzle-kit push --force --config=packages/db/drizzle.config.ts
  psql "$1" -v ON_ERROR_STOP=1 -f packages/db/src/sql/concurrent-indexes.sql
  psql "$1" -v ON_ERROR_STOP=1 \
    -v "app_role=${APP_ROLE}" \
    -v "auth_role=${AUTH_ROLE}" \
    -v "app_password=${POSTGRES_APP_PASSWORD}" \
    -v "auth_password=${POSTGRES_AUTH_PASSWORD}" \
    -f packages/db/src/sql/rls-and-invariants.sql
}

migrate_database "${DATABASE_ADMIN_URL}"

# Review copies are frozen data, not frozen schema
REVIEW_NAMES="$(psql "${DATABASE_ADMIN_URL}" -X -tA -v ON_ERROR_STOP=1 \
  -c "SELECT datname FROM pg_database WHERE datname ~ '^(review|demo)_[0-9a-f]{32}$' ORDER BY datname")"
REVIEW_URLS="$(printf '%s\n' "${REVIEW_NAMES}" | node ops/review-database-urls.mjs)"

for REVIEW_URL in ${REVIEW_URLS}; do
  echo "Migrating review database $(node -e 'process.stdout.write(new URL(process.argv[1]).pathname.slice(1))' "${REVIEW_URL}")"
  migrate_database "${REVIEW_URL}"
done

MAX_OLD_SPACE_MB="${NODE_MAX_OLD_SPACE_MB:-384}"

exec node --enable-source-maps --max-old-space-size="${MAX_OLD_SPACE_MB}" apps/api/dist/index.mjs
