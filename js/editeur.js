// Éditeur de listes de défis : crée / modifie une liste, puis la télécharge (.json).
// Les grilles (Pyramide, Colonnes, Bingo) ont leur éditeur dans editeur_grille.js.
import { $, el, telecharger, choisirJSON, chargerDonnee, toast, nomFichier } from "./commun.js";
import { FORMAT_LISTE, NOMS_NIVEAUX } from "./moteur.js";
import { FORMAT_GRILLE } from "./grille.js";
import { demarrerGrille } from "./editeur_grille.js";

const CLE_MODE = "chestquest_editeur_mode";
let modeEditeur = "liste";

/** Boutons pour passer de l'éditeur de listes d'échecs à celui des grilles. */
function barreBascule() {
  const bouton = (mode, texte) => el("button", { class: modeEditeur === mode ? "actif" : "", onclick: () => basculer(mode) }, texte);
  return el("div", { class: "bascule-editeur" },
    bouton("liste", "♚︎ Liste de défis (échecs)"),
    bouton("grille", "▦ Grille (Pyramide / Colonnes / Bingo)"));
}

function basculer(mode, data = null) {
  modeEditeur = mode;
  try { localStorage.setItem(CLE_MODE, mode); } catch { /* ignoré */ }
  if (mode === "grille") demarrerGrille(racine, barreBascule, data);
  else dessiner();
}

const CLE_BROUILLON = "chestquest_brouillon_editeur";
// Conseils (pas obligatoires) pour ne pas retomber trop souvent sur le même défi.
const CONSEIL_DEFIS = [10, 30, 20, 15, 15];
const CONSEIL_TEXTES = 5;
const AIDE_NIVEAU = [
  "Roi (niveau 0) : le plus simple possible, quelques minutes. Ex : « prendre un objet dans une salle à objet ».",
  "Pion (niveau 1) : défi court et facile. C'est la pièce qu'on bouge le plus : il en faut beaucoup.",
  "Cavalier et Fou (niveau 2) : difficulté moyenne. Les deux pièces piochent dans cette liste.",
  "Tour (niveau 3) : défi difficile.",
  "Dame (niveau 4) : le plus dur, mais toujours 30 min maximum.",
];
const NIVEAUX_TEXTES = ["1", "2", "3", "4"];
const NOM_TEXTE_NIVEAU = { 1: "pion", 2: "cavalier / fou", 3: "tour", 4: "dame" };

const racine = $("#editeur");
let L;            // la liste en cours
let onglet = "0";

function vide() {
  return {
    format: FORMAT_LISTE, version: 1, nom: "", jeu: "", description: "",
    mise_en_place: [],
    generiques: true,
    defis: { 0: [], 1: [], 2: [], 3: [], 4: [] },
    malus: { 1: [], 2: [], 3: [], 4: [] },
    aides: { 1: [], 2: [], 3: [], 4: [] },
  };
}

function normaliser(data) {
  if (!data || data.format !== FORMAT_LISTE) throw new Error("Ce fichier n'est pas une liste de défis ChestQuest.");
  const l = vide();
  l.nom = data.nom || ""; l.jeu = data.jeu || ""; l.description = data.description || "";
  l.mise_en_place = [...(data.mise_en_place || [])];
  l.generiques = data.generiques !== false;
  for (let n = 0; n < 5; n++) {
    l.defis[n] = (data.defis?.[n] || []).map((d) => ({
      titre: d.titre || "", description: d.description || "", conditions: [...(d.conditions || [])],
    }));
  }
  for (const n of NIVEAUX_TEXTES) {
    l.malus[n] = [...(data.malus?.[n] || [])];
    l.aides[n] = [...(data.aides?.[n] || [])];
  }
  return l;
}

function sauverBrouillon() {
  try { localStorage.setItem(CLE_BROUILLON, JSON.stringify(L)); } catch { /* quota */ }
}

function changer(fn) {
  fn();
  sauverBrouillon();
}

const estVide = (d) => !d.titre.trim() && !d.description.trim() && !d.conditions.some((c) => c.trim());

/** Liste propre pour le téléchargement (défis vides et lignes vides retirés). */
function nettoyee() {
  const l = JSON.parse(JSON.stringify(L));
  l.mise_en_place = l.mise_en_place.map((t) => t.trim()).filter(Boolean);
  for (let n = 0; n < 5; n++) {
    l.defis[n] = l.defis[n].filter((d) => !estVide(d)).map((d) => ({
      titre: d.titre.trim(), description: d.description.trim(), conditions: d.conditions.map((c) => c.trim()).filter(Boolean),
    }));
  }
  for (const n of NIVEAUX_TEXTES) {
    l.malus[n] = l.malus[n].map((t) => t.trim()).filter(Boolean);
    l.aides[n] = l.aides[n].map((t) => t.trim()).filter(Boolean);
  }
  return l;
}

function compte(n) { return L.defis[n].filter((d) => !estVide(d)).length; }
const compteTextes = (genre, n) => L[genre][n].filter((t) => t.trim()).length;

function telechargerListe() {
  const l = nettoyee();
  const manque = [0, 1, 2, 3, 4].filter((n) => !l.defis[n].length);
  if (manque.length) {
    toast(`Il faut au moins un défi par niveau. Manque : ${manque.map((n) => NOMS_NIVEAUX[n]).join(", ")}.`, "erreur");
    return;
  }
  if (!l.nom.trim() || !l.jeu.trim()) {
    toast("Donne un nom à la liste et le nom du jeu.", "erreur");
    return;
  }
  const faibles = [0, 1, 2, 3, 4].filter((n) => l.defis[n].length < CONSEIL_DEFIS[n]);
  if (faibles.length) toast(`Conseil : il y a peu de défis pour ${faibles.map((n) => NOMS_NIVEAUX[n]).join(", ")}. Ils reviendront souvent.`);
  telecharger(`${nomFichier(l.nom)}.json`, l);
}

// ==================================================================== affichage
function dessiner() {
  const outils = el("div", { class: "outils rangee" },
    el("button", { onclick: () => {
      if (confirm("Commencer une nouvelle liste vide ? (le brouillon actuel sera remplacé)")) { L = vide(); onglet = "0"; sauverBrouillon(); dessiner(); }
    } }, "📄 Nouvelle liste"),
    el("button", { onclick: async () => {
      try {
        const data = await choisirJSON();
        if (!data) return;
        if (data.format === FORMAT_GRILLE) return basculer("grille", data);
        L = normaliser(data); onglet = "0"; sauverBrouillon(); dessiner();
        toast(`Liste « ${L.nom} » ouverte.`);
      } catch (e) { toast(e.message, "erreur"); }
    } }, "📂 Ouvrir un fichier…"),
    el("button", { onclick: async () => {
      if (!confirm("Partir de la liste de démo ? (le brouillon actuel sera remplacé)")) return;
      L = normaliser(await chargerDonnee("demo.json"));
      L.nom = "Copie de la démo"; onglet = "0"; sauverBrouillon(); dessiner();
    } }, "Partir de la démo"),
    el("span", { style: "flex:1" }),
    el("span", { class: "gris petit" }, "Brouillon enregistré automatiquement dans ce navigateur."),
    el("button", { class: "gros", onclick: telechargerListe }, "💾 Télécharger la liste"));

  const entete = el("div", { class: "resume" },
    champ("Nom de la liste", L.nom, (v) => (L.nom = v)),
    champ("Jeu", L.jeu, (v) => (L.jeu = v)),
    champ("Description (optionnelle)", L.description, (v) => (L.description = v)),
    el("div", { class: "champ", style: "grid-column: 1 / -1" },
      el("label", {}, "Mise en place du jeu (optionnelle) : paramètres du monde, mods, début de partie. Une règle par ligne, affichée sous le joueur pendant la partie."),
      el("textarea", { rows: 3, oninput: (e) => changer(() => (L.mise_en_place = e.target.value.split("\n"))) },
        L.mise_en_place.join("\n"))));

  const onglets = el("div", { class: "onglets" },
    [0, 1, 2, 3, 4].map((n) => boutonOnglet(String(n), `Niv. ${n} — ${NOMS_NIVEAUX[n]}`, compte(n), CONSEIL_DEFIS[n], true)),
    boutonOnglet("malus", "Malus", NIVEAUX_TEXTES.reduce((s, n) => s + compteTextes("malus", n), 0), CONSEIL_TEXTES * 4),
    boutonOnglet("aides", "Aides (bonus)", NIVEAUX_TEXTES.reduce((s, n) => s + compteTextes("aides", n), 0), CONSEIL_TEXTES * 4),
    boutonOnglet("resume", "Résumé"));

  racine.replaceChildren(
    el("h1", {}, "Éditeur de défis"),
    barreBascule(),
    el("p", { class: "gris" }, "Crée la liste de défis d'un jeu. Chaque type de pièce pioche dans son niveau : plus la pièce est forte, plus le défi est dur. Les défis sont courts : 30 minutes maximum. Précise à partir de quand la contrainte commence (la mise en place ne compte pas)."),
    outils, entete, onglets, contenuOnglet());
}

function champ(libelle, valeur, maj) {
  return el("div", { class: "champ" }, el("label", {}, libelle),
    el("input", { value: valeur, oninput: (e) => changer(() => maj(e.target.value)), onchange: () => dessiner() }));
}

function boutonOnglet(id, texte, n = null, conseil = null, obligatoire = false) {
  let etat = "";
  if (n !== null) {
    const couleur = obligatoire && n === 0 ? "rouge" : n < conseil ? "" : "vert";
    etat = el("span", { class: `compteur ${couleur}` }, `${n}/${conseil}`);
  }
  return el("button", { class: onglet === id ? "actif" : "", onclick: () => { onglet = id; dessiner(); } }, texte, etat);
}

function contenuOnglet() {
  if (onglet === "malus" || onglet === "aides") return ongletTextes(onglet);
  if (onglet === "resume") return ongletResume();
  const n = Number(onglet);
  const defis = L.defis[n];
  const c = compte(n);
  const conseil = el("div", { class: `conseil ${c >= CONSEIL_DEFIS[n] ? "ok" : ""}` },
    el("div", {}, AIDE_NIVEAU[n]),
    el("div", { class: "petit" }, c === 0 ? "⚠ Obligatoire : au moins 1 défi."
      : c < CONSEIL_DEFIS[n] ? `Conseillé : au moins ${CONSEIL_DEFIS[n]} défis (tu en as ${c}), sinon les mêmes reviendront souvent.`
        : `✔ ${c} défis : c'est assez.`));
  const blocs = defis.map((d, i) => editeurDefi(n, d, i));
  return el("div", { class: "colonne" }, conseil, blocs,
    el("button", { class: "gros", onclick: () => changer(() => { defis.push({ titre: "", description: "", conditions: [] }); dessiner(); }) },
      `+ Ajouter un défi ${NOMS_NIVEAUX[n]}`));
}

function editeurDefi(n, d, i) {
  const defis = L.defis[n];
  const deplacer = (delta) => changer(() => {
    const j = i + delta;
    if (j < 0 || j >= defis.length) return;
    [defis[i], defis[j]] = [defis[j], defis[i]];
    dessiner();
  });
  return el("div", { class: "defi-edit" },
    el("div", { class: "champs" },
      el("input", { placeholder: `Titre du défi ${i + 1}`, value: d.titre, oninput: (e) => changer(() => (d.titre = e.target.value)) }),
      el("textarea", { rows: 2, placeholder: "Description : ce qu'il faut faire.", oninput: (e) => changer(() => (d.description = e.target.value)) }, d.description),
      el("textarea", { rows: 2, placeholder: "Conditions / règles : une par ligne.", oninput: (e) => changer(() => (d.conditions = e.target.value.split("\n"))) }, d.conditions.join("\n"))),
    el("div", { class: "actions" },
      el("button", { title: "Monter", onclick: () => deplacer(-1) }, "↑"),
      el("button", { title: "Descendre", onclick: () => deplacer(1) }, "↓"),
      el("button", { title: "Dupliquer", onclick: () => changer(() => { defis.splice(i + 1, 0, JSON.parse(JSON.stringify(d))); dessiner(); }) }, "⧉"),
      el("button", { class: "ko", title: "Supprimer", onclick: () => {
        if (estVide(d) || confirm(`Supprimer le défi « ${d.titre || i + 1} » ?`)) changer(() => { defis.splice(i, 1); dessiner(); });
      } }, "✖")));
}

function ongletTextes(genre) {
  const malus = genre === "malus";
  return el("div", { class: "colonne" },
    el("div", { class: "conseil" },
      malus
        ? "Malus : contraintes EN JEU ajoutées au prochain défi de l'adversaire quand on mange une de ses pièces (ou quand on abandonne un défi). Le niveau correspond à la pièce mangée : plus elle est forte, plus le malus est dur."
        : "Aides : coups de pouce EN JEU pour le prochain défi, gagnés quand on mange une pièce (mode bonus). Le niveau correspond à la pièce mangée.",
      el("div", { class: "petit" }, `Conseillé : ${CONSEIL_TEXTES} par niveau. Un par ligne.`),
      el("label", { class: "petit" },
        el("input", { type: "checkbox", checked: L.generiques,
          onchange: (e) => changer(() => { L.generiques = e.target.checked; dessiner(); }) }),
        " Ajouter aussi les malus et aides génériques du site (quantités, carte, base, coffres…). Décoche pour les jeux où ils n'ont pas de sens (jeux à missions).")),
    NIVEAUX_TEXTES.map((n) => el("div", { class: "champ" },
      el("label", {}, `Niveau ${n} (on mange un(e) ${NOM_TEXTE_NIVEAU[n]}) — ${compteTextes(genre, n)}/${CONSEIL_TEXTES}`),
      el("textarea", { rows: 4, oninput: (e) => changer(() => (L[genre][n] = e.target.value.split("\n"))), onchange: () => dessiner() },
        L[genre][n].join("\n")))));
}

function ongletResume() {
  const lignes = [0, 1, 2, 3, 4].map((n) => {
    const c = compte(n);
    return el("div", {}, el("b", {}, `Niv. ${n} — ${NOMS_NIVEAUX[n]}`), el("br"),
      el("span", { class: c === 0 ? "rouge" : c < CONSEIL_DEFIS[n] ? "" : "vert" }, `${c} défi(s) / ${CONSEIL_DEFIS[n]} conseillés`));
  });
  const textes = ["malus", "aides"].map((g) => el("div", {}, el("b", {}, g === "malus" ? "Malus" : "Aides"), el("br"),
    NIVEAUX_TEXTES.map((n) => `niv.${n} : ${compteTextes(g, n)}`).join(" · ")));
  const ok = [0, 1, 2, 3, 4].every((n) => compte(n) > 0) && L.nom.trim() && L.jeu.trim();
  return el("div", { class: "colonne" },
    el("div", { class: "resume" }, lignes, textes),
    el("div", { class: `conseil ${ok ? "ok" : ""}` }, ok
      ? "✔ La liste est utilisable. Télécharge-la, puis charge-la au lancement d'une partie (« Charger mon fichier de liste… »)."
      : "Pour être utilisable, la liste doit avoir un nom, un jeu et au moins un défi par niveau."));
}

// ==================================================================== démarrage
try {
  const b = JSON.parse(localStorage.getItem(CLE_BROUILLON));
  L = b ? normaliser(b) : vide();
} catch { L = vide(); }
let modeDepart = "liste";
try {
  if (new URLSearchParams(location.search).has("grille")) modeDepart = "grille";
  else if (localStorage.getItem(CLE_MODE) === "grille") modeDepart = "grille";
} catch { /* ignoré */ }
basculer(modeDepart);
