#!/bin/bash
# Sobe a cópia isolada na porta 3155 (deixe este terminal aberto).
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$REPO/../.wt-teste"
set -a; . "$REPO/../.wt-teste.env"; set +a
# FAKE_AI=1: liga a IA apontando para o serviço de IA de teste (porta 8155, veja env-ai.sh).
if [ "${FAKE_AI:-}" = "1" ]; then
  # O Next.js não fala com o Gemini: fala com o serviço de IA (env-ai.sh), que fala com o Gemini falso.
  export AI_SERVICE_URL=http://127.0.0.1:8155 AI_SERVICE_TOKEN=token-de-teste-ia
fi
exec npx next dev --webpack -H 127.0.0.1 -p 3155
