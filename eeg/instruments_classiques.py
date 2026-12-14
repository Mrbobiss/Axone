"""Mesures descriptives sur le signal Axone en µV. Aucun apprentissage."""
import json
import math
from bisect import bisect_left
import sys
from pathlib import Path

import mne
import numpy as np
import scipy
from scipy import signal
from scipy.spatial import Delaunay, QhullError

EVENEMENT={"evoque","prestimulus"}


def trace(nom,x,y):
    return dict(nom=nom,x=np.asarray(x).tolist(),y=np.asarray(y).tolist())


def echantillons(fs,ms):
    return math.ceil(ms*fs/1000-1e-10)


def executer(m,folder,c,valider=False):
    mode=c["instrument"]
    fs=m["fs"]
    ids=c["canaux"]
    if not ids or len(ids)!=len(set(ids)) or any(not 0<=i<len(m["canaux"]) for i in ids):
        raise ValueError("Choisissez au moins une voie valide, sans doublon.")
    noms=[m["canaux"][i] for i in ids]
    data=np.load(folder/"signal.npy",mmap_mode="r")
    invalid=np.load(folder/"invalides.npy",mmap_mode="r")
    start,stop=(math.ceil(t*fs-1e-8) for t in (c["debut"],c["fin"]))
    if not 0<=start<stop<=m["n"]:
        raise ValueError("La portion choisie sort de l’enregistrement.")
    if mode not in EVENEMENT and (stop-start>4_000_000 or (stop-start)*len(ids)>8_000_000):
        raise ValueError("Réduisez la durée ou le nombre de voies pour ce calcul sur le poste de 8 Go.")
    result=dict(instrument=mode,voies=noms,fs=fs,echantillons=[start,stop],versions=dict(mne=mne.__version__,numpy=np.__version__,scipy=scipy.__version__))
    mask=invalid[start:stop]
    def valide(a,b):
        if invalid[a:b].any():
            return False
        return np.isfinite(data[a:b,ids]).all()
    def points(a,b):
        return data[a:b,ids].T.astype("float64")
    if mode=="motif":
        longueur=stop-start
        if longueur<8 or longueur*len(ids)>500000:
            raise ValueError("Choisissez une référence d’au moins 8 échantillons, avec au plus 500 000 valeurs.")
        if not valide(start,stop):
            raise ValueError("Le passage de référence contient une annotation ou des valeurs absentes.")
        gauche=math.ceil(c.get("recherche_debut",0)*fs-1e-8)
        droite=math.ceil(c["recherche_fin"]*fs-1e-8) if c.get("recherche_fin") is not None else m["n"]
        if not 0<=gauche<droite<=m["n"]:
            raise ValueError("Ajustez les bornes de la zone à explorer.")
        pas=max(1,longueur//2)
        fenetres=range(gauche,droite-longueur+1,pas)
        if not len(fenetres) or len(fenetres)>100000 or len(fenetres)*longueur*len(ids)>500_000_000:
            raise ValueError("Ajustez la zone à explorer ou le nombre de voies.")
        ref=points(start,stop)
        ref-=ref.mean(axis=1,keepdims=True)
        normes=np.linalg.norm(ref,axis=1)
        if np.any(normes==0):
            raise ValueError("Une voie de référence est plate. Décochez-la ou changez de passage.")
        ref/=normes[:,None]
        result.update(pas=pas,zone=[gauche,droite],candidats=len(fenetres))
        if valider:return result
        scores=[]
        for a in fenetres:
            b=a+longueur
            if (a<stop and b>start) or not valide(a,b):
                continue
            v=points(a,b)
            v-=v.mean(axis=1,keepdims=True)
            normes=np.linalg.norm(v,axis=1)
            if np.all(normes>0):
                score=np.mean(np.sum(ref*v,axis=1)/normes)
                scores.append((float(np.clip(score,-1,1)),a))
        meilleurs=[]
        for score,a in sorted(scores,key=lambda item:-item[0]):
            if all(abs(a-row["debut"])>=longueur for row in meilleurs):
                meilleurs.append(dict(debut=a,fin=a+longueur,coefficient=score))
                if len(meilleurs)==8:break
        return dict(result,type="motifs",comparaisons=len(scores),passages=meilleurs)
    if mode in EVENEMENT:
        a,b=[echantillons(fs,t) for t in (c["avant"],c["apres"])]
        if a>=b or mode=="prestimulus" and b>0:
            raise ValueError("Fenêtre vide ou postérieure à zéro pour la mesure pré-stimulus.")
        if (b-a)*len(ids)>120000:
            raise ValueError("Réduisez la fenêtre ou le nombre de voies.")
        ba,bb=(echantillons(fs,t) for t in (c["base_debut"],c["base_fin"]))
        baseline=c["baseline"] and mode=="evoque"
        if baseline and not a<=ba<bb<=b:
            raise ValueError("La ligne de base doit être comprise dans la fenêtre évoquée.")
        codes=c["codes"]
        if not codes or any(str(code) not in m["classes"] for code in codes) or len(set(codes))!=len(codes):
            raise ValueError("Sélectionnez des conditions documentées.")
        if len(codes)*len(ids)*(b-a)>320000:
            raise ValueError("Réduisez le nombre de conditions, de voies ou la durée.")
        xs=np.arange(a,b)*1000/fs
        intervalles=[]
        for gauche,droite in sorted((p["debut"],p["fin"]) for p in c.get("annotations",[]) if p["voie"] in noms):
            if intervalles and gauche<=intervalles[-1][1]:
                intervalles[-1][1]=max(intervalles[-1][1],droite)
            else:
                intervalles.append([gauche,droite])
        departs=[p[0] for p in intervalles]
        series=[]; bilan=[]; exclusions=[]
        for code in codes:
            count=0
            mean=np.zeros((len(ids),b-a));m2=np.zeros_like(mean)
            for e in m["evenements"]:
                t=e["sample"]
                if e["code"]!=code or not start<=t<stop:
                    continue
                lo,hi=t+a,t+b
                motif="bord de la sélection" if lo<start or hi>stop else "annotation ou valeur absente" if not valide(lo,hi) else None
                i=bisect_left(departs,hi)-1
                if not motif and i>=0 and intervalles[i][1]>lo:
                    motif="signalement retenu dans le protocole"
                if motif:
                    exclusions.append(dict(sample=t,code=code,motif=motif));continue
                count+=1
                if not valider:
                    arr=points(lo,hi)
                    if baseline:
                        arr-=arr[:,ba-a:bb-a].mean(1,keepdims=True)
                    delta=arr-mean;mean+=delta/count;m2+=delta*(arr-mean)
            bilan.append(dict(condition=m["classes"][str(code)],essais=count))
            if count and not valider:
                for i,nom in enumerate(noms):
                    s=trace(m["classes"][str(code)]+" · "+nom,xs,mean[i])
                    s["ecart_type"]=(np.sqrt(np.maximum(m2[i],0)/(count-1))).tolist() if count>1 else None
                    s["moyenne_uv"]=float(mean[i].mean());series.append(s)
        if not any(x["essais"] for x in bilan):
            raise ValueError("Aucun essai utilisable pour ces conditions et cette fenêtre.")
        result.update(type="courbes",x="Temps depuis le marqueur (ms)",y="Tension moyenne (µV)",series=series,
                      effectifs=bilan,exclusions=exclusions)
        return result
    length=stop-start
    if mode!="artefacts" and (mask.any() or not np.isfinite(data[start:stop,ids]).all()):
        raise ValueError("Cette portion contient une annotation d’exclusion ou une valeur manquante. Choisissez un autre intervalle.")
    nper=round(c["segment"]*fs);nover=round(nper*c["recouvrement"]/100)
    low,high=c["fmin"],c["fmax"]
    if mode in ("spectre","coherence","ondelettes") and not 0<=low<high<=fs/2:
        raise ValueError("La bande doit être comprise entre 0 et la moitié de la fréquence d’échantillonnage.")
    if mode in ("spectre","coherence"):
        if not 4<=nper<=length or not 0<=nover<nper:
            raise ValueError("Le segment de Welch doit tenir dans la portion choisie et contenir au moins quatre échantillons.")
        nseg=1+(length-nper)//(nper-nover)
        if mode=="coherence" and (nseg<3 or len(ids)!=2):
            raise ValueError("Choisissez deux voies et une durée couvrant au moins trois segments de Welch.")
        freq=np.fft.rfftfreq(nper,1/fs)
        band=(freq>=low)&(freq<=high)
        if band.sum()<2:
            raise ValueError("La bande contient moins de deux fréquences. Allongez le segment ou élargissez la bande.")
        result.update(segments=nseg,resolution_hz=fs/nper)
        if valider:return result
        uv=points(start,stop);kw=dict(fs=fs,window="hann",nperseg=nper,noverlap=nover,detrend="constant")
        if mode=="spectre":
            _,p=signal.welch(uv,scaling="density",**kw)
            series=[trace(nom,freq[band],v[band]) for nom,v in zip(noms,p)]
            for s,v in zip(series,p):s["puissance_uv2"]=float(np.trapezoid(v[band],freq[band]))
            result.update(y="Densité (µV²/Hz)",series=series)
        else:
            with np.errstate(divide="ignore",invalid="ignore"):
                _,v=signal.coherence(uv[0],uv[1],**kw)
            if not np.isfinite(v[band]).all():
                raise ValueError("Cohérence indéfinie dans cette bande. Vérifiez la puissance des deux voies.")
            result.update(y="Cohérence (0 à 1)",series=[trace(" ↔ ".join(noms),freq[band],v[band])])
        return dict(result,type="courbes",x="Fréquence (Hz)")
    if mode=="artefacts":
        win=round(c["segment"]*fs)
        if not 2<=win<=length or c["plat"]>=c["amplitude"]:
            raise ValueError("Vérifiez la durée de détection et les seuils plat / amplitude.")
        if math.ceil(length/win)*len(ids)>25000:
            raise ValueError("Trop de fenêtres. Augmentez la durée de détection.")
        if valider:return result
        rows=[];total=0
        for lo in range(start,stop,win):
            hi=min(stop,lo+win)
            if hi-lo<2:continue
            uv=points(lo,hi)
            for nom,v in zip(noms,uv):
                total+=1
                motifs=[]
                if not np.isfinite(v).all():motifs.append("Valeur manquante")
                else:
                    if np.ptp(v)>=c["amplitude"]:motifs.append("Amplitude crête à crête")
                    if np.ptp(v)<=c["plat"]:motifs.append("Voie plate")
                    if np.abs(np.diff(v)).max()>=c["saut"]:motifs.append("Rupture entre échantillons")
                if invalid[lo:hi].any():motifs.append("Annotation existante ou échantillon invalide")
                if motifs:rows.append(dict(voie=nom,debut=lo,fin=hi,motif=", ".join(motifs)))
        return dict(result,type="table",signalements=rows,fenetres_voies=total)
    if mode=="ondelettes":
        if len(ids)!=1 or low<=0 or high>=fs/2:
            raise ValueError("Choisissez une voie et une bande strictement entre 0 et Nyquist.")
        freq=np.geomspace(low,high,c["frequences"])
        waves=mne.time_frequency.morlet(fs,freq,n_cycles=c["cycles"],zero_mean=True)
        if max(map(len,waves))>length or length*len(freq)>8_000_000:
            raise ValueError("La portion est trop courte pour l’ondelette la plus lente, ou la carte est trop grande.")
        ba,bb=(start+echantillons(fs,v) for v in (c["base_debut"],c["base_fin"]))
        if c["baseline"] and not start+len(waves[0])//2<=ba<bb<=stop-len(waves[0])//2:
            raise ValueError("La référence en ms depuis le début de la portion doit rester hors des bords de toutes les ondelettes.")
        if valider:return result
        uv=points(start,stop)[None,:,:]
        step=max(1,math.ceil(length/600))
        p=mne.time_frequency.tfr_array_morlet(uv,fs,freq,n_cycles=c["cycles"],zero_mean=True,output="power",n_jobs=1,verbose=False)[0,0]
        if c["baseline"]:
            ref=p[:,ba-start:bb-start].mean(axis=-1,keepdims=True)
            if (ref<=0).any():raise ValueError("Puissance de référence nulle.")
            p=10*np.log10(np.maximum(p,np.finfo(float).tiny)/ref)
        xx=np.arange(0,length,step)
        z=[[float(v) if len(w)//2<=t<length-len(w)//2 else None for t,v in zip(xx,row[::step])] for row,w in zip(p,waves)]
        return dict(result,type="carte",x=(start/fs+xx/fs).tolist(),y=freq.tolist(),z=z,
                    unite="dB par rapport à la référence" if c["baseline"] else "Puissance des coefficients (µV²)")
    if mode=="topographie":
        coords=[m["mm"][i] for i in ids]
        if len(coords)<3 or any(v is None for v in coords):
            raise ValueError("Choisissez au moins trois électrodes ayant des positions connues.")
        xyz=np.asarray(coords);norm=np.linalg.norm(xyz,axis=1)
        if np.any(norm<=0):raise ValueError("Coordonnées de tête incomplètes.")
        polar=np.arccos(np.clip(xyz[:,2]/norm,-1,1))
        phi=np.arctan2(xyz[:,1],xyz[:,0])
        xy=np.column_stack([polar*np.cos(phi),polar*np.sin(phi)])
        try:tri=Delaunay(xy)
        except QhullError as exc:raise ValueError("Les positions doivent couvrir une surface.") from exc
        step=max(1,round(c["pas_ms"]*fs/1000))
        times=np.arange(start,stop,step)
        if len(times)>120:raise ValueError("Plus de 120 cartes. Augmentez le pas ou raccourcissez la portion.")
        if valider:return result
        grid=np.linspace(-max(abs(xy).max(),.01),max(abs(xy).max(),.01),28)
        gx,gy=np.meshgrid(grid,grid)
        xygrid=np.column_stack((gx.ravel(),gy.ravel()))
        simplex=tri.find_simplex(xygrid)
        inside=simplex>=0
        trans=tri.transform[simplex[inside]]
        weights=np.einsum("ijk,ik->ij",trans[:,:2],xygrid[inside]-trans[:,2])
        weights=np.c_[weights,1-weights.sum(axis=1)]
        frames=[]
        for t in times:
            vv=data[t,ids]
            out=np.full(gx.size,np.nan)
            out[inside]=(vv[tri.simplices[simplex[inside]]]*weights).sum(axis=1)
            frames.append([[round(float(v),3) if np.isfinite(v) else None for v in row] for row in out.reshape(gx.shape)])
        return dict(result,type="topographie",samples=times.tolist(),grille=grid.tolist(),xy=xy.tolist(),cartes=frames,
                    limite=c["echelle"])
    raise ValueError("Instrument inconnu.")


if __name__=="__main__":
    folder,job=map(Path,sys.argv[1:3])
    try:
        m=json.loads((folder/"manifest.json").read_text())
        c=json.loads((job/"config.json").read_text())
        r=executer(m,folder,c,sys.argv[3]=="verifier")
        (job/"mesure.json").write_text(json.dumps(r,allow_nan=False))
    except Exception as e:
        (job/"erreur.txt").write_text(str(e))
        raise
