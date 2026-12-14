# Première séance dans Axone

[English](guide-eeg.en.md) · [Installation](../README.md)

## Trouver une acquisition

1. À l’accueil, tapez *audition* puis **Rechercher**. Axone interroge NEMAR, Zenodo et l’index DataCite. **Sources et mots-clés** permet de choisir un dépôt ou de modifier les traductions. L’index inclut entre autres OpenNeuro, Figshare et Dryad. Deux notices au même DOI et les versions identifiables d’une étude NEMAR, OpenNeuro ou Figshare sont regroupées. Le compteur porte sur les notices chargées. Des études publiées sous plusieurs identifiants peuvent apparaître plusieurs fois.
2. Cliquez sur **Consulter l’étude**. Une notice externe ouvre la fiche du dépôt, où les auteurs indiquent les fichiers et leurs conditions d’accès. Après téléchargement, cliquez sur **Importer mes fichiers** pour récupérer les formats pris en charge. Pour NEMAR, ouvrez la fiche de la séance et cliquez sur **Lire la notice en français**. Un identifiant NEMAR saisi dans la recherche ouvre directement cette fiche.
3. Choisissez le participant, la séance, la tâche et l’enregistrement. Dépliez la liste des fichiers pour comparer la taille de la sélection à celle de l’étude. L’aperçu distant lit quelques secondes de la première voie pour les fichiers BrainVision compatibles avec la lecture partielle.
4. Cliquez sur **Importer la sélection**. **Sur mon PC** affiche la progression et propose **Interrompre** ou **Reprendre**. La séance devient disponible après vérification des originaux et indexation. En cas de disque plein, libérez de la place pour les originaux et l’index, puis reprenez.
5. Pour vos propres données, **Importer un fichier** accepte FIF, EDF, BDF, BrainVision et EEGLAB. Joignez les compagnons du signal ou sélectionnez tout le dossier BIDS. Un signal sans événements reste exploitable pour un spectre. La topographie demande des positions connues.

## Du signal au protocole

Dans **Sur mon PC → Préparer mon expérience**, choisissez une mesure, une comparaison entre conditions, un motif ou un décodage avec Tiny. **Ouvrir les réglages** reprend la question choisie dans le formulaire. Vous pouvez la garder, la préciser ou écrire votre propre hypothèse. Vérifiez la période, les électrodes et les conditions. Pour les instruments classiques, **Enregistrer le brouillon** conserve le projet dans **Expériences**. **Vérifier le protocole** indique notamment les essais retenus pour une comparaison autour de marqueurs. **Lancer le protocole vérifié** calcule les courbes. Depuis **Expériences → Préparer une expérience EEG**, vous retrouvez le même choix de séances.

Sur la fiche NEMAR, **Que puis-je tester avec cette étude ?** compte les événements horodatés du passage et lit les légendes BIDS applicables. Un code sans légende reste une étiquette à vérifier. **Choisir cette question** prépare la suite du parcours. Cliquez séparément sur **Importer la sélection**, puis sur **Sur mon PC → Reprendre ma question**. Pour une séance déjà présente, **Ouvrir les réglages** mène directement à l’atelier.

Pour tester Tiny, sélectionnez deux marqueurs répétés, les voies et une fenêtre de 100 à 1 000 ms sur un import. Chaque méthode reçoit les mêmes essais et le même classifieur. Le test utilise tour à tour chacun des cinq blocs chronologiques de cette séance, et chaque bloc doit contenir les deux catégories retenues. Un témoin mélange les étiquettes dans chaque bloc. Le bouton **Lancer les deux décodeurs** déclenche le calcul local. Une différence de score porte sur cette séance. Une généralisation à une autre personne demande une évaluation indépendante.

Le filtre de ce protocole requiert une fréquence supérieure à 150 Hz. Si des voies manquent de positions, décochez-les ou autorisez explicitement une estimation par le montage standard. Les voies estimées sont consignées dans le résultat. La recherche **Passages ressemblants** utilise la corrélation des courbes et fonctionne sans Tiny ni marqueurs. Choisissez un passage de référence, une zone à explorer et les voies. Chaque résultat renvoie à son instant dans le signal. Une ressemblance peut aussi provenir d’un artefact.

**Sur mon PC → Ouvrir dans Mesures** ouvre la séance. La vue individuelle suit une voie. La vue multicanal aligne les voies sur la même échelle de temps, avec un curseur commun et les marqueurs fournis par l’acquisition. Une sélection sur la tête sert à comparer les courbes. Les voies de calcul se choisissent dans le protocole. Une surface ou une position d’électrode absente est signalée.

Un **µV** est un millionième de volt. La tension dépend de la référence d’enregistrement. Un **échantillon** est une mesure à un instant donné. À **200 Hz**, il y a 200 échantillons par seconde, soit un pas de **5 ms**. Le gain vertical règle l’échelle de lecture et la vitesse contrôle le défilement. Les marqueurs indiquent les temps consignés par le système d’acquisition, avec la précision et la latence de ce système.

Sélectionnez un passage sur une courbe et enregistrez votre observation. Depuis le cahier, rouvrez le passage ou créez un brouillon lié. Dans **Instruments et protocoles EEG classiques**, choisissez l’instrument, écrivez votre hypothèse, sélectionnez les voies et réglez la fenêtre. La fin de la fenêtre est exclue. **Enregistrer le brouillon** conserve les réglages. **Vérifier le protocole** contrôle la faisabilité. **Lancer le protocole vérifié** exécute la mesure. L’export JSON conserve paramètres et valeurs. Les graphiques Plotly proposent aussi l’export PNG.

Pour deux potentiels évoqués à une même électrode, réglez **Modifier la période de lecture** pour colorer un intervalle en millisecondes par rapport au marqueur. Sous le graphique, **Ce que montre ton résultat** explique l’écart moyen, le sens de la différence et les limites de l’observation. Pour les deux sons du protocole MMN d’ERP CORE v1.1.1, le texte reprend la légende publiée avec l’étude. Survolez une courbe pour lire l’écart à un instant précis.

| Instrument | Mesure et interprétation |
|---|---|
| Potentiels évoqués | Moyenne des tensions alignées sur les événements d’une même condition, en µV. Une variation de latence entre essais peut atténuer un pic. |
| Pré-stimulus | Mesure la tension avant le marqueur. L’ordre des essais et le filtrage de l’enregistrement peuvent contribuer à une différence. |
| Spectre | Welch estime une densité en µV²/Hz et sa puissance intégrée en µV² dans la bande choisie. La durée du segment limite la résolution. |
| Temps-fréquence | Les ondelettes de Morlet indiquent quand la puissance varie. Les bords sans support complet sont masqués. Une référence permet d’exprimer la variation en dB. |
| Cohérence | Estime l’association entre deux voies à chaque fréquence, de 0 à 1. Une référence commune ou la conduction de volume peut accroître la valeur. |
| Artefacts | Signale les fenêtres qui dépassent vos seuils de saut ou d’amplitude, ou paraissent plates. Un signalement demande une inspection. |
| Topographie animée | Interpole les tensions entre électrodes de position connue à des instants successifs. Les couleurs entre les capteurs sont estimées. Cette carte ne localise pas les sources corticales. |

Chaque instrument comporte **Comprendre cet instrument** avec sa mesure, sa méthode de calcul, son usage et ses limites. Pour partager une observation, choisissez explicitement les données à exporter et vérifiez les conditions de l’étude. Pour sauvegarder le laboratoire, arrêtez le service et copiez tout le dossier `stockage-local/`. Les fichiers déclarés en réserve restent destinés à une validation future. [Crédits et conditions](../THIRD_PARTY.md)
