"""Décodage EEG exploratoire d'un enregistrement de développement."""
import math
import sys
import time
import traceback
from importlib.metadata import version
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import balanced_accuracy_score, confusion_matrix
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from experience import encoder, encodeur, etape, empreinte, ressources
from eeg_protocole import manifeste, source_path, valider
from eeg_service import REVISION, archive, dossier, read, write, instant


def extraire(source, cfg):
    folder=source_path(source["id"])
    data=np.load(folder/"signal.npy",mmap_mode="r")
    invalid=np.load(folder/"invalides.npy",mmap_mode="r")
    fs=source["fs"]
    channel=cfg["canaux"]
    a,b=cfg["fenetre"]
    offsets=np.ceil(np.array([a,b])*fs/1000).astype(int)
    # La grille est relative au premier point natif de la fenêtre.
    grid=np.arange((b-a)//5)/200
    sos=butter(4,75,fs=fs,output="sos")
    all_events=source["evenements"]
    importe="codes" in cfg
    codes=cfg["codes"] if importe else source["questions"][cfg["question"]]["codes"]
    sensory=np.array([e["sample"] for e in all_events if e["code"] in (codes if importe else source["stimuli"])])
    anchors=[e["sample"] for e in all_events if (e["code"] in codes if importe else str(e["code"]) in source["classes"])]
    if not anchors:
        raise ValueError("Aucune stimulation cible dans cet enregistrement.")
    # Les variantes de fenêtre gardent les mêmes cinq blocs pour une paire donnée.
    first=max(0,min(anchors)-math.ceil(.5*fs)) if importe else min(anchors)
    last=max(anchors)+(math.ceil(fs) if importe else math.ceil(.5*fs))
    bounds=np.linspace(first,min(source["n"],last),6,dtype=int)
    kept,excluded,windows,amplitudes=[],[],[],[]
    bins=list(range(a,b,50))
    for event in all_events:
        if event["code"] not in codes:
            continue
        t=event["sample"]
        lo,hi=(offsets+t).tolist()
        fold=int(np.searchsorted(bounds[1:-1],t,side="right"))
        reason=None
        if lo<bounds[fold] or hi>bounds[fold+1]:
            reason="frontière de bloc"
        elif importe and np.count_nonzero(sensory==t)>1:
            reason="plusieurs cibles simultanées"
        elif np.any((sensory!=t)&(sensory>=lo)&(sensory<hi)):
            reason="autre stimulation dans la fenêtre"
        elif invalid[lo:hi].any():
            reason="annotation ou valeur manquante"
        if reason:
            excluded.append(dict(sample=t,raison=reason))
            continue
        values=data[lo:hi,channel].T.astype(float)
        native=(np.arange(lo,hi)-t)/fs
        filtered=sosfiltfilt(sos,values,axis=-1,padtype="odd",padlen=min(15,hi-lo-1))
        # La grille ne consulte aucun échantillon extérieur à la fenêtre.
        sampled=np.stack([np.interp(grid+a/1000,native,row) for row in filtered])
        quantiles=np.percentile(sampled,[25,50,75],axis=1,keepdims=True)
        scale=quantiles[2]-quantiles[0]
        windows.append(np.clip((sampled-quantiles[1])/np.where(scale>0,scale,1),-20,20))
        def moyenne(left):
            mask=(native>=left/1000)&(native<min(left+50,b)/1000)
            if mask.any():
                return values[:,mask].mean(axis=1)
            return values[:,np.argmin(np.abs(native-left/1000))]
        amplitudes.append(np.stack([moyenne(left) for left in bins],axis=1))
        kept.append(dict(sample=t,lo=lo,hi=hi,lot=fold,vrai=event["code"]))
    if not kept or any(set(p["vrai"] for p in kept if p["lot"]==k)!=set(codes) for k in range(5)):
        raise ValueError("Cette fenêtre ne laisse pas toutes les classes dans chaque bloc. Consultez le chronogramme et raccourcissez-la.")
    return np.asarray(windows,dtype="float32"),np.asarray(amplitudes),kept,excluded,bounds.tolist(),bins


def carte(uv, y, groups, codes):
    # Un décodeur univarié à centroïdes par électrode et tranche de 50 ms.
    guess=np.empty(uv.shape,dtype=int)
    for k in range(5):
        train=groups!=k
        centers=np.stack([uv[train&(y==c)].mean(axis=0) for c in codes])
        distances=np.abs(uv[~train,None]-centers[None])
        guess[~train]=np.asarray(codes)[distances.argmin(axis=1)]
    return np.mean([(guess[y==c]==c).mean(axis=0) for c in codes],axis=0).round(5).tolist()


def scores(x,target,groups,codes):
    pred=np.empty(len(target),dtype=int)
    folds=[]
    for k in range(5):
        test=groups==k
        model=make_pipeline(StandardScaler(),LogisticRegression(C=1.,max_iter=1000))
        model.fit(x[~test],target[~test])
        pred[test]=model.predict(x[test])
        folds.append(float(np.mean(pred[test]==target[test])))
    return pred,dict(equilibre=float(balanced_accuracy_score(target,pred)),accuracies=folds,
                     confusion=confusion_matrix(target,pred,labels=codes).tolist())


def positions_importees(m, cfg):
    """Appliquer le processeur spatial officiel sur un petit support au montage choisi."""
    import mne
    from experience import processeur
    ids=cfg["canaux"]
    names=[m["canaux"][i] for i in ids]
    # L'extracteur spatial lit le montage. Les valeurs de ce support ne servent jamais au décodeur.
    # Le FIR du processeur officiel demande au moins 33 secondes de support.
    raw=mne.io.RawArray(np.zeros((len(names),8000)),mne.create_info(names,200,"eeg"),verbose=False)
    loc={m["canaux"][i]:np.asarray(m["mm"][i])/1000 for i in ids if m["mm"][i] is not None}
    missing=[name for name in names if name not in loc]
    if missing:
        if not cfg["montage_standard"]:
            raise ValueError("Des positions d’électrodes manquent.")
        standard=mne.channels.make_standard_montage("standard_1005")
        ref=mne.create_info(standard.ch_names,200,"eeg")
        ref.set_montage(standard)
        mapping={k.casefold():v for k,v in ref.get_montage().get_positions()["ch_pos"].items()}
        inconnus=[name for name in missing if name.casefold() not in mapping]
        if inconnus:
            raise ValueError("Retirez les voies sans position standard identifiable : "+", ".join(inconnus))
        loc.update({name:mapping[name.casefold()] for name in missing})
    raw.set_montage(mne.channels.make_dig_montage(ch_pos=loc,coord_frame="head"))
    pos=processeur()(raw,starts=[1.0],duration=.5)["channel_positions"][0]
    if pos.shape!=(len(names),3) or not pos.isfinite().all() or (len(names)>1 and pos.unique(dim=0).shape[0]!=len(names)):
        raise ValueError("Le processeur Tiny n’a pas obtenu de positions distinctes et finies pour ces voies.")
    return pos,missing


def calcul(info,start):
    import torch
    torch.set_num_threads(2)
    cfg=valider(info["config"])
    m=manifeste(cfg["source"])
    folder=source_path(m["id"])
    etape(info,"Découpage des fenêtres EEG et contrôle des limites de chaque bloc…")
    x,uv,rows,excluded,bounds,bins=extraire(m,cfg)
    groups=np.array([r["lot"] for r in rows])
    y=np.array([r["vrai"] for r in rows])
    codes=cfg["codes"] if "codes" in cfg else m["questions"][cfg["question"]]["codes"]
    targets={"observe":y}
    if cfg["temoin"]:
        rng=np.random.default_rng(0)
        shuffle=y.copy()
        for k in range(5):
            ix=groups==k
            shuffle[ix]=rng.permutation(y[ix])
        targets["permute"]=shuffle
    all_scores={}
    signal=x.reshape(len(x),-1)
    # Tiny accepte un jeton de 100 points par électrode. Une fenêtre courte reçoit
    # seulement des zéros à droite après centrage. Aucun temps voisin n'est lu.
    fill=(-x.shape[-1])%100
    padded=np.pad(x,((0,0),(0,0),(0,fill)))
    estimees=[]
    if "codes" in cfg:
        positions,estimees=positions_importees(m,cfg)
    else:
        positions=torch.from_numpy(np.load(folder/"positions.npy")[cfg["canaux"]])
    etape(info,"Encodage Tiny sur CPU, puis apprentissage sur quatre blocs sur cinq…")
    tokens=encoder(encodeur(),dict(x=torch.from_numpy(padded),
                   channel_positions=positions.expand(len(x),-1,-1))).flatten(1).numpy()
    for control,target in targets.items():
        for method,values in [("signal",signal),("tiny",tokens)]:
            etape(info,f"Test des cinq blocs · {method} · {control}…")
            pred,score=scores(values,target,groups,codes)
            key=control+"_"+method
            all_scores[key]=score
            for i,r in enumerate(rows):
                r[key]=int(pred[i])
                if control=="permute":
                    r["etiquette_permutee"]=int(target[i])
    summary=f"{len(rows)} essais · EEG simple {all_scores['observe_signal']['equilibre']:.1%} · Tiny {all_scores['observe_tiny']['equilibre']:.1%}"
    return dict(id=info["id"],mode="atelier",parent=info["parent"],date=instant(),config=cfg,
                source=m["id"],sha256=m["sha256"],participant=m["participant"],resume=summary,
                codes=codes,classes=[m["classes"][str(c)] for c in codes],canaux=[m["canaux"][i] for i in cfg["canaux"]],
                scores=all_scores,predictions=rows,exclusions=excluded,bornes=bounds,bins=bins,
                carte=carte(uv,y,groups,codes),remplissage=fill,revision=REVISION,graine=0,
                versions={k:version(k) for k in ["torch","scikit-learn","scipy","numpy","universal-brain","neuralset"]},
                code=empreinte(Path(__file__)),index=m["description_sha256"],positions_estimees=estimees,ressources=ressources(start))


def main(ident):
    folder=dossier(ident)
    info=read(folder/"etat.json")
    start=time.monotonic()
    try:
        if info["mode"]=="indexer":
            from indexer import indexer,sample_spec
            etape(info,"Préparation de la surface anatomique et du signal continu…")
            m=indexer(sample_spec())
            message=f"{m['titre']} prêt, {len(m['canaux'])} électrodes."
        else:
            result=calcul(info,start)
            write(folder/"resultat.json",result)
            archive(ident)
            message=result["resume"]
        info.update(etat="termine",message=message)
    except Exception as e:
        traceback.print_exc()
        info.update(etat="erreur",message=str(e))
    info.update(fin=instant(),ressources=ressources(start))
    write(folder/"etat.json",info)
    return int(info["etat"]!="termine")


if __name__=="__main__":
    sys.exit(main(sys.argv[1]))

