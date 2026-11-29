// Éditeur de grilles (Pyramide, Colonnes, Bingo) : même format que editeur.py (prototype Python).
// Une case = titre, jeu, description, règles. (Pas de bonus : les grilles n'en ont pas.)
import { el, telecharger, choisirJSON, chargerDonnee, toast, nomFichier, GRILLES_DEMO } from "./commun.js";
import { Grille, TYPES_GRILLE, MODES_GRILLE, caseVide, verifierGrille } from "./grille.js";
import { dessinerCases } from "./vue_grille.js";

const CLE_BROUILLON = "chestquest_brouillon_grille";
const AIDE_TYPE = {
  pyramide: "Pyramide : base de N cases, puis N-1… jusqu'au sommet ⚑. Valider une case révèle ses voisines de gauche et de droite et les 2 cases au-dessus. N défis minimum.",
  colonnes: "Colonnes : grille rectangulaire, la ligne du haut = défis finaux ⚑. Valider une case révèle ses voisines de gauche et de droite et celle au-dessus. Hauteur = nombre minimum de défis.",
  bingo: "Bingo : toutes les cases sont jouables dès le départ. L'objectif (X lignes ou carton plein) se choisit au lancement de la partie. Une même run peut valider plusieurs cases.",
};

let racine;
let barre;      // () => élément de bascule échecs / grille
let G;          // la grille en cours (Grille)
let selection;
let zone;       // conteneur des cases

function sauver() {
  try { localStorage.setItem(CLE_BROUILLON, JSON.stringify(G.versDict())); } catch { /* quota */ }
}

/** Démarre l'éditeur de grilles dans `r`. data = grille à ouvrir (sinon le brouillon). */
export function demarrerGrille(r, barreBascule, data = null) {
  racine = r;
  barre = barreBascule;
  if (data) G = new Grille(verifierGrille(data));
  else {
    try {
      const b = JSON.parse(localStorage.getItem(CLE_BROUILLON));
      G = b ? new Grille(b) : nouvelle("pyramide");
    } catch { G = nouvelle("pyramide"); }
  }
  if (data) sauver();
  selection = G.ids()[0];
  dessiner();
}

function nouvelle(type) {
  const d = { type, nom: "", mode: "chemin" };
  if (type === "pyramide") d.base = 6;
  else if (type === "colonnes") Object.assign(d, { nb_colonnes: 5, hauteur: 5 });
  else d.taille = 5;
  return new Grille(d);
}

function telechargerGrille() {
  if (!G.nom.trim()) return toast("Donne un nom à la grille.", "erreur");
  const vides = G.casesSansTitre();
  if (vides.length && !confirm(`${vides.length} case(s) sans titre : ${vides.slice(0, 12).join(", ")}${vides.length > 12 ? "…" : ""}\n\nTélécharger quand même ?`)) return;
  telecharger(`${nomFichier(G.nom)}.json`, G.versDict());
}

/** Change le type ou la taille, après confirmation si des cases remplies seraient perdues. */
function redimensionner(tailles) {
  const perdues = G.casesPerduesSi(tailles);
  if (perdues && !confirm(`${perdues} case(s) remplie(s) seront perdues. Continuer ?`)) return dessiner();
  G.redimensionner(tailles);
  if (!G.defis[selection]) selection = G.ids()[0];
  sauver();
  dessiner();
}

// ==================================================================== affichage
function dessiner() {
  const choixDemo = el("select", { onchange: async (e) => {
    const f = e.target.value;
    e.target.value = "";
    if (!f || !confirm("Partir de cette démo ? (le brouillon actuel sera remplacé)")) return;
    try {
      G = new Grille(await chargerDonnee(f));
      G.nom = `Copie de ${G.nom}`;
      selection = G.ids()[0]; sauver(); dessiner();
    } catch (err) { toast(err.message, "erreur"); }
  } }, el("option", { value: "" }, "Partir d'une démo…"), GRILLES_DEMO.map((d) => el("option", { value: d.fichier }, d.nom)));
  const choixNouvelle = el("select", { onchange: (e) => {
    const t = e.target.value;
    e.target.value = "";
    if (!t || !confirm(`Commencer une nouvelle grille ${TYPES_GRILLE[t]} vide ? (le brouillon actuel sera remplacé)`)) return;
    G = nouvelle(t); selection = G.ids()[0]; sauver(); dessiner();
  } }, el("option", { value: "" }, "📄 Nouvelle grille…"), Object.entries(TYPES_GRILLE).map(([k, v]) => el("option", { value: k }, v)));

  const outils = el("div", { class: "outils rangee" },
    choixNouvelle,
    el("button", { onclick: async () => {
      try {
        const data = await choisirJSON();
        if (!data) return;
        G = new Grille(verifierGrille(data)); selection = G.ids()[0]; sauver(); dessiner();
        toast(`Grille « ${G.nom} » ouverte.`);
      } catch (e) { toast(e.message, "erreur"); }
    } }, "📂 Ouvrir un fichier…"),
    choixDemo,
    el("span", { style: "flex:1" }),
    el("span", { class: "gris petit" }, "Brouillon enregistré automatiquement dans ce navigateur."),
    el("button", { class: "gros", onclick: telechargerGrille }, "💾 Télécharger la grille"));

  const nombre = (libelle, cle, min, max) => el("div", { class: "champ" }, el("label", {}, libelle),
    el("input", { type: "number", min, max, value: G[cle], style: "width:80px", onchange: (e) => redimensionner({ [cle]: e.target.value }) }));
  const tailles = G.estBingo ? [nombre("Taille (N × N)", "taille", 2, 12)]
    : G.estColonnes ? [nombre("Colonnes", "nb_colonnes", 1, 20), nombre("Hauteur", "hauteur", 1, 20)]
      : [nombre("Base (cases en bas)", "base", 1, 20)];

  const entete = el("div", { class: "resume" },
    champ("Nom de la grille", G.nom, (v) => (G.nom = v)),
    champ("Description (optionnelle)", G.description, (v) => (G.description = v)),
    el("div", { class: "champ" }, el("label", {}, "Type"),
      el("select", { onchange: (e) => redimensionner({ type: e.target.value }) },
        Object.entries(TYPES_GRILLE).map(([k, v]) => el("option", { value: k, selected: k === G.type }, v)))),
    !G.estBingo && el("div", { class: "champ" }, el("label", {}, "Mode par défaut (modifiable au lancement)"),
      el("select", { onchange: (e) => { G.mode = e.target.value; sauver(); } },
        Object.entries(MODES_GRILLE).map(([k, v]) => el("option", { value: k, selected: k === G.mode }, v.split(":")[0])))),
    ...tailles);

  zone = el("div", {});
  const vides = G.casesSansTitre().length;
  racine.replaceChildren(
    el("h1", {}, "Éditeur de grilles"),
    barre(),
    el("p", { class: "gris" }, AIDE_TYPE[G.type], " Chaque défi est fait pour environ 1 h (la mise en place ne compte pas). Précise ce qui compte comme réussi et à partir de quand la contrainte commence."),
    outils, entete,
    el("p", { class: vides ? "gris petit" : "vert petit" }, `${G.resume()} · ${Object.keys(G.defis).length} cases${vides ? ` · ${vides} sans titre` : " · ✔ toutes les cases ont un titre"}`),
    el("div", { class: "editeur-grille" },
      el("div", { class: "defilement-grille" }, zone),
      el("aside", { class: "panneau" }, panneauCase())));
  dessinerZone();
}

function dessinerZone() {
  dessinerCases(zone, G, {
    etat: (id) => (caseVide(G.defis[id]) ? "normal vide-edit" : "normal"),
    selection,
    clic: (id) => { selection = id; dessiner(); },
  });
}

function champ(libelle, valeur, maj) {
  return el("div", { class: "champ" }, el("label", {}, libelle),
    el("input", { value: valeur, oninput: (e) => { maj(e.target.value); sauver(); } }));
}

function panneauCase() {
  const d = G.defis[selection];
  if (!d) return el("p", { class: "gris" }, "Clique une case pour la remplir.");
  const ids = G.ids();
  const i = ids.indexOf(selection);
  const aller = (delta) => { selection = ids[(i + delta + ids.length) % ids.length]; dessiner(); };
  const changer = (fn) => (e) => { fn(e.target.value); sauver(); dessinerZone(); };
  const jeux = el("datalist", { id: "jeux-grille" }, G.jeux().map((j) => el("option", { value: j })));
  return el("div", { class: "colonne" },
    el("h2", {}, `Case ${selection}`, " ", el("span", { class: "gris petit" }, `ligne ${d.ligne + 1}, colonne ${d.col + 1}`)),
    G.estSommet(selection) && el("div", { class: "vert gras" }, "⚑ DÉFI FINAL : le réussir termine la grille."),
    el("div", { class: "champ" }, el("label", {}, "Titre (court, affiché dans la case)"),
      el("input", { value: d.titre, maxlength: 60, oninput: changer((v) => (d.titre = v)) })),
    el("div", { class: "champ" }, el("label", {}, "Jeu"),
      el("input", { value: d.jeu, list: "jeux-grille", oninput: changer((v) => (d.jeu = v)) }), jeux),
    el("div", { class: "champ" }, el("label", {}, "Description : l'objectif, ce qui compte comme réussi"),
      el("textarea", { rows: 4, oninput: changer((v) => (d.description = v)) }, d.description)),
    el("div", { class: "champ" }, el("label", {}, "Règles : une par ligne, avec le moment où la contrainte commence"),
      el("textarea", { rows: 5, oninput: changer((v) => (d.conditions = v.split("\n"))) }, d.conditions.join("\n"))),
    el("div", { class: "rangee" },
      el("button", { onclick: () => aller(-1) }, "← Précédente"),
      el("button", { onclick: () => aller(1) }, "Suivante →"),
      el("span", { style: "flex:1" }),
      el("button", { class: "ko", onclick: () => {
        if (caseVide(d) || confirm("Vider cette case ?")) {
          Object.assign(d, { titre: "", jeu: "", description: "", conditions: [] });
          sauver(); dessiner();
        }
      } }, "Vider")));
}
