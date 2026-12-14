// Les catalogues publics reçoivent uniquement les mots de recherche.
export const depots = {
  openneuro: ["OpenNeuro", "10.18112"], figshare: ["Figshare", "10.6084"],
  dryad: ["Dryad", "10.5061"], dataverse: ["Harvard Dataverse", "10.7910"],
  mendeley: ["Mendeley Data", "10.17632"], physionet: ["PhysioNet", "10.13026"],
};
const texte = s => String(s || "").replace(/<\/?(?:b|i|p|em|strong|sub|sup|br)\b[^>]*>/gi, " ").replace(/\s+/g, " ").trim();
const doiValide = s => /^10\.\d{4,9}\/[^\s]+$/i.test(s);
export function identite(doi) {
  const d = doi.toLowerCase();
  const nemar = /^10\.82901\/nemar\.((?:on|nm)\d{6})(?:\.v[\d.]+)?$/.exec(d);
  if (nemar) return nemar[1];
  const openneuro = /^10\.18112\/openneuro\.ds(\d{6})(?:\.v[\d.]+)?$/.exec(d);
  if (openneuro) return "on" + openneuro[1];
  return /^10\.6084\/m9\.figshare\.\d+\.v\d+$/.test(d) ? d.replace(/\.v\d+$/, "") : d;
}

function requete(termes, scalp) {
  const eeg = scalp ? "(EEG OR electroencephalography OR electroencephalographic)" :
    "(EEG OR electroencephalography OR MEG OR magnetoencephalography OR iEEG OR electrocorticography)";
  const expressions = termes.map(t => t.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim()).filter(Boolean);
  return expressions.length ? eeg + " AND (" + expressions.map(t => '"' + t + '"').join(" OR ") + ")" : eeg;
}

const taille = 12;
function nomDuDepot(doi, editeur) {
  if (doi.toLowerCase().startsWith("10.82901/nemar.")) return "NEMAR";
  if (doi.toLowerCase().startsWith("10.5281/zenodo.")) return "Zenodo";
  const trouve = Object.values(depots).find(([,prefix]) => doi.startsWith(prefix + "/"));
  return trouve?.[0] || texte(typeof editeur === "string" ? editeur : editeur?.name) || "DataCite";
}
export async function chercherDepot(source, termes, scalp, page, signal) {
  const zenodo = source === "zenodo";
  const url = new URL(zenodo ? "https://zenodo.org/api/records" : "https://api.datacite.org/dois");
  const q = requete(termes, scalp);
  if (zenodo) {
    url.search = new URLSearchParams({q, type: "dataset", size: taille, page});
  } else {
    url.search = new URLSearchParams({query: q, "resource-type-id": "dataset", "page[size]": taille,
      "page[number]": page, "fields[dois]": "doi,titles,publisher,publicationYear"});
    if (depots[source]) url.searchParams.set("prefix", depots[source][1]);
  }
  const response = await fetch(url, {signal, credentials: "omit", referrerPolicy: "no-referrer"});
  if (!response.ok) throw Error(response.status === 429 ? "trop de requêtes, réessayez plus tard" : "service indisponible");
  const data = await response.json();
  const hits = zenodo ? data.hits.hits : data.data;
  const total = zenodo ? data.hits.total : data.meta.total;
  const lignes = [];
  for (const hit of hits) {
    const meta = zenodo ? hit.metadata : hit.attributes;
    const doi = String(zenodo ? (hit.doi || meta.doi || "") : hit.id);
    if (!doiValide(doi)) continue;
    const titre = texte(zenodo ? meta.title : meta.titles?.[0]?.title);
    const depot = zenodo ? "Zenodo" : nomDuDepot(doi, meta.publisher);
    const annee = zenodo ? String(meta.publication_date || "").slice(0, 4) : meta.publicationYear;
    lignes.push({cle: identite(doi), nom: titre || doi, depot, annee, doi});
  }
  // Les deux API limitent la pagination par numéro aux 10 000 premières notices.
  return {lignes, suite: hits.length === taille && page * taille < Math.min(total, 10000)};
}

export function regrouper(pages) {
  const groupes = new Map(), longueur = Math.max(0, ...pages.map(p => p.length));
  // Alterner les catalogues pour que les petites collections apparaissent aussi.
  for (let i = 0; i < longueur; i++) for (const page of pages) {
    const r = page[i];
    if (!r) continue;
    if (!groupes.has(r.cle)) groupes.set(r.cle, {nom: r.nom, depots: new Set(), notices: new Map()});
    const g = groupes.get(r.cle);
    g.depots.add(r.depot);
    if (r.id) { g.nemar = r.id; g.nom = r.nom; }
    if (/^(on|nm)\d{6}$/.test(r.cle) && r.doi) {
      if (r.doi.toLowerCase().startsWith("10.82901/nemar.")) g.nemar = r.cle;
      else g.miroir = r.cle;
    }
    if (r.doi) g.notices.set(r.doi.toLowerCase(), r);
  }
  return [...groupes.values()];
}
