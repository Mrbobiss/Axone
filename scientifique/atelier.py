"""Rejoue le premier atelier et exporte les courbes Plotly en HTML hors ligne."""

import hashlib
import json
import platform
from dataclasses import asdict
from importlib.metadata import version
from pathlib import Path

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from membrane import Protocole, simuler, solution_passive, temps_decharge


ROOT = Path(__file__).resolve().parents[1]
SORTIES = ROOT / "scientifique/sorties"
VERT, ORANGE, BLEU = "#137652", "#b65123", "#4666a0"


def ligne(fig, t, valeurs, nom, couleur, *, tirets=None, row=None):
    trace = go.Scatter(x=t, y=valeurs, name=nom, mode="lines",
                       line={"color": couleur, "width": 1.6, "dash": tirets})
    fig.add_trace(trace, **({"row": row, "col": 1} if row is not None else {}))


def presenter(fig, hauteur):
    fig.update_layout(template="plotly_white", height=hauteur, margin=dict(t=30, l=65, b=55, r=18),
                      legend=dict(orientation="h", y=1.04, yanchor="bottom"),
                      font=dict(family="Segoe UI, sans-serif"), hovermode="x unified")
    return fig


def essai_allen():
    extrait = (ROOT / "donnees/cellule.js").read_text(encoding="utf-8").splitlines()[0]
    cellule = json.loads(extrait.removeprefix("const Cellule = ").removesuffix(";"))
    essai = next(s for s in cellule["sweeps"] if s["id"] == 30)
    if essai["current"] != [[0, 0], [essai["on"], essai["amplitude"]], [essai["off"], 0]]:
        raise ValueError("Le stimulus de cet essai ne correspond plus à un palier unique.")
    dt = 1000 / essai["rate"]
    mesure = np.array(essai["voltage"])
    p = Protocole(essai["amplitude"], debut_ms=essai["on"]*dt,
                  duree_ms=(essai["off"]-essai["on"])*dt, fin_ms=len(mesure)*dt, surface_um2=1600)
    return cellule["sha256"], p, np.arange(len(mesure))*dt, mesure


def main():
    SORTIES.mkdir(parents=True, exist_ok=True)
    p, p_double, p_actif = Protocole(10), Protocole(20), Protocole(100)
    passive = simuler(p, "pas")
    double = simuler(p_double, "pas")
    actif = simuler(p_actif, "hh")
    sans_na = simuler(p_actif, "hh", sodium=0)
    temoin = simuler(Protocole(0), "hh")
    theorique = solution_passive(p, passive["t_ms"])
    erreur_rc = float(np.max(np.abs(passive["v_mv"] - theorique)))
    sha, p_allen, t_mesure, mesure = essai_allen()
    comparaison = simuler(p_allen, "hh")
    t_calc, v_calc = comparaison["t_ms"], comparaison["v_mv"]
    observes = temps_decharge(t_mesure, mesure, p_allen.debut_ms, p_allen.duree_ms)
    calcules = temps_decharge(t_calc, v_calc, p_allen.debut_ms, p_allen.duree_ms)
    palier = (t_mesure >= p_allen.debut_ms) & (t_mesure < p_allen.debut_ms + p_allen.duree_ms)
    residu = np.interp(t_mesure[palier], t_calc, v_calc) - mesure[palier]
    resume = {
        "moteur": "NEURON", "versions": {k: version(k) for k in ("neuron","numpy","scipy","plotly")},
        "python": platform.python_version(), "systeme": platform.platform(),
        "code_sha256": {f: hashlib.sha256((ROOT/"scientifique"/f).read_bytes()).hexdigest()
                        for f in ("membrane.py","atelier.py")},
        "protocoles": {k: asdict(v) for k,v in (("passif_10",p),("passif_20",p_double),
                      ("actif",p_actif),("actif_sans_na",p_actif),("actif_temoin",Protocole(0)),
                      ("allen",p_allen))}, "etat_initial_mV": -65,
        "controle_passif_erreur_max_mV": erreur_rc, "cellule_allen": 464212183,
        "fichier_NWB_sha256": sha, "essai": 30, "pics_mesures_ms": observes,
        "pics_NEURON_ms": calcules, "RMS_NEURON_mV": float(np.sqrt(np.mean(residu**2))),
    }
    (SORTIES/"mesures.json").write_text(json.dumps(resume, indent=2)+"\n", encoding="utf-8")
    traces = {"temps_allen_ms": t_mesure, "mesure_allen_mV": mesure, "exacte_mV": theorique}
    for nom, donnees in (("passif",passive),("double",double),("actif",actif),
                         ("sans_na",sans_na),("temoin",temoin),("comparaison",comparaison)):
        traces.update({f"{nom}_{k}": val for k,val in donnees.items()})
    np.savez_compressed(SORTIES/"traces.npz", **traces)

    f1 = presenter(go.Figure(), 360)
    ligne(f1, double["t_ms"], double["v_mv"], "+20 pA · NEURON", BLEU)
    ligne(f1, passive["t_ms"], passive["v_mv"], "+10 pA · NEURON", VERT)
    ligne(f1, passive["t_ms"], theorique, "+10 pA · solution exacte", ORANGE, tirets="dot")
    f1.update_xaxes(title_text="Temps (ms)")
    f1.update_yaxes(title_text="Tension (mV)")
    f1.add_vrect(x0=10, x1=60, fillcolor=VERT, opacity=0.07, line_width=0)
    f2 = presenter(make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=.09), 560)
    for trace, nom, couleur in ((actif, "+100 pA", ORANGE), (sans_na, "+100 pA · sodium bloqué", BLEU),
                                (temoin, "0 pA · témoin", "#757575")):
        ligne(f2, trace["t_ms"], trace["v_mv"], nom, couleur, row=1)
    ligne(f2, actif["t_ms"], 1000*actif["ina_ma_cm2"], "Courant Na⁺", "#317bb0", row=2)
    ligne(f2, actif["t_ms"], 1000*actif["ik_ma_cm2"], "Courant K⁺", "#85559a", row=2)
    f2.update_yaxes(title_text="Tension (mV)", row=1,col=1)
    f2.update_yaxes(title_text="Courant (µA/cm²)", row=2,col=1)
    f2.update_xaxes(title_text="Temps (ms)", row=2,col=1)
    f3 = presenter(go.Figure(), 410)
    ligne(f3, t_calc-p_allen.debut_ms, v_calc, "NEURON · HH générique", ORANGE)
    ligne(f3, t_mesure-p_allen.debut_ms, mesure, "Mesure Allen", VERT)
    f3.update_xaxes(title_text="Temps depuis le début du palier (ms)")
    f3.update_yaxes(title_text="Tension (mV)")

    def graphe(fig, premier=False):
        return fig.to_html(full_html=False, include_plotlyjs=premier,
                           config={"responsive": True, "displaylogo": False, "scrollZoom": False})

    html = f"""<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Axone · Atelier NEURON</title>
<style>body{{margin:0 auto;padding:24px;max-width:1050px;background:#f4f5ef;color:#19392f;font:16px/1.5 system-ui}}
section{{background:white;border:1px solid #d6dfd0;border-radius:12px;padding:18px;margin:18px 0}}
h1,h2{{font-family:Georgia,serif;font-weight:normal}}a{{color:#166749}}p{{max-width:82ch}}</style></head>
<body><a href="../../index.html">← Laboratoire Axone</a><h1>De la membrane au potentiel d’action</h1>
<p>Ces courbes ont été calculées localement avec Python et NEURON {version("neuron")}. Faites glisser sur une courbe pour zoomer. Cliquez sur un nom dans la légende pour masquer ou afficher une trace.</p>
<section><h2>1. Charger la membrane</h2><p>Le courant est appliqué de 10 à 60 ms. À +10 pA, l’écart maximal entre le calcul et la solution exacte vaut {erreur_rc:.4f} mV sur toute la trace. Comparez les déflexions à +10 et +20 pA.</p>{graphe(f1, True)}</section>
<section><h2>2. Suivre le sodium et le potassium</h2><p>En haut, observez l’effet du blocage du sodium sur la tension. En bas, les deux courants correspondent à la simulation à +100 pA avec les canaux actifs. Le courant entrant est négatif.</p>{graphe(f2)}</section>
<section><h2>3. Rejouer l’essai 30 avec NEURON</h2><p>À +110 pA pendant une seconde, la cellule Allen 464212183 produit {len(observes)} pics, contre {len(calcules)} pour le modèle générique recalculé par NEURON. Le premier passage montant à 0 mV survient à {observes[0]:.2f} ms pour la cellule et à {calcules[0]:.2f} ms pour le modèle. Le changement de moteur laisse ici subsister l’écart biologique.</p>{graphe(f3)}</section>
<p><a href="mesures.json">Mesures et paramètres</a> · <a href="traces.npz" download>Signaux numériques</a> ·
<a href="https://celltypes.brain-map.org/experiment/electrophysiology/464212183">Fiche Allen</a></p></body></html>"""
    (SORTIES/"atelier.html").write_text(html, encoding="utf-8")
    print(f"NEURON {version('neuron')} | RC max {erreur_rc:.6f} mV | essai 30 : "
          f"Allen {len(observes)}, NEURON {len(calcules)} | latences {observes[0]:.4f}, {calcules[0]:.4f} ms")


if __name__ == "__main__":
    main()
