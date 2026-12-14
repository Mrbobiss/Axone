#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
env_eeg="${AXONE_CLASSIQUE_ENV:-$HOME/.venvs/axone-eeg-classique}"
python3 -m venv "$env_eeg"
"$env_eeg/bin/python" -m pip install --disable-pip-version-check -r requirements-classiques.txt
"$env_eeg/bin/python" traduire_notice.py --installer
