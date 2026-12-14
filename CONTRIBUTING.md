# Contribuer à Axone · Contributing to Axone

[Français](README.md) · [English](README.en.md)

## Français

Les propositions et les tickets sont bienvenus en français ou en anglais. Décrivez le parcours dans l’interface, le résultat attendu et un exemple synthétique reproductible. Pour une nouvelle mesure, précisez l’unité, le repère temporel, la méthode de calcul et une limite scientifique.

Installez les environnements décrits dans le README. Les commandes ci-dessous vérifient l’import, le cahier et les instruments sur des données fictives. Ouvrez ensuite la bibliothèque, le lecteur EEG et l’établi NEURON pour vérifier la navigation. Les expériences de référence et les données de validation ont une provenance à préserver. Excluez du dépôt les carnets privés, les fichiers de participants et les poids téléchargés.

## English

Issues and contributions are welcome in French or English. Describe the path through the interface, the expected result and a reproducible synthetic example. For a new instrument, document units, timing, computation and a scientific limitation. Install the environments from the README, run the checks below and review the library, signal viewer and NEURON navigation. Preserve the provenance of reference results and validation data. Keep private notebooks, participant files and downloaded weights out of commits.

```bash
(cd scientifique && ~/.venvs/axone-neuron/bin/python -m unittest -v test_bibliotheque test_observations_eeg)
(cd eeg && ~/.venvs/axone-eeg-classique/bin/python -m unittest -v test_instruments_classiques)
```

Le code original proposé à Axone est contribué sous MIT. Identifiez toute ressource tierce et sa licence dans votre proposition. Original code contributions are submitted under MIT. Document the source and terms of any third-party material in your change. [MIT](LICENSE) · [Crédits / notices](THIRD_PARTY.md)
