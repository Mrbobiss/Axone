# Axone · règles permanentes

Axone est un laboratoire scientifique cumulatif. Chaque fonctionnalité, expérience ou amélioration enrichit le laboratoire existant.

- Conserver toute expérience et toute interface. Demander l’accord explicite de l’utilisateur avant de supprimer ou remplacer une expérience.
- Rendre chaque expérience, diagnostic et rapport scientifique accessible depuis la navigation graphique principale. Inventorier ce qui existe avant de construire une nouvelle expérience.
- Faire coexister les versions des modèles dans l’application. Permettre de choisir une version historique, d’en modifier les paramètres dans une copie identifiée, de rejouer le protocole et de comparer plusieurs versions sous le même stimulus.
- Versionner dans Git les modèles, les protocoles, les paramètres, les résultats et les interfaces historiques en complément de leur accès dans le laboratoire.
- Conserver pour chaque expérience son objectif, son hypothèse, son protocole, ses paramètres, ses graphiques, ses résultats, ses limites et ses conclusions. Documenter les sources, les unités, le moteur, la méthode de mesure et les conditions de reproduction.
- Identifier séparément les mesures biologiques réelles, les simulations réalisées dans Axone et les résultats de modèles externes. Préserver les jeux réservés à la validation et documenter les accès aux réponses.
- Expliquer en français la biologie, les équations et les hypothèses, y compris les approximations visuelles. Les transformations d’affichage ne doivent jamais changer les dimensions ou paramètres du calcul.
- Avant livraison, vérifier les anciens points d’entrée et reproduire les résultats scientifiques de référence dans un dossier distinct. Conserver les écarts et limites constatés.

La navigation principale comporte trois entrées : Laboratoire, Expériences et Cahier de recherche. Le modèle se sélectionne dans l’établi. Une nouvelle expérience est une configuration versionnée (modèle, paramètres, morphologie, protocole, instruments et résultats) que l’établi sait rouvrir. Une nouvelle expérience ne crée pas une nouvelle page de manipulation. Identifier explicitement les modèles à venir.

Le [cahier des charges](docs/cahier-des-charges.md) et l’[accueil du laboratoire](laboratoire.html) font partie du projet.
