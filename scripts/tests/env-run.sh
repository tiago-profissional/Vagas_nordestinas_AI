#!/bin/bash
# Sobe a cópia isolada na porta 3155 (deixe este terminal aberto).
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$REPO/../.wt-teste"
set -a; . "$REPO/../.wt-teste.env"; set +a
exec npx next dev --webpack -H 127.0.0.1 -p 3155
