# Atelier 1 · De la membrane au premier potentiel d’action

**Question.** Quand on injecte un courant constant, pourquoi la tension monte-t-elle progressivement dans une membrane passive, tandis qu’une membrane munie de canaux actifs peut émettre plusieurs pics ?

## 1. Prédire la réponse passive

Dans une cellule, les ions sont répartis de façon inégale entre les milieux intérieur et extérieur. Un canal ouvert permet à un ion de se déplacer sous l’effet de son gradient électrochimique. La bicouche lipidique sépare des charges électriques et se comporte comme un condensateur. Dans ce premier modèle, une seule conductance de fuite représente les échanges passifs et son potentiel d’équilibre est fixé à −65 mV.

On écrit **C dV/dt = I injecté − (V − E fuite)/R**. Juste après le début du palier, la tension est encore proche de E fuite. Le courant charge la membrane. À mesure que V augmente, la fuite augmente. À l’équilibre, elle compense le courant injecté.

| Paramètre de l’expérience | Valeur |
|---|---:|
| Surface de membrane | 1 000 µm² |
| Capacité spécifique | 1 µF/cm² |
| Conductance de fuite spécifique | 0,1 mS/cm² |
| Capacité totale C | 10 pF |
| Résistance totale R | 1 GΩ |
| Constante de temps τ = RC | 10 ms |

**Avant d’ouvrir les courbes**, prédire l’effet d’un courant de +10 pA maintenu de 10 à 60 ms. L’écart d’équilibre vaut I × R, soit +10 mV. Pendant le palier, ΔV(t) = I × R × (1 − exp(−t/τ)), avec t compté depuis le début du palier. Après 10 ms, la tension attendue est proche de −58,68 mV. Quand l’injection s’arrête, l’écart décroît exponentiellement. Doubler le courant double la déflexion, tout en conservant la même constante de temps.

## 2. Ajouter Hodgkin–Huxley

La même loi de conservation s’applique, avec trois courants sortants comptés positivement. Le modèle classique emploie **I_Na = g_Na × m³h × (V − E_Na)**, **I_K = g_K × n⁴ × (V − E_K)** et le courant de fuite. Ici g_Na et g_K désignent les conductances maximales. Les variables m, h et n varient entre 0 et 1. Chacune évolue suivant **dx/dt = αₓ(V)(1 − x) − βₓ(V)x**. Sa valeur dépend donc aussi du passé récent de la tension.

Une dépolarisation ouvre rapidement les portes d’activation sodiques m. L’entrée de sodium augmente la dépolarisation. Puis l’inactivation sodique h et l’activation potassique n permettent à la tension de redescendre. La conductance potassique encore élevée peut prolonger cette descente sous le potentiel de repos. La récupération de h et de n contribue à la période réfractaire. Ce modèle prend les gradients ioniques comme conditions données, via les potentiels d’inversion.

Dans le graphique actif, repérer le courant sodique entrant puis le courant potassique sortant. Comparer les conditions témoins à courant nul et à sodium bloqué. Le blocage fixe g_Na à zéro dans le modèle. Cette intervention est ici une expérience numérique. [Modèle de référence](https://modeldb.science/5426) · [Mécanisme hh de NEURON](https://github.com/neuronsimulator/nrn/blob/master/src/nrnoc/hh.mod)

## 3. Lire un programme NEURON

| Objet du moteur | Rôle dans le TP |
|---|---|
| `h.Section` | Décrit la géométrie d’une portion de cellule. Ici, un cylindre fermé à une seule division électrique représente le soma. |
| `soma(0.5)` | Désigne le segment central, où l’on injecte le courant et mesure la tension. |
| `insert("pas")` puis, dans une expérience distincte, `insert("hh")` | Choisit entre la membrane passive et les mécanismes actifs sodium, potassium et fuite. |
| `h.IClamp` | Impose le courant en nA avec une durée et un délai en ms. |
| `h.Vector().record(...)` | Enregistre tension, temps, stimulus ou courants aux pas du moteur. |
| `h.finitialize` et `h.fadvance` | Initialisent l’état puis font avancer le véritable moteur NEURON. |

Dans Ubuntu, depuis la racine du dépôt, ces commandes rejouent les calculs, testent le modèle passif contre sa solution analytique et génèrent les courbes consultables hors ligne.

```bash
~/.venvs/axone-neuron/bin/python -m unittest discover -s scientifique -p 'test_*.py'
~/.venvs/axone-neuron/bin/python scientifique/atelier.py
```

Le rapport contient aussi une expérience de comparaison. Le moteur NEURON rejoue la forme du palier de l’essai Allen 30 avec le jeu de paramètres pédagogique de l’ancien moteur JavaScript. Comparer le nombre de décharges du calcul NEURON à celui de la cellule permet de voir ce qui change lorsqu’on change de solveur tout en gardant la même hypothèse biologique.

[Ouvrir les courbes calculées sur ce PC](../scientifique/sorties/atelier.html) · [Lire le moteur Python](../scientifique/membrane.py) · [Tutoriel officiel NEURON](https://www.neuronsimulator.org/en/8.2.4/tutorials/scripting-neuron-basics.html)
