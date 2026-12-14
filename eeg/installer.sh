#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
outils="$HOME/.venvs/axone-ubm-outils"
env_eeg="$HOME/.venvs/axone-ubm"
if [[ ! -x "$outils/bin/uv" ]]; then
    python3 -m venv "$outils"
    "$outils/bin/python" -m pip install uv
fi
if [[ ! -x "$env_eeg/bin/python" ]]; then
    "$outils/bin/uv" venv --python 3.12.16 "$env_eeg"
fi
"$outils/bin/uv" pip install --python "$env_eeg/bin/python" --torch-backend cpu -r versions-ubm.txt
"$outils/bin/uv" pip check --python "$env_eeg/bin/python"
