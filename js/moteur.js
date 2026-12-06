// ChestQuest : les règles du jeu, sans interface.
// Même format de données que le prototype Python (les sauvegardes sont compatibles).

export const TYPES = ["roi", "dame", "tour", "fou", "cavalier", "pion"];
export const NOMS = { roi: "Roi", dame: "Dame", tour: "Tour", fou: "Fou", cavalier: "Cavalier", pion: "Pion" };
export const NIVEAU = { roi: 0, pion: 1, cavalier: 2, fou: 2, tour: 3, dame: 4 };
export const SYMBOLES = { roi: "♚", dame: "♛", tour: "♜", fou: "♝", cavalier: "♞", pion: "♟" };
export const COULEURS = { b: "Blancs", n: "Noirs" };
export const PROMOTIONS = ["dame", "tour", "fou", "cavalier"];
export const NOMS_NIVEAUX = ["Roi", "Pion", "Cavalier / Fou", "Tour", "Dame"];

// Tirage quand une pièce est mangée (même tirage pour le malus et pour le bonus).
const CHANCES_BASE = { contrainte: 70, gel: 15, plus_dur: 15 };
const CHANCES_DAME = { contrainte: 40, gel: 30, plus_dur: 30 };
const BONUS_DE = { contrainte: "aide", gel: "gratuit", plus_dur: "plus_facile" };
const RANG_PLUS_DUR = 5, RANG_PLUS_FACILE = 5, RANG_GRATUIT = 6;
/** Série : après N coups d'affilée avec ce type de pièce, ses défis suivants sont plus durs (0 = jamais). */
export const SEUIL_SERIE = { roi: 0, pion: 3, cavalier: 2, fou: 2, tour: 2, dame: 2 };

export const FORMAT_LISTE = "chestquest_defis";
export const FORMAT_GENERIQUES = "chestquest_generiques";
export const FORMAT_SAUVEGARDE = "chestquest_sauvegarde";

export class Refus extends Error {}

export const autre = (c) => (c === "b" ? "n" : "b");
export const nomCase = (r, c) => "abcdefgh"[c] + (8 - r);
export const dans = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const copie = (o) => JSON.parse(JSON.stringify(o));
const hasard = (liste) => liste[Math.floor(Math.random() * liste.length)];

function melanger(t) {
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

function tirage(chances) {
  const total = Object.values(chances).reduce((a, b) => a + b, 0);
  let x = Math.random() * total;
  for (const [k, v] of Object.entries(chances)) {
    if ((x -= v) < 0) return k;
  }
  return Object.keys(chances)[0];
}

/** Vérifie une liste de défis (lève une Error avec un message lisible). */
export function verifierListe(data) {
  if (!data || data.format !== FORMAT_LISTE) throw new Error("Ce fichier n'est pas une liste de défis ChestQuest.");
  for (let n = 0; n < 5; n++) {
    if (!data.defis?.[String(n)]?.length) throw new Error(`La liste n'a aucun défi de niveau ${n} (${NOMS_NIVEAUX[n]}).`);
  }
  return data;
}

export function plateauInitial() {
  const p = Array.from({ length: 8 }, () => Array(8).fill(null));
  const fond = ["tour", "cavalier", "fou", "dame", "roi", "fou", "cavalier", "tour"];
  for (let c = 0; c < 8; c++) {
    p[0][c] = { c: "n", t: fond[c], bouge: false };
    p[1][c] = { c: "n", t: "pion", bouge: false };
    p[6][c] = { c: "b", t: "pion", bouge: false };
    p[7][c] = { c: "b", t: fond[c], bouge: false };
  }
  return p;
}

function nouveauJoueur(liste) {
  return {
    liste,
    pioches: {},       // "defis:2" -> indices restants (tirage sans doublon)
    defis: {},         // type -> défi affiché (ou null)
    a_jouer: [],       // coups gagnés à jouer : {type: t|null, gratuit: bool}
    malus: null,       // {contraintes: [], durcir: n, rang, cible}
    bonus: null,       // {genre: "aide"|"plus_facile", texte?, rang, cible}
    gel: null,         // [r, c] de la pièce gelée (le gel compte comme LE malus)
    gel_niveau: 0,     // niveau de la pièce mangée qui a causé le gel
    choix_gel: null,   // niveau du gel que ce joueur doit poser sur une pièce adverse
    captures: [],
    relance: null,     // type dont le défi vient de la relance (null = relance disponible)
    serie: { type: null, n: 0 }, // coups d'affilée avec le même type de pièce
  };
}

export function decrireMalus(m) {
  const parts = m.contraintes.map((t) => `contrainte en jeu : ${t}`);
  if (m.durcir) parts.push(`défi plus dur (+${m.durcir} niveau${m.durcir > 1 ? "x" : ""} ; au-dessus de la dame : double défi)`);
  return parts.join(" + ");
}

export function decrireBonus(b) {
  if (b.genre === "aide") return `aide en jeu (niv. ${b.rang}) : ${b.texte}`;
  return "défi plus facile (niveau en dessous ; sur le roi : mouvement gratuit)";
}

export class Partie {
  constructor(listes, modeMalus = true, modeBonus = false, generiques = null) {
    if (!listes) return; // utilisé par depuisDict
    this.plateau = plateauInitial();
    this.mode_malus = modeMalus;
    this.mode_bonus = modeBonus;
    this.generiques = generiques || { malus: {}, aides: {} };
    this.j = { b: nouveauJoueur(copie(listes.b)), n: nouveauJoueur(copie(listes.n)) };
    this.journal = [];
    this.gagnant = null;
    this.dernier_coup = null;
    this.completer();
  }

  log(texte) { this.journal.push(texte); }

  // ---------------------------------------------------------------- pioches
  _piocher(c, sac, source) {
    if (!source?.length) return null;
    let pile = this.j[c].pioches[sac];
    if (!pile?.length || Math.max(...pile) >= source.length) pile = melanger([...source.keys()]);
    const i = pile.pop();
    this.j[c].pioches[sac] = pile;
    return copie(source[i]);
  }

  _piocherDefi(c, niveau) {
    return this._piocher(c, `defis:${niveau}`, this.j[c].liste.defis[String(niveau)]);
  }

  _piocherTexte(c, genre, niveau) {
    const n = String(Math.max(1, Math.min(4, niveau)));
    // "generiques": false dans la liste = seulement ses propres malus / aides (jeux où les génériques n'ont pas de sens)
    const gen = this.j[c].liste.generiques === false ? [] : (this.generiques[genre]?.[n] || []);
    const source = [...(this.j[c].liste[genre]?.[n] || []), ...gen];
    return this._piocher(c, `${genre}:${n}`, source) ?? `(${genre} de niveau ${n} : la liste n'en contient aucun)`;
  }

  _defi(c, niveau, tag = "normal") {
    return { niveau, items: [this._piocherDefi(c, niveau)], tag, malus: [], aide: null };
  }

  /** Remet un défi tiré dans sa pioche (relance) : il pourra ressortir avant les doublons,
   *  mais jamais au tirage suivant. */
  _remettre(c, item) {
    const s = JSON.stringify(item);
    for (let n = 0; n < 5; n++) {
      const i = (this.j[c].liste.defis[String(n)] || []).findIndex((x) => JSON.stringify(x) === s);
      if (i < 0) continue;
      const pile = this.j[c].pioches[`defis:${n}`];
      // pile vide : tout est déjà sorti, le prochain tirage remélange toute la liste (lui compris)
      if (pile?.length && !pile.includes(i)) pile.splice(Math.floor(Math.random() * pile.length), 0, i);
      return;
    }
  }

  /** Ce joueur est en série sur ce type : ses nouveaux défis de ce type sont plus durs. */
  enSerie(c, t) {
    const s = this.j[c].serie;
    return SEUIL_SERIE[t] > 0 && s.type === t && s.n >= SEUIL_SERIE[t];
  }

  /** Nouveau défi du type t, décalé de n niveaux (malus / bonus posés dessus).
   *  serie : +1 niveau ; la dame (rien au-dessus) tire à 50/50 un malus imposé ou un double défi. */
  _nouveauDefi(c, t, n = 0, serie = false) {
    let malusSerie = null;
    if (serie && t === "dame" && Math.random() < 0.5) malusSerie = this._piocherTexte(c, "malus", NIVEAU[t]);
    const total = n + (serie && !malusSerie ? 1 : 0);
    const tag = total > 0 ? "dur" : total < 0 ? "facile" : "normal";
    const d = this._defiNiveau(c, NIVEAU[t] + total, tag);
    if (serie) { d.serie = true; d.malus_serie = malusSerie; }
    return d;
  }

  _defiNiveau(c, niveau, tag) {
    if (niveau <= 4) return this._defi(c, Math.max(0, niveau), tag);
    const bas = niveau === 5 ? 2 : 3; // dame durcie : double défi niv. 2-3 (puis 3-4)
    return { niveau, tag: "double", malus: [], aide: null,
      items: [0, 1].map(() => this._piocherDefi(c, hasard([bas, bas + 1]))) };
  }

  // ---------------------------------------------------------------- déplacements
  gelee(r, c) {
    const p = this.plateau[r][c];
    const g = p && this.j[p.c].gel;
    return !!g && g[0] === r && g[1] === c;
  }

  /** Cases d'arrivée : règles des échecs sans échec ni mat, sans prise en passant.
   *  sansRoi : interdit de manger le roi (mouvement gratuit). */
  coups(r, c, sansRoi = false) {
    const p = this.plateau[r][c];
    if (!p) return [];
    const res = [];
    const ajoute = (r2, c2) => {
      const q = this.plateau[r2][c2];
      if (q && (q.c === p.c || (sansRoi && q.t === "roi"))) return false;
      res.push([r2, c2]);
      return !q;
    };
    if (p.t === "pion") {
      const d = p.c === "b" ? -1 : 1;
      if (dans(r + d, c) && !this.plateau[r + d][c]) {
        res.push([r + d, c]);
        const depart = p.c === "b" ? 6 : 1;
        if (r === depart && !this.plateau[r + 2 * d][c]) res.push([r + 2 * d, c]);
      }
      for (const dc of [-1, 1]) {
        if (!dans(r + d, c + dc)) continue;
        const q = this.plateau[r + d][c + dc];
        if (q && q.c !== p.c && !(sansRoi && q.t === "roi")) res.push([r + d, c + dc]);
      }
    } else if (p.t === "cavalier" || p.t === "roi") {
      const pas = p.t === "cavalier"
        ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
        : [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
      for (const [dr, dc] of pas) if (dans(r + dr, c + dc)) ajoute(r + dr, c + dc);
      if (p.t === "roi" && !p.bouge) {
        for (const [colTour, entre, arrivee] of [[7, [5, 6], 6], [0, [1, 2, 3], 2]]) {
          const tour = this.plateau[r][colTour];
          if (tour && tour.t === "tour" && tour.c === p.c && !tour.bouge && !this.gelee(r, colTour)
              && entre.every((x) => !this.plateau[r][x])) res.push([r, arrivee]);
        }
      }
    } else {
      const droit = [[1, 0], [-1, 0], [0, 1], [0, -1]], diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      const dirs = { tour: droit, fou: diag, dame: [...droit, ...diag] }[p.t];
      for (const [dr, dc] of dirs) {
        let r2 = r + dr, c2 = c + dc;
        while (dans(r2, c2) && ajoute(r2, c2)) { r2 += dr; c2 += dc; }
      }
    }
    return res;
  }

  pieces(couleur, type = null) {
    const res = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = this.plateau[r][c];
      if (p && p.c === couleur && (type === null || p.t === type)) res.push([r, c]);
    }
    return res;
  }

  /** Au moins une pièce (de ce type) non gelée a un coup possible. */
  mobile(couleur, type = null, sansRoi = false) {
    return this.pieces(couleur, type).some(([r, c]) => !this.gelee(r, c) && this.coups(r, c, sansRoi).length);
  }

  _entreePour(couleur, r, c) {
    const p = this.plateau[r][c];
    if (!p || p.c !== couleur || this.gelee(r, c)) return null;
    const aj = this.j[couleur].a_jouer;
    return aj.find((e) => e.type === p.t && !e.gratuit)
      || aj.find((e) => e.gratuit && (e.type === null || e.type === p.t)) || null;
  }

  coupsJouables(couleur, r, c) {
    const e = this._entreePour(couleur, r, c);
    return e ? this.coups(r, c, e.gratuit) : [];
  }

  besoinPromotion(src, dst) {
    const p = this.plateau[src[0]][src[1]];
    return !!p && p.t === "pion" && (dst[0] === 0 || dst[0] === 7);
  }

  deplacer(couleur, src, dst, promotion = "dame") {
    if (this.gagnant) throw new Refus("La partie est finie.");
    const [r, c] = src, [r2, c2] = dst;
    const e = this._entreePour(couleur, r, c);
    if (!e) throw new Refus("Tu dois d'abord réussir le défi de cette pièce.");
    if (!this.coups(r, c, e.gratuit).some(([a, b]) => a === r2 && b === c2)) throw new Refus("Coup impossible.");
    const J = this.j[couleur];
    const p = this.plateau[r][c];
    const prise = this.plateau[r2][c2];
    if (!e.gratuit) { // un coup gagné par un défi compte dans la série de son type
      if (J.serie.type === p.t) J.serie.n += 1; else J.serie = { type: p.t, n: 1 };
    } else if (J.serie.type !== p.t) {
      J.serie = { type: null, n: 0 }; // un autre type a bougé : la série repart à 0
    }
    this.plateau[r2][c2] = p;
    this.plateau[r][c] = null;
    p.bouge = true;
    let texte = `${COULEURS[couleur]} : ${NOMS[p.t]} ${nomCase(r, c)} → ${nomCase(r2, c2)}`;
    if (p.t === "roi" && Math.abs(c2 - c) === 2) { // roque
      const [ct, ct2] = c2 > c ? [7, 5] : [0, 3];
      this.plateau[r][ct2] = this.plateau[r][ct];
      this.plateau[r][ct] = null;
      this.plateau[r][ct2].bouge = true;
      texte += " (roque)";
    }
    if (p.t === "pion" && (r2 === 0 || r2 === 7)) {
      p.t = PROMOTIONS.includes(promotion) ? promotion : "dame";
      texte += ` (promotion en ${NOMS[p.t]})`;
    }
    if (e.gratuit) texte += " — mouvement gratuit";
    J.a_jouer.splice(J.a_jouer.indexOf(e), 1);
    if (J.gel) { J.gel = null; texte += " — ta pièce gelée est dégelée"; }
    if (prise) texte += `, mange ${NOMS[prise.t]}`;
    this.dernier_coup = [[r, c], [r2, c2]];
    this.log(texte);
    if (prise) {
      const V = this.j[prise.c];
      if (V.gel && V.gel[0] === r2 && V.gel[1] === c2) V.gel = null;
      this._capture(couleur, prise);
    }
    this.completer();
  }

  // ---------------------------------------------------------------- défis
  defiVisible(couleur, type) {
    const J = this.j[couleur];
    return this.mobile(couleur, type) && !!J.defis[type]
      && !J.a_jouer.some((e) => e.type === type && !e.gratuit);
  }

  /** Tire les défis des types qui peuvent bouger, retire les coups devenus impossibles,
   *  libère un malus/bonus posé sur un type qui ne peut plus bouger. */
  completer() {
    for (const couleur of ["b", "n"]) {
      const J = this.j[couleur];
      if (J.gel && !this.mobile(couleur)) {
        // Seule la pièce gelée pouvait bouger : elle dégèle et le gel devient un des deux
        // autres malus (mêmes chances relatives).
        const niveau = J.gel_niveau;
        J.gel = null;
        const chances = { ...(niveau === 4 ? CHANCES_DAME : CHANCES_BASE) };
        delete chances.gel;
        this.log(`${COULEURS[couleur]} : seule la pièce gelée pouvait bouger, elle est dégelée et le gel est remplacé par un autre malus.`);
        this._cumulerMalus(couleur, tirage(chances), niveau);
      }
      for (const e of [...J.a_jouer]) {
        const ok = e.gratuit ? this.mobile(couleur, e.type, true) : this.mobile(couleur, e.type);
        if (!ok) {
          J.a_jouer.splice(J.a_jouer.indexOf(e), 1);
          const quoi = e.type ? NOMS[e.type] : "mouvement gratuit";
          this.log(`${COULEURS[couleur]} : plus aucun coup possible pour « ${quoi} », défi perdu (pas de chance).`);
        }
      }
      for (const slot of ["malus", "bonus"]) {
        const m = J[slot];
        if (m?.cible && !this.mobile(couleur, m.cible)) this._liberer(couleur, slot);
      }
      if (J.relance && !this.pieces(couleur, J.relance).length) {
        this.log(`${COULEURS[couleur]} : plus aucun(e) ${NOMS[J.relance]}, la relance est de nouveau disponible.`);
        J.relance = null;
      }
      const enAttente = new Set(J.a_jouer.filter((e) => !e.gratuit).map((e) => e.type));
      for (const t of TYPES) {
        if (!enAttente.has(t) && !J.defis[t] && this.mobile(couleur, t)) {
          J.defis[t] = this._nouveauDefi(couleur, t, 0, this.enSerie(couleur, t));
        }
      }
    }
  }

  /** Malus ou bonus reçu mais pas encore posé : il bloque la validation des défis. */
  aPoser(couleur) {
    const J = this.j[couleur];
    return ["malus", "bonus"].filter((s) => J[s] && !J[s].cible);
  }

  valider(couleur, type) {
    if (this.gagnant) throw new Refus("La partie est finie.");
    const J = this.j[couleur];
    if (this.aPoser(couleur).length) throw new Refus("Pose d'abord ton malus / bonus sur le défi que tu vas faire.");
    if (!this.defiVisible(couleur, type)) throw new Refus("Ce défi n'est pas jouable maintenant.");
    J.defis[type] = null;
    for (const slot of ["malus", "bonus"]) if (J[slot]?.cible === type) J[slot] = null;
    J.a_jouer.push({ type, gratuit: false });
    this.log(`${COULEURS[couleur]} : défi ${NOMS[type]} réussi, à toi de bouger un(e) ${NOMS[type]}.`);
    this._rendreRelance(couleur, type);
  }

  /** Le défi obtenu par la relance est fini (réussi, raté ou abandonné) : la relance revient. */
  _rendreRelance(couleur, type) {
    const J = this.j[couleur];
    if (J.relance !== type) return;
    J.relance = null;
    this.log(`${COULEURS[couleur]} : relance de nouveau disponible.`);
  }

  /** Nouveau défi tiré tout de suite. Le malus/bonus posé dessus reste sur le nouveau défi,
   *  et le malus d'abandon s'ajoute au malus actuel (il se cumule ou le durcit). */
  abandonner(couleur, type) { this._echec(couleur, type, "abandonné"); }

  /** Défi raté pour de bon (impossible à réussir maintenant) : mêmes effets qu'un abandon. */
  rater(couleur, type) { this._echec(couleur, type, "raté"); }

  _echec(couleur, type, mot) {
    if (this.gagnant) throw new Refus("La partie est finie.");
    if (!this.defiVisible(couleur, type)) throw new Refus("Ce défi n'est pas jouable maintenant.");
    this.log(`${COULEURS[couleur]} : défi ${NOMS[type]} ${mot}, nouveau défi tiré.`);
    this._cumulerMalus(couleur, hasard(["contrainte", "plus_dur"]), NIVEAU[type], type);
    this._construire(couleur, type, true);
    this._rendreRelance(couleur, type);
  }

  /** Relance : nouveau défi sans malus, l'ancien retourne dans la pioche. Une seule relance par
   *  joueur ; elle revient quand le défi obtenu est réussi, raté ou abandonné. */
  relancer(couleur, type) {
    if (this.gagnant) throw new Refus("La partie est finie.");
    const J = this.j[couleur];
    if (J.relance) throw new Refus(`Relance déjà utilisée : elle revient quand ton défi ${NOMS[J.relance]} est réussi, raté ou abandonné.`);
    if (!this.defiVisible(couleur, type)) throw new Refus("Ce défi n'est pas jouable maintenant.");
    const ancien = J.defis[type];
    this._construire(couleur, type, true);
    for (const it of ancien.items) this._remettre(couleur, it);
    J.relance = type;
    this.log(`${COULEURS[couleur]} : défi ${NOMS[type]} relancé (sans malus), nouveau défi tiré.`);
  }

  // ---------------------------------------------------------------- malus / bonus
  /** Applique au défi du type t les effets du malus/bonus posés dessus.
   *  nouveau : tire un nouveau défi (au niveau durci / facilité). */
  _construire(c, t, nouveau = false) {
    const J = this.j[c];
    const m = J.malus?.cible === t ? J.malus : null;
    const b = J.bonus?.cible === t ? J.bonus : null;
    if (nouveau || !J.defis[t]) {
      const n = (m ? m.durcir : 0) - (b && b.genre === "plus_facile" ? 1 : 0);
      // la pénalité de série reste sur le défi de ce type jusqu'à ce qu'il soit réussi
      const serie = !!J.defis[t]?.serie || this.enSerie(c, t);
      J.defis[t] = this._nouveauDefi(c, t, n, serie);
    }
    const d = J.defis[t];
    d.malus = m ? [...m.contraintes] : [];
    d.aide = b && b.genre === "aide" ? b.texte : null;
  }

  /** Retire l'effet d'un malus/bonus posé sur un défi ; il redevient à poser. */
  _liberer(couleur, slot) {
    const J = this.j[couleur];
    const m = J[slot];
    const t = m?.cible;
    if (!t) return;
    m.cible = null;
    const changeNiveau = (m.durcir || 0) > 0 || m.genre === "plus_facile";
    if (J.defis[t]) {
      if (changeNiveau) J.defis[t] = null; // on retirera un défi normal
      else this._construire(couleur, t);
    }
  }

  gelEnCours(couleur) {
    return !!this.j[couleur].gel || this.j[autre(couleur)].choix_gel !== null;
  }

  /** Malus quand une pièce est mangée : jamais deux malus, on garde le plus dur. */
  _malusCapture(victime, mangeur, genre, niveau) {
    const V = this.j[victime];
    const rang = genre === "gel" || genre === "plus_dur" ? RANG_PLUS_DUR : Math.max(1, niveau);
    if (this.gelEnCours(victime) || (V.malus && V.malus.rang >= rang)) {
      this.log(`${COULEURS[victime]} : malus de prise jeté (ils ont déjà un malus aussi dur).`);
      return;
    }
    if (V.malus) { this._liberer(victime, "malus"); V.malus = null; }
    if (genre === "gel") {
      this.j[mangeur].choix_gel = niveau;
      this.log(`${COULEURS[mangeur]} : malus GEL pour l'adversaire, clique une pièce adverse à geler.`);
      return;
    }
    V.malus = { contraintes: [], durcir: 0, rang, cible: null };
    if (genre === "contrainte") V.malus.contraintes.push(this._piocherTexte(victime, "malus", niveau));
    else V.malus.durcir = 1;
    this.log(`${COULEURS[victime]} reçoivent un malus : ${decrireMalus(V.malus)}`);
  }

  /** Malus d'abandon (ou gel converti) : s'ajoute au malus actuel. */
  _cumulerMalus(c, genre, niveau, sauf = null) {
    const J = this.j[c];
    if (!J.malus) J.malus = { contraintes: [], durcir: 0, rang: 0, cible: null };
    const m = J.malus;
    if (genre === "contrainte") {
      m.contraintes.push(this._piocherTexte(c, "malus", niveau));
      m.rang = Math.max(m.rang, Math.max(1, niveau));
    } else {
      m.durcir += 1;
      m.rang = Math.max(m.rang, RANG_PLUS_DUR);
    }
    if (m.cible && m.cible !== sauf) this._construire(c, m.cible, genre === "plus_dur");
    this.log(`${COULEURS[c]} : malus → ${decrireMalus(m)}`);
  }

  _bonusCapture(mangeur, genre, niveau) {
    const J = this.j[mangeur];
    const rang = { gratuit: RANG_GRATUIT, plus_facile: RANG_PLUS_FACILE }[genre] ?? Math.max(1, niveau);
    if (J.bonus && J.bonus.rang >= rang) {
      this.log(`${COULEURS[mangeur]} : bonus jeté (ils ont déjà un bonus aussi fort).`);
      return;
    }
    if (J.bonus) { this._liberer(mangeur, "bonus"); J.bonus = null; }
    if (genre === "gratuit") { // utilisé tout de suite
      J.a_jouer.push({ type: null, gratuit: true });
      this.log(`${COULEURS[mangeur]} : bonus MOUVEMENT GRATUIT, à jouer maintenant (n'importe quelle pièce, sans manger le roi).`);
      return;
    }
    J.bonus = { genre, rang, cible: null };
    if (genre === "aide") J.bonus.texte = this._piocherTexte(mangeur, "aides", niveau);
    this.log(`${COULEURS[mangeur]} reçoivent un bonus : ${decrireBonus(J.bonus)}`);
  }

  _capture(mangeur, piece) {
    const victime = piece.c, t = piece.t;
    this.j[mangeur].captures.push(t);
    if (t === "roi") {
      this.gagnant = mangeur;
      this.log(`♚ ${COULEURS[mangeur]} mangent le roi : victoire !`);
      return;
    }
    const chances = t === "dame" ? CHANCES_DAME : CHANCES_BASE;
    if (this.mode_malus) this._malusCapture(victime, mangeur, tirage(chances), NIVEAU[t]);
    if (this.mode_bonus) this._bonusCapture(mangeur, BONUS_DE[tirage(chances)], NIVEAU[t]);
  }

  geler(mangeur, r, c) {
    const J = this.j[mangeur];
    if (J.choix_gel === null) throw new Refus("Tu n'as pas de gel à poser.");
    const p = this.plateau[r][c];
    const victime = autre(mangeur);
    if (!p || p.c !== victime) throw new Refus("Choisis une pièce adverse.");
    const V = this.j[victime];
    V.gel = [r, c];
    V.gel_niveau = J.choix_gel;
    J.choix_gel = null;
    this.log(`❄ ${COULEURS[mangeur]} gèlent : ${NOMS[p.t]} ${nomCase(r, c)}.`);
    this.completer();
  }

  appliquerMalus(couleur, type) {
    const m = this.j[couleur].malus;
    if (!m || m.cible) throw new Refus("Aucun malus à poser.");
    if (!this.defiVisible(couleur, type)) throw new Refus("Ce défi n'est pas jouable maintenant.");
    m.cible = type;
    this._construire(couleur, type, m.durcir > 0);
    this.log(`${COULEURS[couleur]} : malus posé sur le défi ${NOMS[type]}.`);
  }

  utiliserBonus(couleur, type) {
    const J = this.j[couleur];
    const b = J.bonus;
    if (!b || b.cible) throw new Refus("Aucun bonus à poser.");
    if (this.gagnant) throw new Refus("La partie est finie.");
    if (!this.defiVisible(couleur, type)) throw new Refus("Ce défi n'est pas jouable maintenant.");
    if (b.genre === "plus_facile" && type === "roi") { // roi déjà au niveau 0
      J.a_jouer.push({ type: "roi", gratuit: true });
      J.bonus = null;
      this.log(`${COULEURS[couleur]} : mouvement gratuit du roi.`);
      this.completer();
      return;
    }
    b.cible = type;
    this._construire(couleur, type, b.genre === "plus_facile");
    this.log(`${COULEURS[couleur]} : bonus posé sur le défi ${NOMS[type]}.`);
  }

  // ---------------------------------------------------------------- sauvegarde
  versDict(meta = {}) {
    return copie({
      format: FORMAT_SAUVEGARDE, version: 1, plateau: this.plateau,
      mode_malus: this.mode_malus, mode_bonus: this.mode_bonus, generiques: this.generiques,
      joueurs: this.j, journal: this.journal, gagnant: this.gagnant, dernier_coup: this.dernier_coup,
      ...meta,
    });
  }

  static depuisDict(data) {
    if (!data || data.format !== FORMAT_SAUVEGARDE) throw new Error("Ce fichier n'est pas une sauvegarde ChestQuest.");
    const p = new Partie(null);
    const d = copie(data);
    p.plateau = d.plateau;
    p.mode_malus = d.mode_malus;
    p.mode_bonus = d.mode_bonus;
    p.generiques = d.generiques || { malus: {}, aides: {} };
    p.j = d.joueurs;
    for (const J of Object.values(p.j)) { // sauvegardes de l'ancien prototype
      if (J.choix_gel === false || J.choix_gel === true) J.choix_gel = J.choix_gel ? 1 : null;
      if (J.gel_niveau === undefined) J.gel_niveau = 1;
      if (J.relance === undefined) J.relance = null;
      if (!J.serie) J.serie = { type: null, n: 0 };
    }
    p.journal = d.journal || [];
    p.gagnant = d.gagnant || null;
    p.dernier_coup = d.dernier_coup || null;
    return p;
  }
}

// ---------------------------------------------------------------- retour en arrière
/** Actions sur un défi qu'on peut annuler (déplacements, prises et gels sont définitifs).
 *  Valeur = clé de « même action » : raté et abandon ont les mêmes effets. */
export const ACTIONS_DEFI = { valider: "valider", abandonner: "echec", rater: "echec", relancer: "relancer",
  appliquerMalus: "appliquerMalus", utiliserBonus: "utiliserBonus" };
const LIBELLES = { valider: "défi {t} validé", abandonner: "défi {t} abandonné", rater: "défi {t} raté",
  relancer: "défi {t} relancé", appliquerMalus: "malus posé sur le défi {t}", utiliserBonus: "bonus posé sur le défi {t}" };

/** Texte de l'action annulable, ex. « défi Pion validé ». */
export function libelleAnnulation(A) { return LIBELLES[A.nom].replace("{t}", NOMS[A.args[0]] || "?"); }

/** JSON aux clés triées : deux états égaux donnent le même texte, quel que soit l'ordre des clés. */
function stable(o) {
  if (Array.isArray(o)) return `[${o.map(stable).join(",")}]`;
  if (o && typeof o === "object") return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  return JSON.stringify(o ?? null);
}
// La liste ne change jamais : on ne la copie pas (l'état envoyé en ligne reste léger).
const etatJoueur = (J) => { const { annulation, liste, ...reste } = J; return copie(reste); };

Object.assign(Partie.prototype, {
  /** Toutes les actions des joueurs passent par ici : garde de quoi annuler la dernière action
   *  sur un défi (une seule, celle du joueur). Toute autre action la rend définitive. */
  jouer(nom, couleur, ...args) {
    if (nom === "annuler") return this.basculerAnnulation(couleur);
    const cle = ACTIONS_DEFI[nom];
    const A = this.j[couleur].annulation;
    // Refaire la même action juste après l'avoir annulée = la rétablir (même défi tiré, même malus).
    if (cle && A?.etat === "annule" && A.cle === cle && stable(A.args) === stable(args)
        && stable(etatJoueur(this.j[couleur])) === stable(A.avant)) {
      if (this.gagnant) throw new Refus("La partie est finie.");
      this._remplacerJoueur(couleur, A.apres, { ...A, etat: "fait" });
      this.log(`${COULEURS[couleur]} : ${libelleAnnulation(A)} de nouveau (même tirage qu'avant l'annulation).`);
      return;
    }
    const avant = etatJoueur(this.j[couleur]);
    ACTIONS[nom](this, couleur, ...args); // un refus lève une erreur : rien ne change
    if (cle) this.j[couleur].annulation = { nom, cle, args, avant, apres: etatJoueur(this.j[couleur]), etat: "fait" };
    else delete this.j[couleur].annulation;
  },

  /** 1er clic : annule la dernière action du joueur sur un défi ; 2e clic : la rétablit ; etc. */
  basculerAnnulation(couleur) {
    if (this.gagnant) throw new Refus("La partie est finie.");
    const A = this.j[couleur].annulation;
    if (!A) throw new Refus("Rien à annuler : seule ta dernière action sur un défi peut l'être (pas les déplacements, prises ni gels).");
    const fait = A.etat === "fait";
    if (stable(etatJoueur(this.j[couleur])) !== stable(fait ? A.apres : A.avant)) {
      throw new Refus("Impossible : ta situation a changé depuis (pièce mangée, malus reçu, nouveau défi…).");
    }
    this._remplacerJoueur(couleur, fait ? A.avant : A.apres, { ...A, etat: fait ? "annule" : "fait" });
    this.log(`${COULEURS[couleur]} ont ${fait ? "annulé" : "rétabli"} : ${libelleAnnulation(A)}.`);
  },

  _remplacerJoueur(couleur, etat, annulation) {
    this.j[couleur] = { liste: this.j[couleur].liste, ...copie(etat), annulation };
  },
});

/** Les actions qu'un joueur peut faire (l'invité les envoie à l'hôte, qui les exécute avec Partie.jouer). */
export const ACTIONS = {
  annuler: (p, c) => p.basculerAnnulation(c),
  valider: (p, c, t) => p.valider(c, t),
  abandonner: (p, c, t) => p.abandonner(c, t),
  rater: (p, c, t) => p.rater(c, t),
  relancer: (p, c, t) => p.relancer(c, t),
  deplacer: (p, c, src, dst, promo) => p.deplacer(c, src, dst, promo),
  geler: (p, c, r, col) => p.geler(c, r, col),
  appliquerMalus: (p, c, t) => p.appliquerMalus(c, t),
  utiliserBonus: (p, c, t) => p.utiliserBonus(c, t),
};
