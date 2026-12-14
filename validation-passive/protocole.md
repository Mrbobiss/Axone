# Validation somatique de la cellule Allen 464212183

## Plan fixé avant lecture des tensions réservées

La question porte sur la réponse somatique autour de la ligne de base d'une cellule Sst. Les enregistrements dendritiques et le courant continu de maintien indépendant manquent. On teste les variations de tension. Le repos absolu observé est conservé séparément. La convention de tension native du NWB est conservée.

| Lot | Essais | Usage |
|---|---|---|
| Réglage | 24 (−10 pA), 25 (+10 pA), éventuellement 22 (−50 pA) | Ajuster la capacité et la fuite uniformes. |
| Validation en amplitude | 23 (−30 pA), 26 (+30 pA) | Prédiction des deux polarités sans nouvel ajustement. |
| Validation temporelle | 43 | Train entier de 20 impulsions de chaque signe, 0,5 ms, ±200 pA. |
| Domaine de validité | 19, 20, 21 | Examiner le sag sous hyperpolarisation plus forte. |

Conserver le NWB original, le SWC et la version du code par empreinte SHA-256. Détecter les paliers dans le courant enregistré. Écarter l'impulsion technique initiale, séparée du palier et précédant la fenêtre contrôlée de repos. Vérifier la stabilité et conserver les mesures de compensation de l'électrode. Ni les résumés publics Allen ni les tensions des tests n'entrent dans l'optimisation.

## Mesures et décisions

- Pour les paliers longs, utiliser la moyenne des 100 ms avant le stimulus comme ligne de base, les 100 dernières ms comme plateau, les 100 premières ms après l'arrêt comme récupération. Conserver la ligne de base en mV. Calculer le bruit de repos et la dérive entre la ligne de base et la fin de l'acquisition. Signaler les essais avec bruit de repos supérieur à 0,5 mV, dérive supérieure à 1 mV ou pic à 0 mV. Les tests sont rapportés même si une alerte est présente.
- L'essai 22 rejoint l'ajustement si son gain de plateau diffère de moins de 20 % du gain moyen des deux petits paliers, sans alerte ci-dessus et avec un sag inférieur à 15 %. Estimer le minimum après lissage sur 5 ms, en dehors de la première ms, pour limiter l'effet du bruit. Les seuils de 15 et 20 % sont des choix opérationnels de ce protocole.
- Calculer une constante de temps **apparente** par ajustement monoexponentiel entre 1 et 100 ms après le début du palier, amplitude libre et ligne de base mesurée. Utiliser exactement le même extracteur pour le modèle. Cette fenêtre diffère de celle d'Allen. Comparer aussi la RMSE des variations de tension de l'injection jusqu'à 100 ms après son arrêt.
- Le modèle initial utilise la géométrie existante, NEURON au pas de 0,025 ms, une fuite de 0,1 mS/cm², une capacité de 1 µF/cm² et une résistivité axiale de 150 Ω·cm. Garder la géométrie, le potentiel de fuite (−65 mV) et la résistivité axiale. Ajuster seulement la fuite et la capacité sur une échelle logarithmique positive, dans les intervalles exploratoires [0,01 ; 1] mS/cm² et [0,3 ; 4] µF/cm². Pondérer également chaque essai et chaque fenêtre (montée 1–100 ms, plateau, récupération 1–100 ms), en mV. Conserver les tracés avant et après réglage.
- Refaire l'ajustement sur les mêmes données avec des résistivités de 100 et 200 Ω·cm. L'étendue obtenue documente une sensibilité conditionnelle et ne constitue pas un intervalle de confiance.
- Seuil de travail pour l'erreur absolue de plateau et la RMSE des paliers réservés : le plus élevé de 0,5 mV et trois fois le bruit médian des petits paliers de calibration. Tolérance de cinétique : le plus élevé de 2 ms et 20 % du temps apparent observé dans l'essai. Ces marges représentent la précision pratique proposée pour ce premier contrôle. Une réussite exige les trois critères pour chacun des deux signes.
- Pour l'essai 43, reproduire le train de commandes, soustraire la moyenne des 10 ms précédant chaque impulsion, moyenner séparément les deux signes. Comparer la tension moyenne entre 1,5 et 3 ms et la RMSE entre 1,5 et 50 ms après le début. Écarter le front et la première ms après la fin pour limiter la contribution de l'électrode et du filtre Bessel à 10 kHz. La réponse précoce reste dépendante de l'instrument. Fixer la tolérance en mV au plus élevé de 0,25 mV et trois fois le bruit médian de calibration. Rapporter la dispersion entre répétitions dans l'essai.
- Pour les essais 19–21, rapporter les déflexions de plateau, le minimum et le sag mesuré et prédit. Le sag est la fraction de la déflexion maximale récupérée pendant l'injection. Une réponse monotone est attendue du modèle passif à fuite constante.
- Conserver les paramètres et seuils dans un fichier de gel avant la première lecture des tensions réservées. Signaler séparément résultats favorables, écarts et limites. Toute nouvelle optimisation après ouverture constituerait une nouvelle analyse exploratoire.
