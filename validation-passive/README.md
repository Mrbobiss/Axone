# Validation passive somatique

Ouvrir [le rapport](rapport.html) dans un navigateur. Les courbes et leurs données sont incluses et consultables hors ligne. Le [protocole](protocole.md), le [gel avant test](resultats/gel.json) et les [résultats réservés](resultats/tests.json) documentent la séparation des phases.

Les archives NPZ contiennent les variations de tension en mV et les temps en ms. Pour les paliers, la tension absolue enregistrée s’obtient en ajoutant `baseline_bio_mv`. Pour l’essai 43, les courbes sont alignées sur chaque impulsion et moyennées par signe. Les fichiers NWB et SWC originaux sont dans le dossier `donnees`.

## Reproduction sous Linux ou Ubuntu/WSL

Depuis la racine du laboratoire, utiliser Python 3.10, les versions de `scientifique/requirements-lock.txt` et h5py 3.13.0. Les commandes suivantes emploient un environnement scientifique dédié et écrivent dans un autre dossier pour conserver les résultats de la première évaluation.

```bash
python3 -m venv ~/.venvs/axone-validation
~/.venvs/axone-validation/bin/python -m pip install -r scientifique/requirements-lock.txt h5py==3.13.0
~/.venvs/axone-validation/bin/python validation-passive/analyse.py calibration --sortie /tmp/axone-reproduction
~/.venvs/axone-validation/bin/python validation-passive/analyse.py validation --sortie /tmp/axone-reproduction
```

`rapport.py` produit le rapport HTML à partir du dossier archivé `resultats`. Le rendu HTML et les deux ateliers sont indépendants du processus de calcul. Réexécuter la validation reproduit l'analyse des mêmes données et conserve leur statut d'essais déjà ouverts.
