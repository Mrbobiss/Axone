# Axone · Cahier des charges du laboratoire

Le [texte de projet transmis](projet-transmis.txt) conserve le détail des étapes, les instruments souhaités et le calendrier indicatif. Le schéma copié dans ce texte a été retranscrit en une ligne lisible.

## Finalité

Construire sur le PC un laboratoire de neurosciences dans lequel l’expérimentateur formule une hypothèse, intervient sur un modèle, observe les changements et confronte ses prédictions à des enregistrements biologiques. Le même protocole doit pouvoir être exécuté depuis une interface graphique ou en série depuis Python.

## Conservation et continuité scientifique

Chaque ajout enrichit le laboratoire existant. Toute suppression ou tout remplacement d’une expérience exige l’accord explicite de l’utilisateur. L’accueil commun donne accès à toutes les expériences, aux diagnostics et aux rapports. Un inventaire précède les nouvelles expériences.

Les versions historiques coexistent dans l’application et dans Git. L’expérimentateur doit pouvoir choisir un ancien modèle, travailler sur une copie de ses paramètres, reproduire son expérience puis comparer plusieurs modèles sous un protocole identique. Les références gelées conservent leurs données et leurs paramètres.

Chaque dossier d’expérience conserve l’objectif, l’hypothèse, le protocole, les paramètres, les graphiques, les résultats, les limites et les conclusions. Les résultats distinguent les mesures biologiques, les simulations Axone et les simulations externes importées. Chaque mécanisme dispose d’une explication pédagogique en français. La navigabilité et la reproductibilité des expériences historiques font partie des contrôles de livraison. [Instructions permanentes](../AGENTS.md) · [Inventaire et navigation](../laboratoire.html)

## Navigation et dossiers d’expérience

**Laboratoire** regroupe le sélecteur de modèle, les électrodes, les paramètres, le protocole et les graphes. **Expériences** conserve les configurations, les résultats enregistrés, les copies et les comparaisons. **Cahier de recherche** rassemble les observations, les hypothèses, les sources et les rapports. Chaque nouvelle expérience utilise le même espace de manipulation. Les instruments disponibles dépendent du modèle.

## Ce que doit permettre le laboratoire

| Phase | Ce que fera l’expérimentateur | Comment constater que cela fonctionne |
|---|---|---|
| 1 · Fondations | Décrire une expérience en Python et la lancer avec NEURON sous Ubuntu/WSL. | Une commande reproduit le calcul et ses tests dans un environnement dont les versions sont enregistrées. |
| 2 · Une cellule | Créer une membrane passive, introduire Na⁺ et K⁺, puis importer un neurone pyramidal cortical de souris. Modifier une propriété et rejouer le même stimulus. | Vérifier le modèle passif contre sa solution analytique. Évaluer ensuite les prédictions du neurone mammalien avec des mesures réservées. |
| 3 · Instruments | Sélectionner une dendrite en 3D, y stimuler ou y mesurer tension et courants. Démarrer, suspendre, avancer d’un pas, changer la vitesse de lecture et intervenir au temps simulé choisi. | L’électrode, le graphe et la couleur du segment correspondent au même lieu et au même instant du calcul. Recharger un état à mi-parcours reproduit la suite du signal dans la tolérance définie pour le solveur. |
| 4 · Interactions | Relier deux cellules, modifier un délai synaptique, introduire excitation, inhibition puis plasticité. Construire progressivement des réseaux de 3, 10, 30 et 100 cellules. | Mesurer le délai et la réponse postsynaptique, puis la variation d’efficacité d’une connexion sous un protocole défini. Mesurer temps de calcul et mémoire avant d’augmenter la taille. |
| 5 · Expériences | Dupliquer un environnement, enregistrer un témoin, automatiser un balayage, interrompre et reprendre une série. | Chaque essai est identifiable et reproductible. La reprise conserve les essais achevés. Les comparaisons portent sur des protocoles et des unités compatibles. |
| 6 · Recherche | Tester une hypothèse sur la mémoire, l’apprentissage, la décision, l’émergence ou la sensibilité aux conditions initiales. Étudier une prédiction précise d’une théorie de la conscience. | Définir à l’avance une observation qui contredirait l’hypothèse, un témoin et les limites de l’interprétation. |

## Fidélité biologique visée pour la première version

**La cible est la réponse électrique d’une cellule pyramidale identifiée du cortex de souris, dans les conditions d’un enregistrement publié.** Le premier TP prépare à cette cible. Le modèle classique de Hodgkin–Huxley y sert à apprendre la dynamique des canaux et à contrôler le calcul. La référence antérieure d’Axone, Allen 464212183, est une cellule de lignée Sst à dendrites sans épines. Elle reste disponible pour apprendre à manipuler des enregistrements. La cellule pyramidale de référence reste à sélectionner.

1. **Choisir le spécimen.** Vérifier l’espèce, l’aire, le type pyramidal sur des éléments anatomiques documentés, l’identifiant commun des mesures et du SWC, les stimuli enregistrés et les conditions du bain. Chercher le modèle publié de la même cellule, conserver sa provenance et sa licence. Distinguer une branche reconstruite, une extrémité coupée et une géométrie ajoutée par hypothèse.
2. **Construire le modèle électrique.** Représenter le soma et l’arbre dendritique par des sections NEURON divisées en segments. Documenter les hypothèses pour le segment initial et l’axone. Commencer par les propriétés passives, puis ajouter les conductances actives dont l’effet peut être testé. Les courants calciques et la concentration intracellulaire demanderont des mesures ou des contraintes publiées. La pompe, la myéline et le métabolisme dépendront de la question.
3. **Séparer réglage et évaluation.** Avant tout ajustement, consigner les essais et familles de stimuli utilisés pour le réglage, ainsi que ceux réservés à l’évaluation. Vérifier quels essais ont déjà servi à ajuster un modèle importé. Figer les paramètres avant d’ouvrir les réponses réservées. En cas de nouvel ajustement, réserver un nouveau jeu de test.
4. **Quantifier la fidélité.** Sur les traces sous le seuil, mesurer le repos en mV, la résistance d’entrée en MΩ et la constante de temps en ms. Sur les traces avec décharge, comparer le seuil avec une même définition, l’amplitude, la largeur à mi-hauteur, la latence, la fréquence et l’adaptation. Mesurer la récupération sur des stimulations appariées si elles existent. Publier les écarts par essai et par grandeur, avec les paramètres d’extraction.
5. **Décider sur des observations.** Estimer la variabilité sur les répétitions biologiques disponibles et convenir des tolérances avant le test. En l’absence de répétitions, publier l’erreur observée et expliciter l’incertitude. Une concordance au soma laisse ouvertes plusieurs distributions possibles de canaux dendritiques.

## Architecture retenue

Le moteur **Python + NEURON** reçoit la géométrie, les mécanismes, le protocole et les conditions initiales. Il retourne des signaux avec unités et positions, et peut fonctionner sans serveur ni navigateur. **NumPy/SciPy** portent l’analyse. **FastAPI** exposera les modèles, expériences et exécutions. **Angular** pilotera les instruments, **Three.js** affichera les compartiments et **Plotly** les traces. **SQLite** conservera d’abord les métadonnées des expériences. Les enregistrements volumineux iront dans des fichiers **HDF5/NWB** référencés par leur empreinte. PostgreSQL accompagnera d’éventuels besoins de concurrence.

Une fiche d’expérience conserve la question, l’hypothèse, le témoin, les paramètres modifiés, le protocole, le nombre de répétitions, les résultats et les limites. Chaque exécution conserve les versions du code et du moteur, le pas de temps, la température, la morphologie, les conditions initiales, les éventuelles graines aléatoires et la provenance des données. Une sauvegarde en cours d’exécution devra aussi conserver les variables des mécanismes, les événements synaptiques en attente et l’état des générateurs aléatoires.

## Travail de départ

Le premier atelier suit la progression membrane passive → potentiel d’action → prise en main de NEURON. L’interface historique en JavaScript permet de consulter les mesures Allen et le contrôle Brian2. Le nouveau moteur scientifique s’exécute sous Ubuntu. La migration de l’interface et la sélection de la cellule pyramidale constituent des jalons distincts.

[Atelier sur la membrane et Hodgkin–Huxley](atelier-membrane.md) · [Données de la cellule Sst existante](https://celltypes.brain-map.org/experiment/electrophysiology/464212183) · [Prise en main officielle de NEURON](https://www.neuronsimulator.org/en/8.2.4/tutorials/scripting-neuron-basics.html)

## Plan de l’espace de travail 3D

**Point de départ.** Le fichier SWC local de la cellule Sst 464212183 contient 2 620 points, dont un de type soma, 2 605 de type dendrite et 14 de type axone. Ces nombres comptent des points de reconstruction. Le catalogue décrit la reconstruction comme dendritique. La portée anatomique des 14 points de type axone devra donc être documentée. Le comparateur historique projette ces coordonnées sur un canevas et exécute un modèle HH à un compartiment.

**État de la réalisation.** L’établi local importe un SWC et relie la vue Three.js à un processus NEURON dédié à chaque session. Sur cette cellule, 39 sections forment 317 compartiments passifs. Les électrodes virtuelles, les deux traces synchronisées et les commandes de temps sont utilisables. Le solveur avance par blocs à la demande. Le pas d’affichage de 0,25 ms correspond à dix pas du solveur. Un changement de stimulation démarre une nouvelle expérience depuis le repos. Le volet scientifique suivant porte sur les canaux actifs et la validation expérimentale. [Lancement et première expérience](../README.md#ouvrir-létabli-3d-sur-ce-pc)

| Livraison proposée | Travail à réaliser | Vérification observable |
|---|---|---|
| 1 · Anatomie navigable | Ajouter un espace Angular/Three.js accessible depuis Axone. Importer un SWC local, vérifier identifiants, ascendance, rayons et coordonnées. Préserver les types présents, les unités en µm et les identifiants originaux. Prévoir rotation, déplacement, zoom et sélection par clic. | Importer le SWC Allen, sélectionner le soma, une branche dendritique et une portion étiquetée axone. Afficher l’identifiant et le type de la sélection. Utiliser des couleurs anatomiques tant que la vue présente uniquement la morphologie. |
| 2 · Membrane distribuée | Importer la même géométrie dans NEURON. Construire les sections et choisir leur subdivision électrique. Associer chaque portion de la vue à une section et à son segment. Spécifier capacité, conductance de fuite, résistivité axiale, température et conditions aux limites. | Reproduire d’abord un test de câble passif. Sur le SWC, vérifier l’équilibre au repos puis injecter un courant sous le seuil. Contrôler que la réponse converge lorsque le pas de temps et la longueur des segments diminuent. |
| 3 · Expérience synchronisée | Envoyer à FastAPI la configuration, le site de stimulation et les sondes sélectionnées. NEURON injecte le courant et enregistre localement V(segment, t). Distribuer les tensions et les temps échantillonnés avec leurs unités, les identifiants et la version de la segmentation. Angular utilise un seul curseur temporel pour Three.js et Plotly. | Placer une électrode de stimulation au soma et deux sondes de mesure, dont une sur une dendrite. À chaque pause ou pas de lecture, la valeur numérique du segment, sa couleur sur l’échelle en mV et le curseur du graphe doivent correspondre au même échantillon. Les données manquantes ont un affichage distinct. |
| 4 · Propagation active et confrontation aux données | Documenter les hypothèses sur les canaux régionaux, l’axone disponible et les parties éventuellement reconstruites par le modèle publié. Comparer les modèles périsomatique et all-active de la cellule Sst. Sélectionner séparément le spécimen pyramidal prévu. | Rejouer les stimuli enregistrés. Examiner le repos, les latences, la forme des pics et l’adaptation sur des essais réservés. Indiquer quelles prédictions dendritiques restent à tester avec des mesures locales. |

**Commandes de temps.** Une première livraison peut proposer lecture, pause, pas, vitesse et déplacement dans un résultat déjà calculé. La vitesse d’affichage conserve les horodatages scientifiques. La suspension d’un calcul NEURON en cours, l’avancement d’un pas du solveur et la modification d’un stimulus à cet instant demandent une session de calcul pilotable côté Python. La distinction doit être visible dans les commandes.

**Première démonstration scientifique.** Injecter un petit palier au soma, sélectionner une dendrite et superposer les deux traces. La variation de tension, son atténuation et son éventuel retard proviennent des enregistrements des segments. Le rendu associe les tensions à une échelle en mV commune et fixe pour l’expérience. Le test doit rester reproductible dans le moteur seul, puis donner les mêmes valeurs dans l’interface.

[Rotation et zoom dans Three.js](https://threejs.org/docs/pages/OrbitControls.html) · [Sélection dans Three.js](https://threejs.org/docs/pages/Raycaster.html) · [Sections et segments dans NEURON](https://www.neuronsimulator.org/en/latest/progref/modelspec/programmatic/topology/geometry.html)
