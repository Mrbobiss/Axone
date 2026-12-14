"""Sections NEURON et correspondance entre segments électriques et géométrie SWC."""
from collections import defaultdict, deque
from dataclasses import dataclass
from math import ceil, dist, isfinite

import numpy as np
from neuron import h


@dataclass(frozen=True)
class Point:
    id: int
    type: int
    xyz: tuple
    rayon: float
    parent: int


def lire_swc(texte):
    points = {}
    enfants = defaultdict(list)
    for ligne, brut in enumerate(texte.lstrip("\ufeff").splitlines(), 1):
        valeurs = brut.partition("#")[0].split()
        if not valeurs:
            continue
        try:
            ident, typ, x, y, z, r, parent = valeurs
            p = Point(int(ident), int(typ), (float(x), float(y), float(z)), float(r), int(parent))
        except ValueError as exc:
            raise ValueError(f"Ligne {ligne} : sept colonnes SWC numériques attendues.") from exc
        if p.id <= 0 or p.id in points or not all(isfinite(a) and abs(a) <= 1e6 for a in p.xyz):
            raise ValueError(f"Ligne {ligne} : identifiant ou position invalide.")
        if not 0 < p.rayon <= 1000 or p.type < 0:
            raise ValueError(f"Ligne {ligne} : rayon ou type invalide.")
        points[p.id] = p
        enfants[p.parent].append(p.id)
        if len(points) > 20000:
            raise ValueError("Cette version accepte jusqu’à 20 000 points SWC.")
    if len(enfants[-1]) != 1:
        raise ValueError("Le fichier doit contenir un arbre avec une racine (parent −1).")
    root = enfants[-1][0]
    visites = [root]
    for ident in visites:
        visites.extend(enfants[ident])
    if len(visites) != len(points):
        raise ValueError("Parent manquant, cycle ou composante déconnectée dans le SWC.")
    for p in points.values():
        if p.id != root and dist(p.xyz, points[p.parent].xyz) < 1e-5:
            raise ValueError(f"Arête de longueur nulle au point SWC {p.id}.")
    return points, enfants, root


class Cellule:
    def __init__(self, texte, longueur_segment=10):
        points, enfants, root = lire_swc(texte)
        self.sections, self.segments = [], []
        self.meta, self.fragments, self.spheres = [], [], []
        origine = points[root]
        sorties = sorted(enfants[root], key=lambda i: points[i].type != 1)
        soma_etendu = origine.type == 1 and any(points[i].type == 1 for i in sorties)
        jonctions = {}
        if not soma_etendu:
            sec = self.section()
            sec.diam = sec.L = 2 * origine.rayon  # même surface latérale qu'une sphère
            sec.nseg = 1
            self.segments.append(sec(0.5))
            self.meta.append(self.segment_info(origine.type, root, root, 0, .5, origine.xyz))
            self.spheres.append([0, *origine.xyz, origine.rayon])
            jonctions[root] = sec(0.5)

        attente = deque(sorties)
        while attente:
            premier = points[attente.popleft()]
            parent = points[premier.parent]
            branche = [parent, premier]
            dernier = premier
            while len(enfants[dernier.id]) == 1:
                prochain = points[enfants[dernier.id][0]]
                if prochain.type != premier.type:
                    break
                branche.append(prochain)
                dernier = prochain
            attente.extend(enfants[dernier.id])
            longueurs = np.array([dist(a.xyz, b.xyz) for a,b in zip(branche, branche[1:])])
            arcs = np.r_[0, np.cumsum(longueurs)]
            longueur = arcs[-1]
            nseg = int(ceil(longueur / longueur_segment)) | 1
            if len(self.segments) + nseg > 6000:
                raise ValueError("La discrétisation dépasse la limite de 6 000 segments.")
            index_section = len(self.sections)
            sec = self.section()
            # À un changement de type, le diamètre initial vient de la nouvelle branche.
            rayons = [p.rayon for p in branche]
            if parent.type != premier.type:
                rayons[0] = premier.rayon
            for p, r in zip(branche, rayons):
                h.pt3dadd(*p.xyz, 2*r, sec=sec)
            sec.nseg = nseg
            if parent.id in jonctions:
                sec.connect(jonctions[parent.id], 0)
            else:  # Première section d'un soma décrit par plusieurs points.
                jonctions[root] = sec(0)
            jonctions[dernier.id] = sec(1)
            offset = len(self.segments)
            xyzr = np.array([(*p.xyz, r) for p,r in zip(branche, rayons)])

            def position(s):
                k = min(len(longueurs)-1, max(0, int(np.searchsorted(arcs,s,side="right"))-1))
                return xyzr[k] + (xyzr[k+1]-xyzr[k]) * ((s-arcs[k]) / longueurs[k])

            for j, seg in enumerate(sec):
                self.segments.append(seg)
                self.meta.append(self.segment_info(premier.type, parent.id, dernier.id, index_section,
                                                   seg.x, position(seg.x*longueur)[:3]))
            # Découper aux deux jeux de frontières : sommets SWC et segments NEURON.
            limites = np.unique(np.r_[arcs, np.linspace(0, longueur, nseg+1)])
            for a,b in zip(limites, limites[1:]):
                if b-a < 1e-8:
                    continue
                j = min(nseg-1, int((a+b)*.5*nseg/longueur))
                self.fragments.append([offset+j, *position(a), *position(b)])

        for sec in self.sections:
            sec.Ra, sec.cm = 150, 1
            sec.insert("pas")
            for seg in sec:
                seg.pas.g, seg.pas.e = 0.0001, -65
        self.point_count = len(points)

    def section(self):
        sec = h.Section(name=f"swc_{len(self.sections)}")
        self.sections.append(sec)
        return sec

    @staticmethod
    def segment_info(typ, debut, fin, section, x, xyz):
        return {"type":typ, "from":debut, "to":fin, "section":section, "x":x, "center":list(xyz)}

    def geometrie(self):
        return {"segments":self.meta, "pieces":self.fragments, "spheres":self.spheres,
                "points":self.point_count, "sections":len(self.sections)}
