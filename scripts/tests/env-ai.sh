#!/bin/bash
# Sobe o serviço de IA (Python, pasta ai-service) para os testes, na porta 8155 (deixe este terminal aberto).
# Ele fala com o Gemini falso dos testes (porta 3156), nunca com o Gemini de verdade.
# AI_SERVICE_DIR e AI_SERVICE_PYTHON mudam onde estão o código e o Python.
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "${AI_SERVICE_DIR:-$REPO/../ai-service-ia}" || exit 1
export ENVIRONMENT=test AI_SERVICE_PORT=8155 INTERNAL_TOKEN=token-de-teste-ia
export GEMINI_API_KEY=chave-ficticia-de-teste GEMINI_BASE_URL=http://127.0.0.1:3156
exec "${AI_SERVICE_PYTHON:-$REPO/../ai-service/.venv/Scripts/python.exe}" -m app
