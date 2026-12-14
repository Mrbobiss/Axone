# Axone · Laboratoire de neurosciences

**Français** · [English](README.en.md) · [Guide de l’atelier EEG](docs/guide-eeg.fr.md) · [Feuille de route](docs/roadmap.md) · [Contribuer](CONTRIBUTING.md)

Axone réunit un établi NEURON pour simuler une cellule et un atelier EEG pour explorer les enregistrements d’une étude humaine. Une simulation produit une prédiction. Une électrode EEG mesure une différence de potentiel sur le cuir chevelu. Le cahier permet de conserver la provenance, l’hypothèse et les paramètres associés à chaque observation.

| Depuis l’interface | Ce que vous pouvez faire |
|---|---|
| Laboratoire → Bibliothèque scientifique · Études EEG | Rechercher des enregistrements dans NEMAR, Zenodo et les dépôts indexés par DataCite, puis ouvrir une séance locale. |
| Laboratoire → Atelier EEG humain → Mesures | Lire les voies, annoter un passage et configurer les instruments classiques, y compris la recherche de passages ressemblants. |
| Laboratoire → Modèle ou instrument | Explorer une morphologie, placer des sondes et piloter une simulation NEURON. |
| Expériences · Cahier de recherche | Retrouver les paramètres, relire les résultats et préparer une nouvelle version. |

### Première installation

Sur Windows, le lanceur utilise **WSL 2 avec Ubuntu-22.04**. Les commandes suivantes s’exécutent dans Ubuntu, à la racine du dépôt, avec Python 3.10 et le module système `python3-venv`. L’installation utilise Internet.

```bash
python3 -m venv ~/.venvs/axone-neuron
~/.venvs/axone-neuron/bin/python -m pip install -r scientifique/requirements-3d.txt
bash eeg/installer-classiques.sh
```

Le parcours EEG classique est alors disponible. Pour préparer aussi les ateliers historiques de la cellule Allen dans une copie publique neuve, récupérez les fichiers de référence et reconstruisez l’extrait d’affichage. La commande vérifie les empreintes des fichiers Allen déjà présents. [Conditions de l’Allen Institute](https://alleninstitute.org/legal/terms-of-use)

```bash
python3 outils/obtenir_allen.py
~/.venvs/axone-neuron/bin/python -m pip install 'h5py>=3.8,<4'
~/.venvs/axone-neuron/bin/python outils/preparer.py
```

Double-cliquez sur **Demarrer-Axone.cmd** dans Windows. Sous Linux, lancez le service ci-dessous et ouvrez [le laboratoire local](http://127.0.0.1:8766/laboratoire.html).

```bash
~/.venvs/axone-neuron/bin/python -m uvicorn serveur3d:app --app-dir scientifique --host 127.0.0.1 --port 8766 --ws-max-size 2200000
```

**Première visite** · Axone ouvre la bibliothèque. Saisissez **vision**, puis **Rechercher**. NEMAR permet de choisir et d’importer une séance sur place. Les autres notices ouvrent le dépôt d’origine. Pour poser votre propre question sur un enregistrement local, ouvrez **Sur mon PC → Préparer mon expérience**. Le menu **Modèle ou instrument** donne accès aux simulations. [Guide avec les étapes et les unités](docs/guide-eeg.fr.md)

**Que puis-je tester avec cette étude ?** Ce bouton lit les annotations de la séance sélectionnée avant import. Il affiche les codes, leurs effectifs et les légendes documentées. Après import, vous pouvez comparer deux conditions, rechercher un passage ressemblant ou tester Tiny. La comparaison EEG simple/Tiny utilise un environnement Python indépendant, installé avec `bash eeg/installer.sh`. [Guide du parcours](docs/guide-eeg.fr.md) · [Audit du tutoriel historique](docs/audit-meta.html)

**Licence** · Le code original d’Axone est publié sous MIT. Les données, poids et composants tiers gardent leurs conditions respectives. [Licence MIT](LICENSE) · [Crédits et conditions par ressource](THIRD_PARTY.md)

## Ouvrir le laboratoire

Dans **Laboratoire → Modèle ou instrument → Atelier EEG humain**, vous pouvez lire le signal continu, formuler une hypothèse et lancer vos propres expériences avec ou sans les représentations de Tiny. Le [guide des instruments EEG](docs/atelier-eeg.html) explique les mesures, les essais, les témoins et la réserve. Le [rapport de reproduction du tutoriel de Meta](docs/audit-meta.html) détaille les cinq scores et leur calcul. Le lanceur sélectionne une autre adresse locale si une session antérieure occupe déjà le port.

L’expérience **Son ou image ?** se trouve dans **Expériences**. Elle utilise l’EEG humain de MNE Sample et Universal Brain Tiny sur CPU dans son propre Python. Le [protocole illustré par les courbes de l’interface](docs/son-ou-image.html) explique la préparation, les deux comparaisons, le rejeu en ligne de commande et la lecture des résultats. Le lanceur peut ouvrir le port 8767 lorsqu’une session antérieure du laboratoire occupe le port 8766.

Double-cliquer sur [Demarrer-Axone.cmd](Demarrer-Axone.cmd) pour ouvrir [Axone sur ce PC](http://127.0.0.1:8766/laboratoire.html). **Laboratoire** accueille le sélecteur de modèle, les électrodes et les simulations. **Expériences** conserve les dossiers et permet de reproduire, dupliquer, comparer, exporter et importer les expériences. **Cahier de recherche** regroupe les rapports scientifiques et les notes personnelles.

Pour conserver un essai 3D complet, utiliser **Calculer jusqu’à la fin**, puis **Enregistrer l’expérience**. Une pause permet aussi de conserver la portion déjà calculée. Un dossier mémorise le modèle, ses réglages, le SWC importé le cas échéant, les sites d’injection et de mesure, le palier et les traces affichées. **Reproduire** relance depuis le temps zéro. Une sauvegarde crée un nouveau dossier. Les entrées de validation et de sag permettent de rejouer leur palier représentatif et donnent accès au rapport de la série entière.

La base SQLite `stockage-local/carnet.sqlite3` conserve les dossiers personnels et les notes sur ce PC. Fermer le serveur avant de copier la base pour une sauvegarde complète. L’export JSON d’un dossier permet aussi de le transférer seul. Les données sources et les résultats de référence restent dans les répertoires scientifiques du dépôt.

## Ouvrir l’établi 3D sur ce PC

Le [lanceur Axone 3D](Demarrer-Axone-3D.cmd) ouvre également le Laboratoire avec le passif 3D sélectionné. Les accès directs à [l’établi](http://127.0.0.1:8766/3d/) et à [l’interface historique](http://127.0.0.1:8766/3d/classique/) restent disponibles.

1. **Repartir du repos.** Dans le panneau *Injection de courant*, cliquer sur **Conditions de base**. Le temps revient à 0 ms et tous les compartiments à −65 mV. Sur la cellule Allen, l’électrode I et la sonde A reviennent au soma, la sonde B à la dendrite la plus éloignée du soma en ligne droite. Le palier initial est de +20 pA entre 10 et 45 ms. Après un import, ce bouton réinitialise la cellule ouverte. **Cellule Allen** recharge la morphologie d’origine.
2. **Faire la première expérience.** Cliquer sur **Lancer le protocole**. En mode **Tension**, les couleurs, les valeurs des sondes et le curseur du graphe suivent le même échantillon. Utiliser **Pause** pour regarder un instant, **+ 0,25 ms** pour avancer d’un échantillon ou **Calculer jusqu’à la fin** pour pouvoir parcourir tout le résultat avec le curseur. La vitesse de lecture se règle en millisecondes simulées par seconde.
3. **Déplacer une électrode.** Glisser pour tourner, utiliser la molette pour zoomer et cliquer sur une branche. L’inspecteur indique son compartiment. **Sonde A ici** et **Sonde B ici** affichent immédiatement ses mesures déjà calculées. **Placer la stimulation ici** prépare un nouveau site d’injection. Régler le courant et la durée puis cliquer sur **Lancer le protocole** pour recommencer au temps zéro.
4. **Changer de morphologie.** **Importer un SWC** charge un arbre local avec ses coordonnées et rayons en µm. L’inspecteur permet de retrouver les régions par leur type SWC, y compris les portions étiquetées axone quand elles sont présentes.

Le SWC Allen fourni compte 2 620 points. Le moteur le représente par 39 sections et 317 compartiments. La membrane passive a une capacité de 1 µF/cm², une fuite de 0,1 mS/cm² et une résistivité axiale de 150 Ω·cm. Ces paramètres sont des hypothèses de travail. NEURON calcule les échanges électriques entre compartiments tous les 0,025 ms. Three.js et les deux tracés Plotly lisent les tensions de ces compartiments échantillonnées tous les 0,25 ms. Cette expérience permet d’étudier l’atténuation passive. La reproduction des potentiels d’action de cette cellule demandera des conductances régionales et une confrontation aux enregistrements.

### Explorer l’anatomie

Dans l’établi, les cadrages **Neurone entier**, **Soma**, **Jonction**, **Branche** et **Membrane** rapprochent la caméra de la structure. Le double-clic centre la zone touchée. En mode **Pédagogique**, la liste **Intérieur** donne accès à la coupe et à la transparence. Les trois modes, les approximations et les captures du véritable établi sont documentés dans le [cahier d’anatomie](docs/anatomie-3d.html).

Les sources du [moteur NEURON](scientifique/experience3d.py), de la [géométrie électrique](scientifique/morphologie.py) et de la [scène Three.js](espace3d/scene.ts) sont incluses. Pour recréer le service dans Ubuntu 22.04, créer l’environnement Python indiqué ci-dessous puis installer `scientifique/requirements-3d.txt` avec son pip. Depuis la racine du projet, le lancement manuel s’effectue ainsi.

```bash
~/.venvs/axone-neuron/bin/python -m pip install -r scientifique/requirements-3d.txt
~/.venvs/axone-neuron/bin/python -m uvicorn serveur3d:app --app-dir scientifique --host 127.0.0.1 --port 8765 --ws-max-size 2200000
```

Le navigateur utilise le bundle local fourni. Pour le reconstruire après une modification de l’interface, exécuter `npm ci` puis `npm run build` dans `espace3d`.

## Projet et premier atelier scientifique

Le [cahier des charges](docs/cahier-des-charges.md) décrit les six phases du projet et les critères de fidélité du premier neurone mammalien. Le [premier atelier](docs/atelier-membrane.md) part d’une membrane passive puis introduit les canaux sodium et potassium. Le module Python appelle directement NEURON sous Ubuntu 22.04/WSL 2. Il enregistre les tensions et les courants et génère un [rapport Plotly hors ligne](scientifique/sorties/atelier.html).

Pour recréer l’environnement depuis Ubuntu à la racine du dépôt, exécuter les commandes suivantes. Le fichier verrouillé correspond aux versions testées avec Python 3.10.

```bash
python3 -m venv ~/.venvs/axone-neuron
~/.venvs/axone-neuron/bin/python -m pip install -r scientifique/requirements-lock.txt
~/.venvs/axone-neuron/bin/python -m unittest discover -s scientifique -v
~/.venvs/axone-neuron/bin/python scientifique/atelier.py
```

## Prototype de comparaison Allen

Ouvrir **index.html** dans un navigateur sur le PC. Les courbes, les paramètres, la reconstruction anatomique et les calculs fonctionnent hors ligne. Le projet comprend les sources et les fichiers biologiques originaux.

**Conditions de base · essai 30** sous **Relancer la simulation** restaure les sept paramètres du modèle, l’essai à +110 pA pendant une seconde et la vue complète. Le calcul repart aussitôt. **Rétablir les paramètres initiaux** conserve l’essai sélectionné.

## Première expérience

1. Sélectionner l’essai 30. L’électrode a injecté +110 pA pendant une seconde. La courbe verte montre la tension mesurée dans la cellule de souris. L’orange montre la réponse du modèle au même courant.
2. Cliquer sur **K⁺ −15 %**. La conductance maximale du potassium passe de 36 à 30,6 mS/cm², puis à 26,0 au clic suivant. Le bilan au-dessus du graphe compare le nombre de pics au calcul précédent du même essai. Le tracé violet conserve le témoin initial. **Rétablir les paramètres initiaux** permet de repartir du témoin.
3. Cliquer sur **Comparer les essais** pour vérifier l’effet aux autres intensités. Utiliser les essais 22, 27, 28 et 30 pour régler le modèle. Fixer les paramètres avant de révéler le test 35.
4. **Exporter** enregistre un fichier JSON avec le stimulus, les tensions, les paramètres, les temps de pics et l’empreinte des données brutes. **Protocole → Reprendre une expérience exportée** relance le calcul. Cliquer sur l’image du neurone pour faire tourner la reconstruction dendritique.

Le calcul se met à jour lorsque l’on déplace un curseur ou que l’on saisit une valeur valide. Pour préparer plusieurs changements en une fois, décocher **Recalcul automatique** puis utiliser **Relancer la simulation**. Chaque relance explicite recalcule la tension, numérote le résultat et retrace la courbe orange. Le panneau dépliable donne accès à la capacité spécifique et aux potentiels d’inversion du sodium et du potassium. Les anciens exports HH-1.0 retrouvent les valeurs historiques de ces trois paramètres.

## Référence biologique

La cellule Allen 464212183 (*Mus musculus*, Sst-IRES-Cre;Ai14-165865.05.02.01) a été enregistrée in vitro. Les données proviennent de l’Allen Institute for Brain Science. [Fiche expérimentale](https://celltypes.brain-map.org/experiment/electrophysiology/464212183) · [Exemple d’analyse AllenSDK](https://alleninstitute.github.io/AllenSDK/_static/examples/nb/cell_types.html)

Le catalogue situe ce spécimen en couche 5 du cortex visuel primaire (VISp5). Les modèles périsomatique **472299363** et all-active **497233216** sont tous deux associés à ce spécimen et à la reconstruction **491119537**. Ces identifiants désignent des modèles publiés indépendamment du modèle HH générique exécuté par le navigateur et du TP sous NEURON. L’essai 35 déjà consulté dans le prototype sert de démonstration de la séparation réglage/test. Une validation prospective demandera des données gardées à l’écart jusqu’au gel des paramètres. [Catalogue Allen et enregistrements](https://celltypes.brain-map.org/experiment/electrophysiology/464212183) · [Documentation des modèles biophysiques Allen](https://alleninstitute.github.io/AllenSDK/biophysical_models.html)

Les fichiers originaux se trouvent dans `donnees/`. [Courant et tension au format NWB](https://api.brain-map.org/api/v2/well_known_file_download/491202878) · [Reconstruction dendritique SWC](https://api.brain-map.org/api/v2/well_known_file_download/491119539)

Les extraits incluent les 100 ms avant le palier et les 100 ms après. La préparation conserve un échantillon sur dix (200 kHz vers 20 kHz), arrondit les tensions à 0,001 mV et conserve les transitions du courant. Le NWB contient la résolution originale. Pour ces essais, le nombre de passages montants à 0 mV pendant le palier, espacés d’au moins 2 ms, coïncide avec le nombre d’annotations Allen. Les instants de passage à 0 mV et les instants de seuil d’Allen utilisent des définitions différentes.

## Modèle et vérification

Le moteur dans `modele.js` intègre un compartiment de Hodgkin–Huxley avec activation et inactivation du sodium, activation du potassium et courant de fuite. La tension initiale est −65 mV, les potentiels d’inversion sont +50, −77 et −54,387 mV. La capacité spécifique vaut 1 µF/cm². Les variables de porte et la tension sont mises à jour successivement par relaxation exponentielle, par pas de 0,025 ms. Le moteur utilise le stimulus enregistré comme entrée. [Modèle de référence dans ModelDB](https://modeldb.science/5426) · [Mécanisme HH dans NEURON](https://www.neuronsimulator.org/en/latest/progref/modelspec/programmatic/mechanisms/mech.html)

Les paramètres initiaux emploient la cinétique classique de l’axone de calmar à 6,3 °C. La surface effective de 1 600 µm² est un choix de modélisation. L’anatomie de souris est affichée à titre de référence. Le modèle électrique actuel regroupe toute la membrane dans un compartiment. L’écart avec la cellule représente le point de départ du travail de calibration. Une perturbation de K⁺ produit une prédiction du modèle ; les enregistrements Allen fournis correspondent à la cellule témoin.

Le calcul indépendant dans `outils/controle_brian2.py` utilise Brian2 2.9.0, les mêmes constantes et un intégrateur Runge–Kutta d’ordre 4. Ses résultats pour les cinq essais se trouvent dans `donnees/controle-brian2.json`. Le nombre de pics et la latence du premier pic sont les deux critères du contrôle numérique. La comparaison avec la tension expérimentale évalue séparément la fidélité biologique.

## Exécution en série

Depuis le dossier du projet avec Node.js, ces commandes rejouent un essai, contrôlent le moteur ou exportent les résultats de plusieurs expériences dans un CSV.

```powershell
node executer.cjs 30
node outils/verifier.cjs
node outils/balayage.cjs > serie-potassium.csv
```

Le balayage par défaut compare le potassium à 36 et à 30,6 mS/cm² sur les quatre essais d’exploration. Pour une grille personnelle, enregistrer par exemple le JSON ci-dessous dans `grille.json`, puis exécuter `node outils/balayage.cjs grille.json > resultats.csv`. Le moteur exécute toutes les combinaisons. Les clés facultatives sont `area` (µm²), `sodium`, `potassium` et `leak` (mS/cm²), `capacitance` (µF/cm²), `eNa` et `eK` (mV).

```json
{"essais": [22, 27, 28, 30], "grille": {"sodium": [100, 120], "potassium": [30.6, 36]}}
```

Les scripts de préparation permettent de régénérer les données affichées et le contrôle indépendant. Ils ont été exécutés avec Python 3.12. Depuis un environnement Python de travail, utiliser les commandes suivantes.

```powershell
python -m pip install h5py==3.13.0 numpy==2.2.6 brian2==2.9.0
python outils/preparer.py
python outils/controle_brian2.py
node outils/verifier.cjs
```

## Suite du laboratoire

Le prochain jalon consiste à comparer un modèle actif publié adapté à ce type de cellule, avec ses conditions expérimentales et sa licence, puis à évaluer ses prédictions sur des stimuli réservés. L’établi permet déjà d’étudier l’influence de la distance et du site d’injection sur la réponse passive. La transmission synaptique demandera des enregistrements adaptés à deux cellules connectées. Les réseaux, la plasticité et les expériences de mémoire formeront les étapes suivantes.
