# Axone · Neuroscience laboratory

[Français](README.md) · **English** · [EEG workshop guide](docs/guide-eeg.en.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)

Axone is a local research workbench for two kinds of questions. How does a simulated neuron respond when you move a current injection? What changes in a recorded human EEG around a documented event? The NEURON workbench and the EEG instruments share a research notebook. Each result carries its own source and protocol. The application interface is in French.

| Workspace | What you can do |
|---|---|
| **Laboratoire → Bibliothèque scientifique · Études EEG** | Search NEMAR, Zenodo and repositories indexed by DataCite, then open a local recording. |
| **Atelier EEG humain → Mesures** | Inspect traces, compare electrodes, annotate an interval and configure classical instruments, including waveform similarity search. |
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

Axone opens the study library. Enter **vision** and press **Rechercher**. Select a session for direct import from NEMAR or open the original repository for other records. Choose **Sur mon PC → Préparer mon expérience** to ask your own question about a local recording. **Modèle ou instrument** opens the simulation tools. [Walkthrough and instrument reference](docs/guide-eeg.en.md)

## Optional Tiny workflow

Run `bash eeg/installer.sh` to install the separate CPU environment for Tiny. On a study page, **Que puis-je tester avec cette étude ?** reads the selected recording’s event metadata before import. Eligible imported recordings support a signal/Tiny comparison on two chosen event categories. The MNE Sample demonstration also retains its original protocols. [EEG walkthrough](docs/guide-eeg.en.md) · [Historical tutorial audit, in French](docs/audit-meta.html)

## Project layout and licensing

`app/` contains the French browser interface. `scientifique/` hosts the FastAPI service, NEURON, the notebook and import jobs. `eeg/` contains the separate signal readers, classical instruments and Tiny workflows. `espace3d/` holds the 3D frontend. `stockage-local/` is the local research archive. Stop the service and back up that entire directory to preserve originals, notes and results together.

Axone's original code is MIT-licensed. Each dataset, external model and bundled dependency retains its own terms. [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Contributor guide](CONTRIBUTING.md)
