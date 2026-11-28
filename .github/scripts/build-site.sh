#!/usr/bin/env bash
#
# Makes a test site of this pack: Uptime Kuma's official image, on SQLite in a volume of its own, then its first run
# and its fixtures through the app's own ways in (.github/scripts/fixtures.js). Run again, it keeps the site and adds
# what is missing.
#
#   bash .github/scripts/build-site.sh v2   Uptime Kuma 2.5.12, the latest stable, at http://127.0.0.1:8530
#   bash .github/scripts/build-site.sh v1   Uptime Kuma 1.23.17, the last of the 1.x line, at http://127.0.0.1:8531
#
# The admin comes from the environment, never from a file of the repository: UPTIME_KUMA_ADMIN_PASSWORD (required),
# UPTIME_KUMA_ADMIN_USER (admin). Uptime Kuma is released under the MIT licence by its author; nothing of it is kept
# in this repository.

set -euo pipefail

SITE="${1:-v2}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
case "${SITE}" in
  v2) IMAGE='louislam/uptime-kuma:2.5.12@sha256:8e4b6bef96417ec98a35dc103c99cc64fc229a01e584e56d95d9004d2003c02a' ; PORT=8530 ;;
  v1) IMAGE='louislam/uptime-kuma:1.23.17@sha256:3d632903e6af34139a37f18055c4f1bfd9b7205ae1138f1e5e8940ddc1d176f9' ; PORT=8531 ;;
  *) echo "A site is v2 or v1, not ${SITE}." >&2 ; exit 2 ;;
esac
: "${UPTIME_KUMA_ADMIN_PASSWORD:?set UPTIME_KUMA_ADMIN_PASSWORD}"
NAME="uptime-kuma-steps-${SITE}"
URL="http://127.0.0.1:${PORT}"

if ! docker ps -a --format '{{.Names}}' | grep -qx "${NAME}" ; then
  for i in 1 2 3 ; do docker pull -q "${IMAGE}" > /dev/null && break ; echo "The pull failed; again in 5 s." ; sleep 5 ; done
  docker volume create "${NAME}-data" > /dev/null
  docker run -d --name "${NAME}" -p "127.0.0.1:${PORT}:3001" -v "${NAME}-data:/app/data" "${IMAGE}" > /dev/null
  echo "Started ${NAME} (${IMAGE%%@*})."
elif [ "$(docker inspect -f '{{.State.Running}}' "${NAME}")" != true ] ; then
  docker start "${NAME}" > /dev/null
  echo "Started ${NAME} again."
fi
for i in $(seq 1 90) ; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "${URL}/" || true)"
  { [ "${code}" = 200 ] || [ "${code}" = 302 ] ; } && break
  sleep 2
done
[ "${code}" = 200 ] || [ "${code}" = 302 ] || { echo "${NAME} does not answer at ${URL}." >&2 ; docker logs --tail 40 "${NAME}" >&2 ; exit 1 ; }

node "${ROOT}/.github/scripts/fixtures.js" "${URL}"
