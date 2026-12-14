"""Figures scientifiques à partir des archives, sans ouvrir de nouvelles tensions."""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection
import numpy as np

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
RESULTS=ROOT/"validation-passive/resultats"
audit=json.loads((HERE/"audit.json").read_text())
models=np.load(HERE/"reponses-allen.npz")
colors=["#12654e","#bb4821","#685e9b","#18698d"]
plt.rcParams.update({"font.size":11,"axes.spines.top":False,"axes.spines.right":False,
                    "axes.labelcolor":"#243d35","text.color":"#243d35","axes.titleweight":"bold",
                    "figure.facecolor":"white","axes.facecolor":"white","savefig.dpi":165})


def temporal():
    fig,axes=plt.subplots(1,2,figsize=(12,4.6),layout="constrained")
    for ax,n,title in zip(axes,[19,26],["A   Hyperpolarisation à −110 pA","B   Dépolarisation à +30 pA"]):
        ar=np.load(RESULTS/f"essai-{n}.npz")
        t=ar["t_ms"][::8]
        for y,c,style,label in zip([ar["delta_bio_mv"][::8], ar["delta_calibre_mv"][::8],
                    models[f"472299363_{n}"],models[f"497233216_{n}"]],colors,
                    ["-","--","-.",":"],["Cellule mesurée","Axone passif","Allen périsomatique","Allen all-active"]):
            ax.plot(t,y,color=c,lw=1.6,ls=style,label=label)
        ax.axvspan(0,1000,color="#e1eadf",alpha=.65,zorder=0)
        ax.set(xlabel="Temps depuis le début du palier (ms)",ylabel="Variation au soma (mV)",xlim=(-80,1090))
        ax.set_title(title,loc="left",fontsize=13)
        ax.grid(axis="y",alpha=.16)
    bio=np.load(RESULTS/"essai-19.npz")
    target=float(np.interp(300,bio["t_ms"],bio["delta_bio_mv"]))
    axes[0].annotate("Remontée pendant\nle palier (sag)",xy=(300,target),xytext=(240,-11),
                     arrowprops=dict(arrowstyle="->",color=colors[0]),color=colors[0],fontsize=10)
    axes[1].legend(loc="lower center",fontsize=9,frameon=True,ncol=2)
    fig.savefig(HERE/"signaux.png")
    plt.close(fig)


def controls():
    fig,axes=plt.subplots(1,2,figsize=(11,4.7),layout="constrained")
    ax=axes[0]
    points={int(p[0]):p for p in np.loadtxt(ROOT/"donnees/allen-464212183.swc")}
    root=next(p for p in points.values() if p[6]==-1)
    for kind,color in [(3,colors[0]),(2,"#9049a0")]:
        edges=[[points[int(p[6])][2:4]-root[2:4],p[2:4]-root[2:4]]
               for p in points.values() if p[1]==kind and p[6]!=-1]
        ax.add_collection(LineCollection(edges,colors=color,linewidths=1 if kind==3 else 2.4))
    ax.scatter(0,0,s=30,c=colors[1],zorder=4)
    ax.annotate("Soma",xy=(0,0),xytext=(20,-20),textcoords="offset points",arrowprops=dict(arrowstyle="->"))
    ax.autoscale(); ax.set_aspect("equal")
    ax.set(xlabel="x relatif au soma (µm)",ylabel="y relatif au soma (µm)")
    ax.set_title("A   Projection de la reconstruction SWC",loc="left",fontsize=12)
    ax=axes[1]
    for n,k,label,c,ls in [(23,0,"Cellule à −30 pA",colors[0],"-"),(26,0,"Cellule à +30 pA",colors[3],":"),
                            (23,1,"Axone aux deux polarités",colors[1],"--")]:
        windows=[30,60,100]
        values=[audit["sweeps"][str(n)]["tau_ms"][str(w)][k] for w in windows]
        ax.plot(windows,values,"o",ls=ls,color=c,lw=2,label=label)
    ax.set(xlabel="Fin de la fenêtre d’ajustement (ms)",ylabel="Constante de temps apparente (ms)",
           xticks=[30,60,100],ylim=(5,17))
    ax.set_title("B   Vitesse selon la fenêtre observée",loc="left",fontsize=12)
    ax.legend(loc="upper left",fontsize=9);ax.grid(axis="y",alpha=.16)
    fig.savefig(HERE/"controles.png")
    plt.close(fig)


if __name__=="__main__":
    temporal()
    controls()
