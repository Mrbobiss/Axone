"""Expériences à un compartiment, exécutées directement dans NEURON."""

from dataclasses import dataclass
from math import pi

import numpy as np
from neuron import h


@dataclass(frozen=True)
class Protocole:
    courant_pa: float
    debut_ms: float = 10
    duree_ms: float = 50
    fin_ms: float = 100
    pas_ms: float = 0.025
    surface_um2: float = 1000
    temperature_c: float = 6.3


def simuler(protocole, mecanisme, *, sodium=120.0):
    """Les vecteurs retournés sont des copies indépendantes de la session NEURON."""
    p = protocole
    if mecanisme not in ("pas", "hh"):
        raise ValueError("Mécanisme attendu : pas ou hh")
    if p.debut_ms < 0 or p.duree_ms <= 0 or p.fin_ms < p.debut_ms + p.duree_ms:
        raise ValueError("Le palier doit tenir dans la durée simulée.")
    if p.surface_um2 <= 0 or p.pas_ms <= 0 or sodium < 0:
        raise ValueError("Surface, pas de temps ou conductance hors domaine.")

    soma = h.Section(name="soma")
    soma.nseg = 1
    soma.diam = 20
    soma.L = p.surface_um2 / (pi * soma.diam)
    soma.cm = 1
    soma.insert(mecanisme)
    centre = soma(0.5)
    if mecanisme == "pas":
        centre.pas.g = 0.0001  # S/cm²
        centre.pas.e = -65
    else:
        centre.ena, centre.ek = 50, -77
        centre.hh.gnabar = sodium / 1000
        centre.hh.gkbar, centre.hh.gl, centre.hh.el = 0.036, 0.0003, -54.387
        # Le moteur JS évalue directement les lois de taux, sans interpolation de table.
        h.usetable_hh = 0

    electrode = h.IClamp(centre)
    electrode.delay, electrode.dur, electrode.amp = p.debut_ms, p.duree_ms, p.courant_pa / 1000
    refs = {"t_ms": h._ref_t, "v_mv": centre._ref_v, "i_na": electrode._ref_i}
    if mecanisme == "hh":
        refs.update(ina_ma_cm2=centre._ref_ina, ik_ma_cm2=centre._ref_ik,
                    m=centre.hh._ref_m, h=centre.hh._ref_h, n=centre.hh._ref_n)
    vecteurs = {nom: h.Vector().record(ref) for nom, ref in refs.items()}
    h.CVode().active(0)
    h.secondorder, h.dt, h.celsius = 0, p.pas_ms, p.temperature_c
    h.finitialize(-65)
    for _ in range(round(p.fin_ms / p.pas_ms)):
        h.fadvance()
    return {nom: np.array(vec) for nom, vec in vecteurs.items()}


def solution_passive(p, t_ms):
    """Solution RC pour cm = 1 µF/cm² et g_fuite = 0,0001 S/cm²."""
    resistance_ohm = 1 / (0.0001 * p.surface_um2 * 1e-8)
    plateau_mv = p.courant_pa * 1e-12 * resistance_ohm * 1000
    charge_ms = np.clip(t_ms - p.debut_ms, 0, p.duree_ms)
    decharge_ms = np.maximum(0, t_ms - p.debut_ms - p.duree_ms)
    return -65 + plateau_mv * -np.expm1(-charge_ms / 10) * np.exp(-decharge_ms / 10)


def temps_decharge(t_ms, v_mv, debut_ms, duree_ms):
    """Passages montants interpolés à 0 mV, dans le palier, espacés de 2 ms."""
    indices = np.flatnonzero((v_mv[:-1] < 0) & (v_mv[1:] >= 0))
    temps = []
    for k in indices:
        fraction = -v_mv[k] / (v_mv[k+1] - v_mv[k])
        relatif = t_ms[k] + fraction * (t_ms[k+1] - t_ms[k]) - debut_ms
        if 0 <= relatif < duree_ms and (not temps or relatif - temps[-1] >= 2):
            temps.append(float(relatif))
    return temps
