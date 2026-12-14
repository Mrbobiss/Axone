# Axone · Neuroscience laboratory

[Français](README.md) · **English** · [EEG workshop guide](docs/guide-eeg.en.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)

Axone is a local research workbench for two kinds of questions. How does a simulated neuron respond when you move a current injection? What changes in a recorded human EEG around a documented event? The NEURON workbench and the EEG instruments share a research notebook. Each result carries its own source and protocol. The application interface is in French.

| Workspace | What you can do |
|---|---|
| **Laboratoire → Bibliothèque scientifique · NEMAR** | Search a study, read its description, select a recording and keep a verified local copy. |
| **Atelier EEG humain → Mesures** | Inspect traces, compare electrodes, annotate an interval and configure seven classical instruments. |
| **Laboratoire → Modèle ou instrument** | Open a morphology, place probes and control a NEURON simulation. |
| **Expériences** and **Cahier de recherche** | Reopen an experiment, inspect its settings, follow an observation back to the signal or create a new protocol. |

## Install and launch

The Windows launcher expects WSL 2 and a distribution named **Ubuntu-22.04**. In Ubuntu, start at the repository root with Python 3.10 and the system package `python3-venv` available. You need internet access for the installation.

```bash
python3 -m venv ~/.venvs/axone-neuron
~/.venvs/axone-neuron/bin/python -m pip install -r scientifique/requirements-3d.txt
bash eeg/installer-classiques.sh
```

This installs the local server, NEURON, the classical EEG environment and the local English-to-French study translator. To also use the historical Allen cell workbenches in a fresh public checkout, download the two original reference files and prepare the display extract. Existing originals are checked by SHA-256. [Allen Institute terms](https://alleninstitute.org/legal/terms-of-use)

```bash
python3 outils/obtenir_allen.py
~/.venvs/axone-neuron/bin/python -m pip install 'h5py>=3.8,<4'
~/.venvs/axone-neuron/bin/python outils/preparer.py
```

On Windows, double-click **Demarrer-Axone.cmd**. On Linux, run the command below and open the [local laboratory](http://127.0.0.1:8766/laboratoire.html).

```bash
~/.venvs/axone-neuron/bin/python -m uvicorn serveur3d:app --app-dir scientifique --host 127.0.0.1 --port 8766 --ws-max-size 2200000
```

## First visit

Choose **Bibliothèque scientifique · NEMAR**, type **vision**, and press **Rechercher**. Select a study and participant to see the file list and transfer size. After an import, open **Sur mon PC → Ouvrir dans Mesures**. You can inspect the signal before defining a hypothesis or launching an analysis. [Walkthrough and instrument reference](docs/guide-eeg.en.md)

## Optional Tiny workflow

Run `bash eeg/installer.sh` to install the separate CPU environment for Tiny. The decoding demonstration uses MNE Sample. Its five-fold tutorial score and its chronological blocked protocol are archived separately. Imported generic recordings use the classical workshop. [Tutorial audit, in French](docs/audit-meta.html) · [Meta notebook at the audited revision](https://github.com/facebookresearch/universal-brain/blob/8bb91c7dfe6336eb3839436aee4568d4b9bad0ed/tutorials/eeg_meg_decoding.ipynb)

## Project layout and licensing

`app/` contains the French browser interface. `scientifique/` hosts the FastAPI service, NEURON, the notebook and import jobs. `eeg/` contains the separate signal readers, classical instruments and Tiny workflows. `espace3d/` holds the 3D frontend. `stockage-local/` is the local research archive. Stop the service and back up that entire directory to preserve originals, notes and results together.

Axone's original code is MIT-licensed. Each dataset, external model and bundled dependency retains its own terms. [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Contributor guide](CONTRIBUTING.md)
