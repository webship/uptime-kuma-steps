#!/usr/bin/env bash
# Removes a test site of this pack (v2 or v1): its container and its volume. The image stays.
set -euo pipefail
SITE="${1:-v2}"
case "${SITE}" in v2|v1) ;; *) echo "A site is v2 or v1, not ${SITE}." >&2 ; exit 2 ;; esac
NAME="uptime-kuma-steps-${SITE}"
docker rm -f "${NAME}" > /dev/null 2>&1 && echo "Removed the container ${NAME}." || echo "No container ${NAME}."
docker volume rm "${NAME}-data" > /dev/null 2>&1 && echo "Removed the volume ${NAME}-data." || echo "No volume ${NAME}-data."
