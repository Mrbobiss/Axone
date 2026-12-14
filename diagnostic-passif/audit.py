"""Contre-calculs sur les seuls essais déjà ouverts. Aucun ajustement."""
import hashlib
import json
import sys
from pathlib import Path

import h5py
import numpy as np
from neuron import h
from scipy.optimize import curve_fit
from scipy.signal import bessel, sosfilt

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "scientifique"))
from morphologie import Cellule

swc = ROOT/"donnees/allen-464212183.swc"
results = ROOT/"validation-passive/resultats"
frozen = json.loads((results/"gel.json").read_text())
g, cm = frozen["fits"][0]["params"]
h.load_file("stdrun.hoc")


def geometry(sections):
    areas, lengths, counts = {}, {}, {}
    for kind, sec in sections:
        areas[kind] = areas.get(kind, 0) + sum(s.area() for s in sec)
        lengths[kind] = lengths.get(kind, 0) + sec.L
        counts[kind] = counts.get(kind, 0) + 1
    return dict(area_um2=areas, length_um=lengths, sections=counts, total_um2=sum(areas.values()))


def run(soma, sections, dt, electrode_filter=False):
    for sec in sections:
        sec.Ra, sec.cm = 150, cm
        sec.insert("pas")
        sec.g_pas, sec.e_pas = g*.001, -65
    h.CVode().active(0)
    h.steps_per_ms, h.dt, h.celsius, h.secondorder = 1/dt, dt, 34, 0
    clamp = h.IClamp(soma(.5))
    clamp.delay, clamp.dur, clamp.amp = 10, 1000, -.03
    v, t = h.Vector().record(soma(.5)._ref_v), h.Vector().record(h._ref_t)
    h.finitialize(-65)
    h.continuerun(1110)
    trace=v.as_numpy()+65
    if electrode_filter:
        # Sensibilité à un filtre plausible, ordre et normalisation supposés.
        trace=sosfilt(bessel(4,10000,fs=1000/dt,norm="mag",output="sos"), trace)
    return np.interp(np.arange(8801)*.125, t.as_numpy()-10, trace)


def local(mesh,dt,electrode_filter=False):
    cell=Cellule(swc.read_text(), mesh)
    kind={m["section"]:m["type"] for m in cell.meta}
    sizes=geometry([(kind[i],s) for i,s in enumerate(cell.sections)])
    return run(cell.sections[0],cell.sections,dt,electrode_filter), sizes


def independent_import():
    class Shape:
        pass
    h.load_file("import3d.hoc")
    reader=h.Import3d_SWC_read()
    reader.input(str(swc))
    shape=Shape()
    importer=h.Import3d_GUI(reader,0)
    importer.instantiate(shape)
    pairs=[(t,s) for t,key in [(1,"soma"),(2,"axon"),(3,"dend"),(4,"apic")]
           for s in getattr(shape,key,[])]
    for _,sec in pairs:
        sec.nseg=int(np.ceil(sec.L/10))|1
    sizes=geometry(pairs)
    return run(shape.soma[0],[s for _,s in pairs],.025),sizes


def swc_area():
    nodes={int(row[0]):row for row in np.loadtxt(swc)}
    areas={}
    for p in nodes.values():
        kind, parent=int(p[1]),int(p[6])
        if parent==-1:
            area=4*np.pi*p[5]**2
        else:
            q=nodes[parent]
            r0=q[5] if q[1]==p[1] else p[5]
            length=np.linalg.norm(q[2:5]-p[2:5])
            area=np.pi*(r0+p[5])*np.hypot(length,r0-p[5])
        areas[kind]=areas.get(kind,0)+area
    return areas


def tau(t,v,end):
    mask=(t>=1)&(t<end)
    def charge(x, gain, time):
        return -gain*np.expm1(-x/time)
    return float(curve_fit(charge,t[mask],v[mask],p0=(v[mask][-1],15),
                           bounds=([-np.inf,.05],[np.inf,500]))[0][1])


def main():
    standard,sizes=local(10,.025)
    fine,_=local(5,.0125)
    filtered,_=local(10,.025,True)
    alternate,other=independent_import()
    clock=np.arange(len(standard))*.125
    stats=dict(local=sizes,import3d=other,frusta_area_um2=swc_area(),
               filtered_apparent_tau_ms=tau(clock,filtered,100),
               unfiltered_apparent_tau_ms=tau(clock,standard,100),
               fine_max_mv=float(np.max(abs(fine-standard))),
               import3d_max_mv=float(np.max(abs(alternate-standard))),
               import3d_plateau_mv=float(alternate[7500]),
               nominal_plateau_mv=float(standard[7500]),sweeps={})
    nwb=ROOT/"donnees/allen-464212183.nwb"
    assert hashlib.sha256(nwb.read_bytes()).hexdigest()==frozen["files"]["donnees/"+nwb.name]
    with h5py.File(nwb) as f:
        for n in (23,26,19,20,21,22,24,25):
            grp=f[f"acquisition/timeseries/Sweep_{n}"]
            sg=f[f"stimulus/presentation/Sweep_{n}"]
            raw=grp["data"][:].astype(float)*float(grp["data"].attrs["conversion"])*1000
            i=sg["data"][:].astype(float)*float(sg["data"].attrs["conversion"])*1e12
            edges=np.flatnonzero(abs(np.diff(i))>1)+1
            on,off=edges[-2:]
            hz=float(grp["starting_time"].attrs["rate"])
            assert hz==float(sg["starting_time"].attrs["rate"]) and grp["starting_time"][()]==sg["starting_time"][()]
            with np.load(results/f"essai-{n}.npz") as ar:
                t,v,w=ar["t_ms"],ar["delta_bio_mv"],ar["delta_calibre_mv"]
                plateau=float(raw[off-20000:off].mean()-raw[on-20000:on].mean())
                row=dict(t_on_ms=on/hz*1000,duration_ms=(off-on)/hz*1000,
                         amp_pa=float(i[on]), baseline_mv=float(raw[on-20000:on].mean()),
                         delta_native_mv=plateau, archive_diff_mv=float(plateau-v[(t>=900)&(t<1000)].mean()),
                         tau_ms={str(b):[tau(t,v,b),tau(t,w,b)] for b in (30,60,100)},
                         plateau_windows_mv={str(ms):float(raw[off-ms*200:off].mean()-
                                                  raw[on-ms*200:on].mean()) for ms in (50,100,200)})
                if n==23:
                    check=np.interp(np.arange(len(standard))*.125,t,w)
                    row["solver_archive_max_mv"]=float(max(abs(standard-check)))
                stats["sweeps"][n]=row
    (HERE/"audit.json").write_text(json.dumps(stats,indent=2),encoding="utf-8")


if __name__=="__main__":
    main()
