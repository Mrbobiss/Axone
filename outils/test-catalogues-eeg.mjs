import assert from "node:assert/strict";
import test from "node:test";
import {chercherDepot, identite, regrouper} from "../app/catalogues-eeg.js";

test("les versions et miroirs connus conservent leurs DOI d’origine", () => {
  const memeTitre = "Réponses visuelles";
  const a = "10.18112/openneuro.ds005672.v1.0.0", b = "10.82901/nemar.on005672.v2.0.0";
  const notice = (doi, depot) => ({cle: identite(doi), doi, depot, nom: memeTitre});
  const groupes = regrouper([
    [{cle: "on005672", id: "on005672", nom: memeTitre, depot: "NEMAR"}],
    [notice(a, "OpenNeuro"), notice(b, "NEMAR"), notice("10.1234/autre", "Dépôt")],
  ]);
  assert.equal(groupes.length, 2);
  assert.deepEqual([...groupes[0].notices.keys()], [a,b]);
  assert.equal(groupes[0].nemar, "on005672");
  assert.equal(identite("10.6084/m9.figshare.123.v2"), identite("10.6084/m9.figshare.123.v1"));
});

test("le périmètre, la pagination et les termes sont transmis au dépôt choisi", async t => {
  const requetes = [];
  t.mock.method(globalThis, "fetch", async url => {
    requetes.push(url);
    return {ok: true, json: async () => ({meta: {total: 90}, data: Array.from({length: 12}, (_, i) => ({
      id: "10.6084/m9.figshare." + i, attributes: {titles: [{title: "<b>Données EEG</b>"}], publisher: "Figshare"}
    }))})};
  });
  const r = await chercherDepot("figshare", ["audition", "auditory"], true, 2);
  const p = requetes[0].searchParams;
  assert.equal(p.get("prefix"), "10.6084");
  assert.equal(p.get("page[number]"), "2");
  assert.equal(p.get("resource-type-id"), "dataset");
  assert.match(p.get("query"), /"audition" OR "auditory"/);
  assert.equal(r.lignes[0].nom, "Données EEG");
  assert.equal(r.suite, true);
});

test("une fiche Zenodo et sa notice DataCite ne comptent qu’une fois", async t => {
  const doi = "10.5281/zenodo.123";
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.searchParams.get("type"), "dataset");
    return {ok: true, json: async () => ({hits: {total: 1, hits: [{doi, metadata: {title: "EEG"}}]}})};
  });
  const zenodo = await chercherDepot("zenodo", [], true, 1);
  assert.equal(zenodo.suite, false);
  assert.equal(regrouper([zenodo.lignes, [{cle: doi, doi, nom: "EEG", depot: "Zenodo"}]]).length, 1);
});
