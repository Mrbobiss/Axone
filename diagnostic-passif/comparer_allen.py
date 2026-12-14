"""Lire les réponses publiées, sans exécuter les modèles actifs. Arguments : les deux NWB dans l'ordre ci-dessous."""
import hashlib
import json
import sys
from pathlib import Path

import h5py
import numpy as np
from scipy.signal import resample_poly

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
sys.path.insert(0,str(ROOT/"validation-passive"))
from analyse import long_metrics

def extract(path):
    rows, curves = {}, {}
    with h5py.File(path) as f:
        # Fichiers historiques NWB 0.5.0, sans version de pipeline IVSCC.
        # AllenSDK lit les échantillons SI directement dans ce cas.
        assert f["nwb_version"][()] == b"NWB-0.5.0" and "general/generated_by" not in f
        for n in (19,20,21,23,26):
            s=f[f"stimulus/presentation/Sweep_{n}"]
            a=f[f"acquisition/timeseries/Sweep_{n}"]
            assert s["starting_time"].attrs["rate"]==a["starting_time"].attrs["rate"]==200000
            assert s["starting_time"][()]==a["starting_time"][()]
            cmd=s["data"][:].astype(float)*1e12
            v=a["data"][:].astype(float)*1000
            on,off=(np.flatnonzero(abs(np.diff(cmd))>1)+1)[-2:]
            ref=np.load(ROOT/f"validation-passive/resultats/essai-{n}.npz")
            _,dur,amp=ref["stimuli_ms_ms_pa"][0]
            assert abs(cmd[on]-amp)<.001 and abs((off-on)/200-dur)<.006
            times=(np.arange(0,len(v),25)-on)/200
            t=ref["t_ms"]
            base=v[on-20000:on].mean()
            y=np.interp(t,times,resample_poly(v,1,25,padtype="line")-base)
            row=long_metrics(dict(t=t,dt=.125,pulses=[(0,dur,amp)]),y)
            row["base_mv"]=float(base)
            rows[n]=row
            curves[str(n)]=y[::8]
    return rows,curves

if __name__=="__main__":
    records={}
    curves={}
    for model,file in zip(("472299363","497233216"),sys.argv[1:],strict=True):
        rows,arr=extract(file)
        records[model]={"source_sha256":hashlib.sha256(Path(file).read_bytes()).hexdigest(),"sweeps":rows}
        curves.update({model+"_"+k:v for k,v in arr.items()})
    (HERE/"reponses-allen.json").write_text(json.dumps(records,indent=2))
    np.savez_compressed(HERE/"reponses-allen.npz",**curves)
