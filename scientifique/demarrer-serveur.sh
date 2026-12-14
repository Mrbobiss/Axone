#!/usr/bin/env bash
set -eu

port=$1
journal=$(wslpath -u "$2")
# Le solveur démarre de nouveaux processus après la fermeture du lanceur Windows.
# Ils doivent hériter de descripteurs encore ouverts, y compris pour stdout.
exec </dev/null >>"$journal" 2>&1
exec "$HOME/.venvs/axone-neuron/bin/python" -m uvicorn serveur3d:app \
    --app-dir scientifique --host 127.0.0.1 --port "$port" --ws-max-size 2200000
