// Grilles de défis (Pyramide, Colonnes, Bingo) : port de arbre.py (prototype Python)
// + parties à plusieurs (équipes, course, lockout). Pas de malus ni de bonus ici : c'est
// seulement pour les échecs.
//
// Une case = (col, ligne), ligne 0 = en bas. Même format de fichier que le Python
// (format "defi_en_arbre", version 3) : les grilles s'échangent entre les deux.
//
// PYRAMIDE (base N) : la ligne l a N - l cases, jusqu'à 1 au sommet.
//   Valider (c, l) révèle (c-1, l), (c+1, l), (c-1, l+1) et (c, l+1).
// COLONNES (nb_colonnes x hauteur) : valider (c, l) révèle (c-1, l), (c+1, l) et (c, l+1).
// La ligne du bas est visible dès le départ ; un défi de la ligne du haut (⚑) termine la grille.
// BINGO (taille x taille) : tout est visible et jouable ; on gagne en faisant X lignes ou carton plein.
import { Refus } from "./moteur.js";

export { Refus };
export const FORMAT_GRILLE = "defi_en_arbre";
export const FORMAT_PARTIE_GRILLE = "chestquest_partie_grille";
export const TYPES_GRILLE = { pyramide: "Pyramide", colonnes: "Colonnes", bingo: "Bingo" };
export const MODES_GRILLE = {
  chemin: "Chemin : seules les cases autour du DERNIER défi validé sont jouables",
  libre: "Libre : toutes les cases révélées restent jouables",
};
export const OBJECTIFS_BINGO = { lignes: "X ligne(s)", carton: "Carton plein" };
export const MAX_JOUEURS = 4;
export const EQUIPES = [
  { id: "1", nom: "Rouge", couleur: "#c4453a" },
  { id: "2", nom: "Bleue", couleur: "#3a74d4" },
  { id: "3", nom: "Verte", couleur: "#2f9a57" },
  { id: "4", nom: "Violette", couleur: "#9450c4" },
];
export const infoEquipe = (id) => EQUIPES.find((e) => e.id === id) || EQUIPES[0];

export const idCase = (col, ligne) => `L${ligne + 1}C${col + 1}`;
const entier = (v, defaut, min, max) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : defaut;
};
const texte = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const lignesTexte = (v) => (Array.isArray(v) ? v.map(texte) : []);
export const caseVide = (d) => !(d.titre.trim() || d.jeu.trim() || d.description.trim() || d.conditions.some((c) => c.trim()));

function nouvelleCase(col, ligne, d = {}) {
  // Le champ "bonus" des anciennes grilles est volontairement ignoré.
  return { col, ligne, titre: texte(d.titre), jeu: texte(d.jeu), description: texte(d.description), conditions: lignesTexte(d.conditions) };
}

// ======================================================================= Grille
export class Grille {
  constructor(data = {}) {
    this.type = TYPES_GRILLE[data.type] ? data.type : "pyramide";
    this.nom = texte(data.nom ?? "Nouvelle grille");
    this.description = texte(data.description);
    this.mode = MODES_GRILLE[data.mode] ? data.mode : "chemin";
    this.base = entier(data.base, 6, 1, 20);
    this.nb_colonnes = entier(data.nb_colonnes, 5, 1, 20);
    this.hauteur = entier(data.hauteur, 5, 1, 20);
    this.taille = entier(data.taille, 5, 2, 12);
    this.defis = {};
    this.redimensionner();
    for (const d of Array.isArray(data.defis) ? data.defis : []) {
      const c = Number.parseInt(d?.col, 10), l = Number.parseInt(d?.ligne, 10);
      if (!Number.isFinite(c) || !Number.isFinite(l)) continue;
      const id = idCase(c, l);
      if (this.defis[id]) this.defis[id] = nouvelleCase(c, l, d);
    }
  }

  get estBingo() { return this.type === "bingo"; }
  get estColonnes() { return this.type === "colonnes"; }
  get estRectangle() { return this.type !== "pyramide"; }

  get nbLignes() {
    if (this.estBingo) return this.taille;
    return this.estColonnes ? this.hauteur : this.base;
  }

  largeur(ligne) {
    if (ligne < 0 || ligne >= this.nbLignes) return 0;
    if (this.estBingo) return this.taille;
    return this.estColonnes ? this.nb_colonnes : this.base - ligne;
  }

  existe(col, ligne) { return col >= 0 && col < this.largeur(ligne); }

  /** Crée les cases manquantes et retire celles hors de la grille (le contenu est gardé par position). */
  redimensionner(tailles = {}) {
    if (tailles.type && TYPES_GRILLE[tailles.type]) this.type = tailles.type;
    if (tailles.base !== undefined) this.base = entier(tailles.base, this.base, 1, 20);
    if (tailles.nb_colonnes !== undefined) this.nb_colonnes = entier(tailles.nb_colonnes, this.nb_colonnes, 1, 20);
    if (tailles.hauteur !== undefined) this.hauteur = entier(tailles.hauteur, this.hauteur, 1, 20);
    if (tailles.taille !== undefined) this.taille = entier(tailles.taille, this.taille, 2, 12);
    const anciens = this.defis;
    this.defis = {};
    for (let l = 0; l < this.nbLignes; l++) {
      for (let c = 0; c < this.largeur(l); c++) {
        const id = idCase(c, l);
        this.defis[id] = anciens[id] || nouvelleCase(c, l);
      }
    }
  }

  /** Nombre de cases NON vides perdues si on passait à ces tailles. */
  casesPerduesSi(tailles) {
    const test = new Grille({ ...this.versDict(), ...tailles, defis: [] });
    return Object.entries(this.defis).filter(([id, d]) => !test.defis[id] && !caseVide(d)).length;
  }

  /** Du bas vers le haut, de gauche à droite. */
  ids() {
    return Object.keys(this.defis).sort((a, b) => this.defis[a].ligne - this.defis[b].ligne || this.defis[a].col - this.defis[b].col);
  }

  _ids(positions) { return positions.filter(([c, l]) => this.existe(c, l)).map(([c, l]) => idCase(c, l)); }

  /** Cases révélées quand `id` est validé. */
  suivants(id) {
    if (this.estBingo) return [];
    const { col: c, ligne: l } = this.defis[id];
    const pos = [[c - 1, l], [c + 1, l]];
    pos.push(...(this.estColonnes ? [[c, l + 1]] : [[c - 1, l + 1], [c, l + 1]]));
    return this._ids(pos);
  }

  /** Cases qui révèlent `id` quand elles sont validées. */
  precedents(id) {
    if (this.estBingo) return [];
    const { col: c, ligne: l } = this.defis[id];
    const pos = [[c - 1, l], [c + 1, l]];
    pos.push(...(this.estColonnes ? [[c, l - 1]] : [[c, l - 1], [c + 1, l - 1]]));
    return this._ids(pos);
  }

  estBase(id) { return this.estBingo || this.defis[id].ligne === 0; }
  estSommet(id) { return !this.estBingo && this.defis[id].ligne === this.nbLignes - 1; }

  /** Lignes gagnantes du bingo : rangées, colonnes et les 2 diagonales. */
  lignesBingo() {
    const n = this.taille;
    const k = [...Array(n).keys()];
    return [
      ...k.map((l) => k.map((c) => idCase(c, l))),
      ...k.map((c) => k.map((l) => idCase(c, l))),
      k.map((i) => idCase(i, i)),
      k.map((i) => idCase(i, n - 1 - i)),
    ];
  }

  lignesCompletes(valides) { return this.lignesBingo().filter((l) => l.every((i) => valides.has(i))); }

  /** Deux grilles de même signature ont le même type et la même taille. */
  signature() {
    if (this.estBingo) return `bingo:${this.taille}`;
    return this.estColonnes ? `colonnes:${this.nb_colonnes}x${this.hauteur}` : `pyramide:${this.base}`;
  }

  texteTaille() {
    if (this.estBingo) return `${this.taille}×${this.taille}`;
    return this.estColonnes ? `${this.nb_colonnes} colonnes × ${this.hauteur} de haut` : `base de ${this.base}`;
  }

  /** "Pyramide base de 6 (6 défis minimum)" */
  resume() {
    const min = this.estBingo ? "" : ` (${this.nbLignes} défi${this.nbLignes > 1 ? "s" : ""} minimum)`;
    return `${TYPES_GRILLE[this.type]} ${this.texteTaille()}${min}`;
  }

  jeux() {
    return [...new Set(Object.values(this.defis).map((d) => d.jeu.trim()).filter(Boolean))];
  }

  casesSansTitre() { return this.ids().filter((id) => !this.defis[id].titre.trim()); }

  versDict() {
    const d = { format: FORMAT_GRILLE, version: 3, type: this.type, nom: this.nom, description: this.description, mode: this.mode };
    if (this.estBingo) d.taille = this.taille;
    else if (this.estColonnes) Object.assign(d, { nb_colonnes: this.nb_colonnes, hauteur: this.hauteur });
    else d.base = this.base;
    d.defis = this.ids().map((id) => {
      const x = this.defis[id];
      return { col: x.col, ligne: x.ligne, titre: x.titre, jeu: x.jeu, description: x.description, conditions: [...x.conditions] };
    });
    return d;
  }
}

/** Vérifie un fichier de grille et renvoie sa version propre (dict). */
export function verifierGrille(data) {
  if (!data || data.format !== FORMAT_GRILLE || !TYPES_GRILLE[data.type]) {
    throw new Refus("Ce fichier n'est pas une grille de défis (Pyramide, Colonnes ou Bingo).");
  }
  return new Grille(data).versDict();
}

// ======================================================================= Partie
const maintenant = () => {
  const d = new Date();
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
};

/**
 * Une partie de grille : 1 à 4 équipes, chacune avec sa progression.
 * - Course : chaque équipe a sa grille (la même pour tous si `commune`), la première qui finit gagne.
 * - Lockout (bingo, grille commune, 2 équipes ou plus) : une case prise est bloquée pour les autres.
 * Les joueurs ({id: {nom, equipe}}) sont redonnés à chaque lancement : les identifiants
 * de connexion changent d'un salon à l'autre.
 */
export class PartieGrille {
  /**
   * opts : { grilles: {idEquipe: dict}, equipes: [{id, joueurs: [idJoueur]}], joueurs: {id: {nom, equipe}},
   *          commune, lockout, objectif, lignes_requises, mode }
   */
  constructor(opts) {
    const equipes = (opts.equipes || []).filter((e) => opts.grilles?.[e.id]);
    if (!equipes.length) throw new Refus("Il faut au moins une équipe avec une grille.");
    this.equipes = equipes.map((e) => ({ id: e.id, joueurs: [...(e.joueurs || [])] }));
    this.grilles = {};
    for (const e of this.equipes) this.grilles[e.id] = verifierGrille(opts.grilles[e.id]);
    this._cache = {};
    const g = this.grille(this.equipes[0].id);
    const sig = g.signature();
    for (const e of this.equipes) {
      if (this.grille(e.id).signature() !== sig) throw new Refus(`Les grilles doivent avoir le même type et la même taille (${g.resume()}).`);
    }
    this.type = g.type;
    this.commune = !!opts.commune;
    this.mode = MODES_GRILLE[opts.mode] ? opts.mode : g.mode;
    this.lockout = !!opts.lockout && g.estBingo && this.commune && this.equipes.length > 1;
    this.objectif = g.estBingo ? (opts.objectif === "carton" && !this.lockout ? "carton" : "lignes") : null;
    this.lignes_requises = g.estBingo ? entier(opts.lignes_requises, 1, 1, g.lignesBingo().length) : null;
    this.joueurs = {};
    for (const [id, j] of Object.entries(opts.joueurs || {})) this.joueurs[id] = { nom: texte(j.nom), equipe: texte(j.equipe) };
    this.historique = Object.fromEntries(this.equipes.map((e) => [e.id, []]));
    this.gagnant = null;   // null ou [idEquipe…] (plusieurs = égalité)
    this.fin = null;       // "objectif" | "bloque" | "manuel"
    this.debut = maintenant();
  }

  // -------------------------------------------------------------- sauvegarde
  versDict() {
    return {
      format: FORMAT_PARTIE_GRILLE, version: 1, type: this.type, commune: this.commune, lockout: this.lockout,
      mode: this.mode, objectif: this.objectif, lignes_requises: this.lignes_requises,
      equipes: this.equipes.map((e) => ({ id: e.id, joueurs: [...e.joueurs] })),
      joueurs: JSON.parse(JSON.stringify(this.joueurs)),
      grilles: JSON.parse(JSON.stringify(this.grilles)),
      historique: JSON.parse(JSON.stringify(this.historique)),
      gagnant: this.gagnant ? [...this.gagnant] : null, fin: this.fin, debut: this.debut,
    };
  }

  static depuisDict(d) {
    if (!d || d.format !== FORMAT_PARTIE_GRILLE) throw new Refus("Ce fichier n'est pas une sauvegarde de grille ChestQuest.");
    const p = new PartieGrille({
      grilles: d.grilles, equipes: d.equipes, joueurs: d.joueurs, commune: d.commune,
      lockout: d.lockout, objectif: d.objectif, lignes_requises: d.lignes_requises, mode: d.mode,
    });
    for (const e of p.equipes) {
      const g = p.grille(e.id);
      p.historique[e.id] = (d.historique?.[e.id] || [])
        .filter((h) => h && g.defis[h.id])
        .map((h) => ({ id: h.id, joueur: texte(h.joueur), date: texte(h.date) }));
    }
    p.gagnant = Array.isArray(d.gagnant) ? d.gagnant.filter((x) => p.historique[x]) : null;
    if (p.gagnant && !p.gagnant.length) p.gagnant = null;
    p.fin = p.gagnant ? texte(d.fin) || "objectif" : null;
    p.debut = texte(d.debut) || p.debut;
    return p;
  }

  /** Remplace les joueurs (nouveau salon) : {id: {nom, equipe}}. */
  placerJoueurs(joueurs) {
    this.joueurs = {};
    for (const e of this.equipes) e.joueurs = [];
    for (const [id, j] of Object.entries(joueurs)) {
      const e = this.equipes.find((x) => x.id === j.equipe);
      if (!e) continue;
      this.joueurs[id] = { nom: texte(j.nom), equipe: e.id };
      e.joueurs.push(id);
    }
  }

  // -------------------------------------------------------------- lecture
  grille(e) { return (this._cache[e] ??= new Grille(this.grilles[e])); }
  get seul() { return this.equipes.length === 1; }
  get estBingo() { return this.type === "bingo"; }
  equipeDe(idJoueur) { return this.joueurs[idJoueur]?.equipe ?? null; }
  nomJoueur(idJoueur) { return this.joueurs[idJoueur]?.nom || "?"; }
  membres(e) { return this.equipes.find((x) => x.id === e)?.joueurs.map((j) => this.nomJoueur(j)) || []; }
  valides(e) { return new Set((this.historique[e] || []).map((h) => h.id)); }
  dernier(e) { const h = this.historique[e] || []; return h.length ? h[h.length - 1].id : null; }

  /** Lockout : équipe qui a pris la case `id` (ou null). */
  proprietaire(id) {
    if (!this.lockout) return null;
    for (const e of this.equipes) if (this.historique[e.id].some((h) => h.id === id)) return e.id;
    return null;
  }

  visible(e, id) {
    const g = this.grille(e);
    const v = this.valides(e);
    if (g.estBase(id) || v.has(id)) return true;
    return g.precedents(id).some((x) => v.has(x));
  }

  disponible(e, id) {
    const g = this.grille(e);
    if (!g.defis[id] || this.valides(e).has(id)) return false;
    if (g.estBingo) return !this.proprietaire(id);
    if (this.mode === "chemin") {
      const der = this.dernier(e);
      return der === null ? g.estBase(id) : g.suivants(der).includes(id);
    }
    return this.visible(e, id);
  }

  /** "valide" | "pris" (lockout, autre équipe) | "disponible" | "verrouille" | "cache" */
  etat(e, id) {
    if (this.valides(e).has(id)) return "valide";
    if (this.proprietaire(id)) return "pris";
    if (!this.visible(e, id)) return "cache";
    return this.disponible(e, id) ? "disponible" : "verrouille";
  }

  lignesDe(e) {
    const g = this.grille(e);
    return g.estBingo ? g.lignesCompletes(this.valides(e)).length : 0;
  }

  /** Avancement affichable d'une équipe (sans dire quels défis). */
  avancement(e) {
    const g = this.grille(e);
    const n = this.historique[e].length;
    const nb = `${n} défi${n > 1 ? "s" : ""}`;
    if (g.estBingo) {
      const l = this.lignesDe(e);
      const but = this.objectif === "carton" ? `${n}/${Object.keys(g.defis).length} cases` : `${l}/${this.lignes_requises} ligne${this.lignes_requises > 1 ? "s" : ""}`;
      return `${nb} · ${but}`;
    }
    const haut = Math.max(0, ...this.historique[e].map((h) => g.defis[h.id].ligne + 1));
    return `${nb} · ligne ${haut}/${g.nbLignes}`;
  }

  texteObjectif() {
    if (!this.estBingo) return "un défi ⚑ du haut";
    if (this.objectif === "carton") return "carton plein";
    return `${this.lignes_requises} ligne${this.lignes_requises > 1 ? "s" : ""}`;
  }

  /** Lockout : nombre de lignes encore possibles pour l'équipe e (aucune case à une autre équipe). */
  lignesPossibles(e) {
    const g = this.grille(e);
    return g.lignesBingo().filter((l) => l.every((id) => { const p = this.proprietaire(id); return !p || p === e; })).length;
  }

  // -------------------------------------------------------------- actions
  _equipeActive(idJoueur) {
    const e = this.equipeDe(idJoueur);
    if (!e || !this.historique[e]) throw new Refus("Tu regardes la partie : tu n'es dans aucune équipe.");
    return e;
  }

  valider(idJoueur, id) {
    if (this.gagnant) throw new Refus("La partie est finie.");
    const e = this._equipeActive(idJoueur);
    const g = this.grille(e);
    if (!g.defis[id]) throw new Refus("Case inconnue.");
    if (this.valides(e).has(id)) throw new Refus("Ce défi est déjà validé.");
    const p = this.proprietaire(id);
    if (p) throw new Refus(`Trop tard : l'équipe ${infoEquipe(p).nom} a déjà pris cette case.`);
    if (!this.disponible(e, id)) throw new Refus("Ce défi n'est pas jouable pour l'instant.");
    this.historique[e].push({ id, joueur: this.nomJoueur(idJoueur), date: maintenant() });
    this.verifierFin(e);
  }

  /** Bingo : décocher `id`. Pyramide / Colonnes : annuler la dernière validation. */
  annuler(idJoueur, id = null) {
    if (this.gagnant && !this.seul) throw new Refus("La partie est finie.");
    const e = this._equipeActive(idJoueur);
    const h = this.historique[e];
    if (!h.length) throw new Refus("Rien à annuler.");
    if (this.estBingo && id) {
      const i = h.findIndex((x) => x.id === id);
      if (i < 0) throw new Refus("Cette case n'est pas cochée par ton équipe.");
      h.splice(i, 1);
    } else {
      if (id && h[h.length - 1].id !== id) throw new Refus("On ne peut annuler que la dernière validation.");
      h.pop();
    }
    this.gagnant = null;
    this.fin = null;
    if (this.seul) this.verifierFin(e);
  }

  /** Fin à la main (partie à plusieurs qui s'éternise) : le plus de défis réussis gagne. */
  terminer() {
    if (this.gagnant) throw new Refus("La partie est déjà finie.");
    this._finAuxPoints("manuel");
  }

  recommencer() {
    for (const e of this.equipes) this.historique[e.id] = [];
    this.gagnant = null;
    this.fin = null;
  }

  _finAuxPoints(raison) {
    const max = Math.max(...this.equipes.map((e) => this.historique[e.id].length));
    this.gagnant = this.equipes.filter((e) => this.historique[e.id].length === max).map((e) => e.id);
    this.fin = raison;
  }

  verifierFin(e) {
    const g = this.grille(e);
    const v = this.valides(e);
    let gagne;
    if (!g.estBingo) gagne = [...v].some((id) => g.estSommet(id));
    else if (this.objectif === "carton") gagne = v.size === Object.keys(g.defis).length;
    else gagne = g.lignesCompletes(v).length >= this.lignes_requises;
    if (gagne) {
      this.gagnant = [e];
      this.fin = "objectif";
      return;
    }
    // Lockout : si plus aucune équipe ne peut faire ses lignes, le plus de cases gagne.
    if (this.lockout && this.equipes.every((x) => this.lignesPossibles(x.id) < this.lignes_requises)) {
      this._finAuxPoints("bloque");
    }
  }

  /** "Victoire de l'équipe Rouge (Trijeux)", "Égalité entre …" */
  texteGagnant() {
    if (!this.gagnant) return "";
    const nom = (e) => `${infoEquipe(e).nom}${this.membres(e).length ? ` (${this.membres(e).join(", ")})` : ""}`;
    if (this.seul) return "Grille terminée !";
    if (this.gagnant.length > 1) return `Égalité entre les équipes ${this.gagnant.map(nom).join(" et ")}`;
    return `Victoire de l'équipe ${nom(this.gagnant[0])}`;
  }
}

/** Actions qu'un joueur peut demander (l'hôte les exécute). `terminer` est réservé à l'hôte. */
export const ACTIONS_GRILLE = {
  valider: (p, joueur, id) => p.valider(joueur, String(id)),
  annuler: (p, joueur, id) => p.annuler(joueur, id == null ? null : String(id)),
};
