"""Rejeu somatique Allen. Les phases de calibration et de test sont indépendantes."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import h5py
import neuron
import numpy as np
import scipy
from neuron import h
from scipy.ndimage import uniform_filter1d
from scipy.optimize import curve_fit, least_squares
from scipy.signal import resample_poly

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "scientifique"))
from morphologie import Cellule

NWB = ROOT / "donnees/allen-464212183.nwb"
SWC = ROOT / "donnees/allen-464212183.swc"
DT = .025
BASE = (.1, 1.)
FILES = [NWB, SWC, Path(__file__), HERE / "protocole.md", ROOT / "scientifique/morphologie.py"]


def hashes():
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in FILES}


def save(path, data):
    with path.open("x", encoding="utf-8") as f:
        json.dump(data, f, indent=2, allow_nan=False, ensure_ascii=False)


def load_sweep(nwb, number):
    name = f"Sweep_{number}"
    a = nwb[f"acquisition/timeseries/{name}"]
    s = nwb[f"stimulus/presentation/{name}"]
    va, ia = a["data"], s["data"]
    rate = float(a["starting_time"].attrs["rate"])
    assert rate == s["starting_time"].attrs["rate"] == 200000
    assert va.attrs["unit"] == b"Volts" and ia.attrs["unit"] == b"Amps"
    assert a["starting_time"][()] == s["starting_time"][()]
    # Quantification plus fine que 0,001 pA. Les transitions viennent du canal I.
    i = np.round(ia[:] * float(ia.attrs["conversion"]) * 1e12, 3)
    v = va[:].astype(float) * float(va.attrs["conversion"]) * 1e3
    changes = np.r_[0, np.flatnonzero(np.diff(i)) + 1, len(i)]
    assert i[0] == 0
    events = [(l, r, float(i[l])) for l, r in zip(changes, changes[1:]) if i[l] != 0]
    assert 0 < events[0][0]/rate < .02 and 9 < (events[0][1]-events[0][0])*1000/rate < 11
    events = events[1:]
    first = events[0][0]
    pulses = [((l-first)*1000/rate, (r-l)*1000/rate, amp) for l,r,amp in events]
    assert first >= .1*rate and np.all(i[first-int(.1*rate):first] == 0)
    stride = 5 if number == 43 else 25
    filtered = resample_poly(v, 1, stride, padtype="line")
    t = (np.arange(len(filtered))*stride-first)*1000/rate
    dt = stride*1000/rate
    rest = v[first-int(.1*rate):first]
    baseline = float(rest.mean())
    keep = (t >= -100.01) & (t <= pulses[-1][0]+pulses[-1][1]+100.01)
    return dict(n=number, t=t[keep], y=filtered[keep]-baseline, pulses=pulses,
                baseline=baseline, noise=float(rest.std()), dt=dt,
                drift=float(v[-int(.1*rate):].mean()-baseline),
                spike=bool(v[first:events[-1][1]].max() >= 0),
                bridge_mohm=float(a["bridge_balance"][()])*1e-6,
                compensation_pf=float(a["capacitance_compensation"][()])*1e12)


class Solver:
    def __init__(self):
        h.load_file("stdrun.hoc")
        self.cell = Cellule(SWC.read_text())
        h.CVode().active(0)
        h.celsius, h.secondorder, h.steps_per_ms, h.dt = 34, 0, 1/DT, DT

    def run(self, params, ra, pulses, t):
        g, cm = params
        for sec in self.cell.sections:
            sec.Ra, sec.cm = ra, cm
            sec.g_pas = g*.001
        clamps = []
        for start, duration, pa in pulses:
            stim = h.IClamp(self.cell.segments[0])
            stim.delay, stim.dur, stim.amp = start, duration, pa/1000
            clamps.append(stim)
        rec = h.Vector().record(self.cell.segments[0]._ref_v)
        h.finitialize(-65.)
        h.continuerun(float(t[-1])+DT)
        return np.interp(t, np.arange(len(rec))*DT, rec.as_numpy()+65)


def interval(t, a, b):
    return (t >= a) & (t < b)


def rms(a):
    return float(np.sqrt(np.mean(a*a)))


def long_metrics(sw, trace):
    t, dt = sw["t"], sw["dt"]
    _, dur, amp = sw["pulses"][0]
    plateau = float(trace[interval(t, dur-100, dur)].mean())
    smoothed = uniform_filter1d(trace, round(5/dt), mode="nearest")
    during = smoothed[interval(t, 3.5, dur-2.5)]
    peak = float(during.min() if amp < 0 else during.max())
    mask = interval(t, 1, 100)
    def charge(x, gain, tau):
        return gain * (-np.expm1(-x/tau))
    pars, _ = curve_fit(charge, t[mask], trace[mask], p0=(plateau, 12.),
                        bounds=([-np.inf,.05], [np.inf,500]))
    return dict(plateau_mv=plateau, peak_mv=peak, sag=(peak-plateau)/peak,
                tau_ms=float(pars[1]), resistance_mohm=1000*plateau/amp)


def qc(sw):
    return {key: sw[key] for key in ("baseline","noise","drift","spike","bridge_mohm","compensation_pf")}


def alerts(sw):
    return sw["noise"] > .5 or abs(sw["drift"]) > 1 or sw["spike"]


def compare_long(sw, model):
    obs, pred = long_metrics(sw, sw["y"]), long_metrics(sw, model)
    d = sw["pulses"][0][1]
    idx = interval(sw["t"], 0, d+100)
    return dict(observed=obs, predicted=pred, qc=qc(sw), qc_alert=alerts(sw),
                amp_pa=sw["pulses"][0][2], plateau_error_mv=pred["plateau_mv"]-obs["plateau_mv"],
                tau_error_ms=pred["tau_ms"]-obs["tau_ms"], rmse_mv=rms((model-sw["y"])[idx]))


def fit(solver, sweeps, ra):
    template = sweeps[0]
    t = template["t"]
    dur = template["pulses"][0][1]
    for sw in sweeps:
        assert len(sw["pulses"]) == 1 and np.array_equal(sw["t"], t)
        assert sw["pulses"][0][1] == dur
    windows = [interval(t, 1, 100), interval(t, dur-100, dur), interval(t, dur+1, dur+100)]
    def residual(logp):
        # Le système passif linéaire autorise un seul rejeu pour ces paliers de même durée.
        unit = solver.run(np.exp(logp), ra, [(0,dur,100)], t)
        pieces = []
        for sw in sweeps:
            err = unit*(sw["pulses"][0][2]/100)-sw["y"]
            pieces.extend(err[m]/np.sqrt(m.sum()) for m in windows)
        return np.concatenate(pieces)
    result = least_squares(residual, np.log(BASE), bounds=(np.log([.01,.3]),np.log([1,4])),
                           diff_step=.0001, ftol=1e-7, xtol=1e-7)
    if not result.success:
        raise RuntimeError(result.message)
    return dict(ra=ra, params=np.exp(result.x).tolist(), window_rms_mv=float(
        np.sqrt(np.dot(result.fun,result.fun)/(len(sweeps)*len(windows)))))


def archive_long(sw, original, fitted):
    return {"t_ms":sw["t"], "delta_bio_mv":sw["y"], "delta_initial_mv":original,
            "delta_calibre_mv":fitted, "baseline_bio_mv":sw["baseline"],
            "stimuli_ms_ms_pa":np.array(sw["pulses"])}


def calibration(nwb, solver, out):
    data = {n:load_sweep(nwb,n) for n in (24,25,22)}
    original = {n:solver.run(BASE,150,sw["pulses"],sw["t"]) for n,sw in data.items()}
    metrics = {n:long_metrics(sw,sw["y"]) for n,sw in data.items()}
    gain = np.mean([metrics[n]["resistance_mohm"] for n in (24,25)])
    keep22 = (abs(metrics[22]["resistance_mohm"]/gain-1)<.20 and
              metrics[22]["sag"]<.15 and not alerts(data[22]))
    chosen = [24,25]+([22] if keep22 else [])
    selection = [data[n] for n in chosen]
    main = fit(solver,selection,150)
    variations = [fit(solver,selection,ra) for ra in [100,200]]
    noise = float(np.median([data[n]["noise"] for n in (24,25)]))
    results = {}
    for n,sw in data.items():
        pred = solver.run(main["params"],150,sw["pulses"],sw["t"])
        results[n] = dict(initial=compare_long(sw, original[n]), calibrated=compare_long(sw,pred))
        np.savez_compressed(out/f"essai-{n}.npz",**archive_long(sw,original[n],pred))
    save(out/"gel.json",dict(files=hashes(), versions=dict(neuron=neuron.__version__,numpy=np.__version__,
         scipy=scipy.__version__,h5py=h5py.__version__), selected=chosen, fits=[main]+variations,
         sections=len(solver.cell.sections), segments=len(solver.cell.segments), qc_noise_mv=noise,
         long_tol_mv=max(.5,3*noise), impulse_tol_mv=max(.25,3*noise), results=results))


def impulses(sw, traces, tol, out):
    pulses = sw["pulses"]
    assert len(pulses)==40 and all(abs(width-.5)<.01 for _,width,_ in pulses)
    t = np.arange(-400,2001)*sw["dt"]
    result, arrays = {}, {"t_ms":t, "stimuli_ms_ms_pa":pulses}
    for sign in (-1,1):
        starts = [a for a,_,p in pulses if np.sign(p)==sign]
        assert len(starts)==20
        means, repeats = {}, {}
        for name,trace in traces.items():
            epochs = np.array([np.interp(t+a, sw["t"],trace) for a in starts])
            epochs -= epochs[:,interval(t,-10,0)].mean(axis=1, keepdims=True)
            repeats[name]=epochs
            means[name]=epochs.mean(axis=0)
            arrays[f"{name}_{sign}"]=means[name]
        arrays[f"bio_sd_{sign}"]=repeats["bio"].std(axis=0, ddof=1)
        early = interval(t,1.5,3)
        late = interval(t,1.5,50)
        item = {"early_bio_mv":float(means["bio"][early].mean()),
                "repeat_sd_early_mv":float(repeats["bio"][:,early].mean(axis=1).std(ddof=1))}
        for name in ("initial","calibre"):
            error = means[name]-means["bio"]
            item[name] = dict(early_mv=float(means[name][early].mean()),
                              early_error_mv=float(error[early].mean()), rmse_mv=rms(error[late]))
            item[name]["pass"] = abs(item[name]["early_error_mv"])<=tol and item[name]["rmse_mv"]<=tol
        result[sign]=item
    np.savez_compressed(out/"essai-43.npz",**arrays)
    return result


def validation(nwb, solver, out):
    frozen = (out/"gel.json").read_bytes()
    cfg = json.loads(frozen)
    if hashes()!=cfg["files"]:
        raise RuntimeError("Les sources ont changé depuis le gel.")
    params = cfg["fits"][0]["params"]
    results = {}
    for n in (23,26,43,19,20,21):
        sw = load_sweep(nwb,n)
        original, pred = [solver.run(p,150,sw["pulses"],sw["t"]) for p in (BASE,params)]
        if n==43:
            results[n]=dict(signs=impulses(sw, {"bio":sw["y"],"initial":original,"calibre":pred},
                                              cfg["impulse_tol_mv"],out),qc=qc(sw),qc_alert=alerts(sw))
            continue
        results[n]={}
        for name,trace in [("initial",original),("calibrated",pred)]:
            row=compare_long(sw,trace)
            row["tau_tol_ms"]=max(2,.2*row["observed"]["tau_ms"])
            row["pass"]=(abs(row["plateau_error_mv"])<=cfg["long_tol_mv"] and
                         row["rmse_mv"]<=cfg["long_tol_mv"] and abs(row["tau_error_ms"])<=row["tau_tol_ms"])
            results[n][name]=row
        np.savez_compressed(out/f"essai-{n}.npz",**archive_long(sw,original,pred))
    save(out/"tests.json",dict(gel_sha256=hashlib.sha256(frozen).hexdigest(),results=results))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("phase", choices=["calibration","validation"])
    parser.add_argument("--sortie", type=Path, default=HERE/"resultats")
    args=parser.parse_args()
    args.sortie.mkdir(parents=True,exist_ok=True)
    marker = "gel.json" if args.phase=="calibration" else "tests.json"
    if (args.sortie/marker).exists():
        parser.error("Phase déjà archivée. Utiliser un autre dossier pour une reproduction.")
    with h5py.File(NWB,"r") as nwb:
        {"calibration":calibration,"validation":validation}[args.phase](nwb,Solver(),args.sortie)
