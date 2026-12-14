// Un dossier décrit les mêmes instruments et le même protocole que l’établi.
export const models = {
  "passif-initial": "Neurone 3D passif initial",
  "passif-calibre": "Neurone 3D passif calibré",
  hh: "Hodgkin–Huxley classique",
  "atelier-pas": "Membrane passive · atelier NEURON",
  "atelier-hh": "Hodgkin–Huxley · atelier NEURON"
};
export const initial = {site:0, pa:20, duration:35, delay:10, after:35};
const template = (id,title,model,protocol,extra={}) => ({
  id,title,model,protocol,status:"Terminée",...extra
});
const allen = (pa)=>({...initial,pa,duration:1000,delay:100,after:100});
const pulse = pa=>({...initial,pa,duration:50,after:40});
export const samples = [
  template("allen","Réponse électrique de Hodgkin–Huxley","hh",{sweep:30},
    {summary:"Essai Allen 30 · +110 pA pendant 1 s. La cellule émet 19 pics, le modèle générique en produit 58.", report:"scientifique/sorties/atelier.html"}),
  template("dendrites","Propagation passive dans les dendrites","passif-initial",initial,
    {reference:"dendrites",summary:"Injecter au soma et suivre la tension au soma et sur la dendrite la plus éloignée. L’atténuation dépend de la géométrie."}),
  template("validation","Validation du modèle passif","passif-calibre",allen(-30),
    {reference:23,summary:"Le rapport regroupe les neuf essais. Le bouton Reproduire reprend le palier de l’essai 23 pour examiner le résultat au soma.",report:"validation-passive/rapport.html"}),
  template("sag","Étude du phénomène de sag","passif-calibre",allen(-110),
    {status:"En cours",reference:19,summary:"Essai 19. La cellule récupère environ 19,6 % de sa chute de tension pendant le palier. Le témoin passif reste au plateau. La contribution des canaux HCN reste une hypothèse.",report:"diagnostic-passif/diagnostic.html"}),
  template("allen-neuron","Rejeu de l’essai 30 avec NEURON","atelier-hh",allen(110),
    {surface:1600,reference:"comparaison",summary:"Même enregistrement Allen et même palier que le comparateur Hodgkin–Huxley. Le moteur NEURON utilise une membrane de 1 600 µm² à 6,3 °C.",report:"scientifique/sorties/atelier.html"}),
  ...[["passif",10],["double",20],["actif",100],["sans_na",100],["temoin",0]].map(([key,pa],i)=>
    template("membrane-"+key,["Charge de la membrane · +10 pA","Charge de la membrane · +20 pA","Déclenchement du potentiel d’action","Blocage du courant sodium","Témoin sans stimulation"][i],
      i<2?"atelier-pas":"atelier-hh",pulse(pa),{reference:key,params:key==="sans_na"?{sodium:0}:{},summary:"Atelier NEURON à un compartiment, à 6,3 °C. Le rapport donne les courants, les mesures et la solution passive de référence.",report:"scientifique/sorties/atelier.html"}))
];
export const notes = [
  {id:"audit-meta",title:"Comprendre l’écart avec Meta",category:"Reproduction EEG",text:"Comparaison des versions, des caractéristiques, des cinq plis et des prédictions.",url:"docs/audit-meta.html"},
  {id:"instruments-eeg",title:"Utiliser l’atelier EEG",category:"Instruments et méthode",text:"Lire les tensions sur la tête, tester une hypothèse et comparer deux expériences.",url:"docs/atelier-eeg.html"},
  {id:"eeg",title:"Son ou image ?",category:"EEG humain · protocole",text:"Lire les électrodes, comprendre les lots réservés et interpréter les erreurs de Tiny.",url:"docs/son-ou-image.html"},
  {id:"anatomie",title:"Lire une reconstruction anatomique 3D",category:"Morphologie et échelles",text:"Rayons SWC, enveloppe somatique interpolée, coupe pédagogique et captures de l’établi.",url:"docs/anatomie-3d.html"},
  {id:"diagnostic",title:"Pourquoi le passif manque le sag", category:"Observation et hypothèse", text:"À −110 pA, la cellule remonte de 4,95 mV pendant l’injection. Retrouvez les mesures, l’hypothèse HCN et les questions ouvertes.",url:"diagnostic-passif/diagnostic.html"},
  {id:"validation",title:"Validation du modèle passif",category:"Résultats et limites",text:"Réglage sur trois essais, critères décidés avant le test et résultats sur les enregistrements réservés à l’époque.",url:"validation-passive/rapport.html"},
  {id:"membrane",title:"De la membrane au potentiel d’action",category:"Mécanismes biologiques",text:"Charge de la membrane, ouverture des canaux sodium et potassium et confrontation à l’essai Allen 30.",url:"scientifique/sorties/atelier.html"},
  {id:"publications",title:"Deux modèles publiés pour la même cellule",category:"Sources scientifiques",text:"Conductances des modèles Allen périsomatique et all-active, résultats importés et publications commentées.",url:"diagnostic-passif/diagnostic.html#canaux"}
];
