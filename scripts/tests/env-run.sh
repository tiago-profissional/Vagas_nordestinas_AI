#!/bin/bash
# Sobe a cópia isolada na porta 3155 (deixe este terminal aberto).
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$REPO/../.wt-teste"
set -a; . "$REPO/../.wt-teste.env"; set +a
# FAKE_AI=1: liga a IA apontando para o Gemini falso dos testes (porta 3156).
if [ "${FAKE_AI:-}" = "1" ]; then
  export GEMINI_API_KEY=chave-ficticia-de-teste GEMINI_BASE_URL=http://127.0.0.1:3156
fi
exec npx next dev --webpack -H 127.0.0.1 -p 3155
