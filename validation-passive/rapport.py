"""Rapport autonome à partir des résultats archivés. Aucune simulation."""
import hashlib
import json
from pathlib import Path

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots

HERE = Path(__file__).resolve().parent
OUT = HERE / "resultats"
frozen = (OUT/"gel.json").read_bytes()
cfg = json.loads(frozen)
tests = json.loads((OUT/"tests.json").read_text())
assert hashlib.sha256(frozen).hexdigest()==tests["gel_sha256"]
data = cfg["results"] | tests["results"]


def f(v, places=2):
    return f"{v:.{places}f}".replace(".",",")


def table(headers, rows):
    heads = "".join(f"<th scope='col'>{h}</th>" for h in headers)
    body = "".join("<tr>"+"".join(f"<td>{x}</td>" for x in row)+"</tr>" for row in rows)
    return f"<div class='scroll'><table><thead><tr>{heads}</tr></thead><tbody>{body}</tbody></table></div>"


def plot(numbers, brief=False, include_js=False):
    panels = [-1,1] if brief else numbers
    labels = [f"Impulsions de {s*200:+} pA" for s in panels] if brief else [
        f"Essai {n} · {data[str(n)]['calibrated']['amp_pa']:+.0f} pA" for n in numbers]
    fig = make_subplots(rows=len(panels), cols=1, subplot_titles=labels, vertical_spacing=.14)
    for row, item in enumerate(panels, 1):
        arch = np.load(OUT/f"essai-{43 if brief else item}.npz")
        for key, name, color in [("bio","Cellule Allen","#157c5b"),("initial","Modèle initial","#766aa4"),
                                 ("calibre","Modèle calibré","#c45b29")]:
            y = arch[f"{key}_{item}" if brief else f"delta_{key}_mv"]
            fig.add_trace(go.Scatter(x=arch["t_ms"], y=y, name=name, legendgroup=key,
                          line=dict(color=color,width=1.5,dash="dot" if key=="initial" else "solid"),
                          showlegend=row==1, hovertemplate="%{x:.2f} ms · %{y:.3f} mV"),row=row,col=1)
        if brief:
            t=arch["t_ms"]
            avg,sd=arch[f"bio_{item}"],arch[f"bio_sd_{item}"]
            fig.add_trace(go.Scatter(x=np.r_[t,t[::-1]], y=np.r_[avg-sd,(avg+sd)[::-1]],
                fill="toself",fillcolor="rgba(21,124,91,.12)",line=dict(width=0),
                name="Allen ± 1 écart-type",showlegend=row==1,hoverinfo="skip"),row=row,col=1)
        fig.add_vrect(x0=0,x1=.5 if brief else 1000,line_width=0,fillcolor="#dce8df",opacity=.35,
                      layer="below",row=row,col=1)
        fig.update_yaxes(title_text="ΔV somatique (mV)",row=row,col=1)
    fig.update_xaxes(title_text="Temps depuis le début de l’injection (ms)",row=len(panels),col=1)
    fig.update_layout(height=250*len(panels)+100,template="plotly_white",margin=dict(t=65,l=65,r=20,b=55),
                      legend=dict(orientation="h",y=1.12,x=0),font=dict(color="#204438"))
    return fig.to_html(full_html=False,include_plotlyjs=include_js,config={"displaylogo":False,"responsive":True})


def long_table(numbers):
    rows = []
    for n in numbers:
        rec = data[str(n)]
        ini, cur = rec["initial"], rec["calibrated"]
        obs, pred = cur["observed"],cur["predicted"]
        passed = "" if "pass" not in cur else ("Oui" if cur["pass"] else "Non")
        rows.append([n,f(cur["amp_pa"],0),f(obs["plateau_mv"]),f(pred["plateau_mv"]),
                     f(cur["plateau_error_mv"]),f(obs["tau_ms"]),f(pred["tau_ms"]),
                     f(ini["rmse_mv"]),f(cur["rmse_mv"]),passed])
    return table(["Essai","pA","ΔV plateau Allen (mV)","ΔV plateau calibré (mV)","Erreur signée (mV)",
                  "τ Allen* (ms)","τ calibré* (ms)","RMSE initiale (mV)","RMSE calibrée (mV)","3 critères atteints"],rows)


def qc_table():
    rows=[]
    for n in [24,25,22,23,26,43,19,20,21]:
        r=data[str(n)]
        row=r if n==43 else r["calibrated"]
        q=row["qc"]
        rows.append([n,f(q["baseline"]),f(q["noise"],3),f(q["drift"]),f(q["bridge_mohm"]),
                     f(q["compensation_pf"]), "Oui" if q["spike"] else "Non", "Oui" if row["qc_alert"] else "Non"])
    return table(["Essai","Base (mV)","Bruit σ (mV)","Dérive (mV)","Pont (MΩ)",
                  "Compensation pipette (pF)","Pic ≥ 0 mV","Alerte qualité"],rows)


def main():
    pars = cfg["fits"][0]["params"]
    passes=sum(data[n]["calibrated"]["pass"] for n in ("23","26"))
    brief=data["43"]["signs"]
    quick=sum(v["calibre"]["pass"] for v in brief.values())
    report=[f"""<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Axone · Validation passive</title>
<style>body{{margin:0;background:#f5f6ef;color:#1b332a;font:16px/1.6 system-ui,sans-serif}}main{{max-width:1060px;margin:auto;padding:32px clamp(14px,4vw,48px) 65px}}
h1,h2{{font-family:Georgia,serif;line-height:1.15}}h1{{font-size:clamp(32px,5vw,54px)}}h2{{margin:38px 0 12px}}p{{max-width:85ch}}
.scroll{{overflow-x:auto}}table{{border-collapse:collapse;font-size:14px;width:100%;background:#fff}}th,td{{padding:8px;text-align:right;border-bottom:1px solid #d5dfd6}}
th{{background:#e5eee4;line-height:1.35}}a{{color:#146647}}code{{overflow-wrap:anywhere}}summary{{cursor:pointer;color:#175d48}}</style></head>
<body><main><p>AXONE · ÉLECTROPHYSIOLOGIE</p><h1>Validation du modèle passif au soma</h1>
<p>Cellule Allen 464212183 · souris Sst · cortex visuel primaire, couche 5.</p>
<p><b>{passes}/2 paliers réservés</b> satisfont simultanément les trois critères. Sur le train bref réservé, <b>{quick}/2 polarités</b> satisfont les deux critères. Les essais portent sur une seule cellule.</p>
<p>La calibration conduit à une fuite uniforme de <b>{f(pars[0],5)} mS/cm²</b> et à une capacité de <b>{f(pars[1],3)} µF/cm²</b> avec une résistivité fixée à 150 Ω·cm. Les valeurs d'origine des deux ateliers restent disponibles.</p>
<h2>Prédiction des paliers réservés</h2><p>La zone ombrée représente l’injection. Les tensions sont rapportées à la base de chaque essai. *Le temps apparent provient d'un ajustement exponentiel entre 1 et 100 ms avec le même extracteur pour les deux traces.</p>""",
    long_table([23,26]), plot([23,26],include_js=True),
    "<p>À −30 pA, l’amplitude au plateau et l’erreur sur la trace franchissent les critères de réussite, mais la montée calculée est trop rapide. À +30 pA, le modèle sous-estime aussi l’amplitude. Dans ces deux enregistrements, le gain au plateau dépend du signe du courant. Le modèle linéaire produit deux réponses exactement opposées.</p>",
    f"<p>Limites fixées avant le test : {f(cfg['long_tol_mv'],3)} mV pour l’erreur absolue de plateau et la RMSE, et le maximum entre 2 ms et 20 % du temps apparent expérimental pour la cinétique.</p>",
    "<h2>Réponse aux impulsions brèves</h2><p>L’essai 43 contient 20 impulsions de chaque signe. La bande représente un écart-type entre impulsions dans cette acquisition. L’évaluation commence à 1,5 ms du début, soit 1 ms après la fin de l’impulsion.</p>",
    table(["Amplitude (pA)","Allen 1,5–3 ms (mV)","SD entre impulsions (mV)","Calibré (mV)",
           "Erreur signée (mV)","RMSE initiale (mV)","RMSE calibrée (mV)","2 critères atteints"],
          [[int(k)*200,f(v["early_bio_mv"],3),f(v["repeat_sd_early_mv"],3),f(v["calibre"]["early_mv"],3),
            f(v["calibre"]["early_error_mv"],3),f(v["initial"]["rmse_mv"],3),f(v["calibre"]["rmse_mv"],3),
            "Oui" if v["calibre"]["pass"] else "Non"] for k,v in brief.items()]),
    f"<p>Limite pour l’erreur d’amplitude et la RMSE de 1,5 à 50 ms : {f(cfg['impulse_tol_mv'],3)} mV. La mesure porte sur des moyennes conditionnelles à la polarité. La dynamique du front reste sensible au filtre de l’électrode.</p>",
    plot([],brief=True),"<h2>Calibrage et sensibilité à la résistivité axiale</h2>",
    f"<p>Essais effectivement utilisés : {', '.join(map(str,cfg['selected']))}. Les erreurs ci-dessous sont pondérées à parts égales entre essais et entre montée, plateau et récupération. L’étendue entre lignes renseigne sur la dépendance au choix de résistivité.</p>",
    table(["Résistivité (Ω·cm)","Fuite (mS/cm²)","Capacité (µF/cm²)","Erreur pondérée (mV)"],
          [[v["ra"],f(v["params"][0],5),f(v["params"][1],3),f(v["window_rms_mv"],3)] for v in cfg["fits"]]),
    "<p>La résistance d’entrée au plateau passe de 350,2 à 216,6 MΩ. À 200 Ω·cm, la capacité ajustée atteint la borne supérieure de 4 µF/cm². Les tensions somatiques et la surface électrique supposée contraignent ces paramètres conjointement. La valeur de capacité ajustée est effective et son incertitude biologique reste ouverte.</p>",
    long_table([24,25,22]),plot([24,25,22]),
    "<h2>Limite sous hyperpolarisation</h2><p>Le sag est la part de la déflexion maximale récupérée pendant le palier. Le minimum est estimé après lissage sur 5 ms.</p>",
    table(["Essai","pA","Minimum ΔV Allen (mV)","Plateau ΔV Allen (mV)","Sag Allen","Minimum ΔV calibré (mV)","Plateau ΔV calibré (mV)","Sag calibré"],
          [[n,f(r["amp_pa"],0),f(r["observed"]["peak_mv"]),f(r["observed"]["plateau_mv"]),f(100*r["observed"]["sag"],1)+" %",
            f(r["predicted"]["peak_mv"]),f(r["predicted"]["plateau_mv"]),f(100*r["predicted"]["sag"],1)+" %"]
           for n in [19,20,21] for r in [data[str(n)]["calibrated"]]]),plot([19,20,21]),
    "<p>Sur les trois fortes hyperpolarisations, la cellule remonte pendant le palier. Le modèle prédit une réponse monotone. Le résultat établit une limite de la membrane à fuite constante sans identifier un canal responsable.</p>",
    "<h2>Qualité et portée</h2>",qc_table(),
    "<p>La compensation du pont est un réglage instrumental. L’impulsion technique initiale est exclue. Les tensions absolues utilisent la convention du NWB. Le potentiel de fuite reste fixé à −65 mV car la tension de repos intrinsèque et le courant continu de maintien ne sont pas séparément identifiables. Chaque comparaison de ΔV est donc conditionnelle à la ligne de base observée.</p>",
    "<p>Les petits paliers réservés n’ont qu’une réalisation par amplitude. Les seuils de travail combinent un plancher de précision choisi et le bruit du lot de calibration. Les 40 impulsions du train ne constituent pas 40 expériences biologiques indépendantes. Les mécanismes actifs, le potentiel absolu et les tensions dendritiques demandent d’autres validations.</p>",
    "<p>La forme des stimuli est extraite du courant NWB. Le modèle utilise les événements rectangulaires mesurés et une électrode somatique idéale. Un filtrage antirepliement précède la réduction d’échantillonnage des tensions biologiques (0,125 ms pour les paliers, 0,025 ms pour le train bref). Le filtre analogique et l’impédance résiduelle de l’électrode ne sont pas modélisés explicitement.</p>",
    f"<p>NEURON {cfg['versions']['neuron']} · {cfg['segments']} compartiments · pas de calcul 0,025 ms. <a href='protocole.md'>Protocole</a> · <a href='resultats/gel.json'>Gel des paramètres</a> · <a href='resultats/tests.json'>Mesures des tests</a> · <a href='https://celltypes.brain-map.org/experiment/electrophysiology/464212183'>Fiche Allen</a>.</p></main></body></html>"]
    (HERE/"rapport.html").write_text("\n".join(report),encoding="utf-8")


if __name__=="__main__":
    main()
