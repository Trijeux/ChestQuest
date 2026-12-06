// Écran de jeu : plateau + panneaux des joueurs. Ne modifie jamais la partie lui-même :
// chaque action passe par options.agir(nom, args) (exécutée localement ou envoyée à l'hôte).
import { el } from "./commun.js";
import { TYPES, NOMS, NIVEAU, SYMBOLES, COULEURS, PROMOTIONS, SEUIL_SERIE, autre, nomCase, decrireMalus, decrireBonus, libelleAnnulation } from "./moteur.js";

const TEXTE = "︎"; // force l'affichage « texte » (pas emoji) des pièces
const TAGS = { dur: ["PLUS DUR", "rouge"], double: ["DOUBLE DÉFI", "rouge"], facile: ["PLUS FACILE", "vert"] };
const IMPORTANT = /malus|bonus|gèlent|mange|victoire|pas de chance|dégel|relance|annulé|rétabli|de nouveau/i;

const glyphe = (t) => SYMBOLES[t] + TEXTE;

export class VueJeu {
  /**
   * options : { mode: "local" | "hote" | "invite", maCouleur, agir(nom, args),
   *             exporter(), quitter(), nomsJoueurs?: {b, n} }
   */
  constructor(racine, options) {
    this.o = options;
    this.selection = null;
    this.vuJournal = null;
    this.finAnnoncee = false;
    racine.replaceChildren();
    this.panG = el("aside", { class: "panneau" });
    this.panD = el("aside", { class: "panneau" });
    this.plateauEl = el("div", { class: "plateau", onclick: (e) => this.clic(e) });
    this.plateauEl.addEventListener("mousemove", (e) => this.survol(e));
    this.plateauEl.addEventListener("mouseleave", () => this.bulle.classList.remove("visible"));
    this.infoEl = el("div", { class: "info-jeu" });
    this.connexionEl = el("span", { class: "connexion" });
    this.histo = el("ol", { class: "historique" });
    this.bulle = el("div", { class: "bulle" });
    const barre = el("div", { class: "barre-jeu" },
      el("a", { href: "regles.html", target: "_blank", class: "lien" }, "Règles"),
      this.connexionEl,
      el("span", { class: "espace" }),
      el("button", { onclick: () => this.o.exporter() }, "💾 Exporter la partie"),
      el("button", { class: "discret", onclick: () => this.o.quitter() }, "Quitter"));
    racine.append(el("div", { class: "jeu" }, this.panG,
      el("main", { class: "centre" }, barre, this.plateauEl, this.infoEl,
        el("details", { class: "bloc-historique", open: true }, el("summary", {}, "Historique"), this.histo)),
      this.panD), this.bulle);
  }

  get retourne() { return this.o.mode !== "local" && this.o.maCouleur === "n"; }

  /** Couleurs que cet écran a le droit de jouer. */
  joue(c) { return this.o.mode === "local" || c === this.o.maCouleur; }

  connexion(texte, ok) {
    this.connexionEl.textContent = texte ? (ok ? "🟢 " : "🔴 ") + texte : "";
  }

  maj(partie) {
    this.p = partie;
    if (this.selection) {
      const [r, c] = this.selection;
      const q = partie.plateau[r][c];
      if (!q || !this.joue(q.c) || !partie.coupsJouables(q.c, r, c).length) this.selection = null;
    }
    this.dessinerPlateau();
    const [g, d] = this.o.mode === "local" ? ["b", "n"] : [this.o.maCouleur, autre(this.o.maCouleur)];
    this.panneau(this.panG, g);
    this.panneau(this.panD, d);
    this.historique();
    this.info();
    if (partie.gagnant && !this.finAnnoncee) {
      this.finAnnoncee = true;
      this.victoire();
    }
  }

  // ------------------------------------------------------------------ plateau
  dessinerPlateau() {
    const p = this.p;
    let cibles = [];
    if (this.selection) {
      const [r, c] = this.selection;
      cibles = p.coupsJouables(p.plateau[r][c].c, r, c);
    }
    const estCible = (r, c) => cibles.some(([a, b]) => a === r && b === c);
    const dernier = p.dernier_coup || [];
    const cases = [];
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const r = this.retourne ? 7 - i : i, c = this.retourne ? 7 - j : j;
        const piece = p.plateau[r][c];
        const classes = ["case", (r + c) % 2 ? "fonce" : "clair"];
        if (dernier.some(([a, b]) => a === r && b === c)) classes.push("dernier");
        if (this.selection && this.selection[0] === r && this.selection[1] === c) classes.push("choisie");
        else if (piece && !p.gagnant && this.joue(piece.c) && p.coupsJouables(piece.c, r, c).length) classes.push("jouable");
        if (piece && this.gelPossible(piece)) classes.push("gelable");
        const contenu = [];
        if (piece) {
          contenu.push(el("span", { class: `piece ${piece.c === "b" ? "blanche" : "noire"}` }, glyphe(piece.t)));
          if (p.gelee(r, c)) contenu.push(el("span", { class: "flocon" }, "❄"));
        }
        if (estCible(r, c)) contenu.push(el("span", { class: piece ? "cible prise" : "cible" }));
        if (j === 0) contenu.push(el("span", { class: "coord rang" }, String(8 - r)));
        if (i === 7) contenu.push(el("span", { class: "coord col" }, "abcdefgh"[c]));
        cases.push(el("div", { class: classes.join(" "), "data-r": r, "data-c": c }, contenu));
      }
    }
    this.plateauEl.replaceChildren(...cases);
  }

  /** Ce joueur doit poser un gel et cette pièce est une cible possible. */
  gelPossible(piece) {
    const mangeur = autre(piece.c);
    return this.joue(mangeur) && this.p.j[mangeur].choix_gel !== null && !this.p.gagnant;
  }

  caseDe(e) {
    const d = e.target.closest(".case");
    return d ? [Number(d.dataset.r), Number(d.dataset.c)] : null;
  }

  async clic(e) {
    const p = this.p;
    const cas = this.caseDe(e);
    if (!cas || p.gagnant) return;
    const [r, c] = cas;
    const piece = p.plateau[r][c];
    // 1. poser un gel
    if (piece && this.gelPossible(piece)) {
      this.selection = null;
      return this.o.agir("geler", [autre(piece.c), r, c]);
    }
    // 2. jouer le coup de la pièce sélectionnée
    if (this.selection) {
      const [sr, sc] = this.selection;
      const coul = p.plateau[sr][sc].c;
      if (p.coupsJouables(coul, sr, sc).some(([a, b]) => a === r && b === c)) {
        let promo = "dame";
        if (p.besoinPromotion(this.selection, cas)) promo = await this.choisirPromotion(coul);
        this.selection = null;
        return this.o.agir("deplacer", [coul, [sr, sc], [r, c], promo]);
      }
    }
    // 3. sélectionner une pièce qui a le droit de bouger
    if (piece && this.joue(piece.c) && p.coupsJouables(piece.c, r, c).length) {
      this.selection = this.selection && this.selection[0] === r && this.selection[1] === c ? null : [r, c];
    } else {
      this.selection = null;
    }
    this.maj(p);
  }

  choisirPromotion(couleur) {
    return new Promise((ok) => {
      const fond = el("div", { class: "modale-fond" });
      const fin = (t) => { fond.remove(); ok(t); };
      fond.append(el("div", { class: "modale" },
        el("h3", {}, `${COULEURS[couleur]} : en quoi transformer le pion ?`),
        el("div", { class: "rangee" }, PROMOTIONS.map((t) =>
          el("button", { class: "gros", onclick: () => fin(t) }, `${glyphe(t)} ${NOMS[t]} (niv. ${NIVEAU[t]})`)))));
      document.body.append(fond);
    });
  }

  survol(e) {
    const cas = this.caseDe(e);
    const piece = cas && this.p.plateau[cas[0]][cas[1]];
    if (!piece) return this.bulle.classList.remove("visible");
    const p = this.p, coul = piece.c, t = piece.t;
    const lignes = [el("b", {}, `${COULEURS[coul]} — ${NOMS[t]} ${nomCase(...cas)}`)];
    if (p.gelee(...cas)) lignes.push(el("div", { class: "bleu" }, "❄ Gelée : se dégèle quand son joueur bouge une autre pièce."));
    if (!this.joue(coul)) {
      // défis de l'adversaire : cachés
    } else if (p.coupsJouables(coul, ...cas).length) {
      lignes.push(el("div", { class: "vert" }, "▶ Peut bouger maintenant."));
    } else if (p.defiVisible(coul, t)) {
      lignes.push(this.contenuDefi(p.j[coul].defis[t], t, true));
    } else {
      lignes.push(el("div", { class: "gris" }, "Pas de défi : aucune pièce de ce type ne peut bouger."));
    }
    this.bulle.replaceChildren(...lignes);
    this.bulle.classList.add("visible");
    const x = Math.min(e.clientX + 16, window.innerWidth - this.bulle.offsetWidth - 8);
    const y = Math.min(e.clientY + 14, window.innerHeight - this.bulle.offsetHeight - 8);
    this.bulle.style.left = `${x}px`;
    this.bulle.style.top = `${y}px`;
  }

  // ------------------------------------------------------------------ panneaux
  contenuDefi(d, t, avecTitre = false) {
    const bloc = el("div", { class: "contenu-defi" });
    if (avecTitre) {
      bloc.append(el("div", { class: "tete-defi" }, el("b", {}, `${NOMS[t]} — niv. ${d.niveau}`),
        TAGS[d.tag] && el("span", { class: `tag ${TAGS[d.tag][1]}` }, TAGS[d.tag][0]),
        d.serie && el("span", { class: "tag rouge" }, "SÉRIE")));
    }
    d.items.forEach((it, i) => {
      if (d.items.length > 1) bloc.append(el("div", { class: "gris petit" }, `Défi ${i + 1} / ${d.items.length}`));
      bloc.append(el("div", { class: "titre-defi" }, it.titre || ""));
      if (it.description) bloc.append(el("div", { class: "desc" }, it.description));
      if (it.conditions?.length) bloc.append(el("ul", {}, it.conditions.map((c) => el("li", {}, c))));
    });
    if (d.malus_serie) bloc.append(el("div", { class: "rouge gras" }, `⚠ Malus de série : ${d.malus_serie}`));
    for (const m of d.malus || []) bloc.append(el("div", { class: "rouge gras" }, `⚠ Malus : ${m}`));
    if (d.aide) bloc.append(el("div", { class: "vert gras" }, `✚ Aide : ${d.aide}`));
    return bloc;
  }

  panneau(racine, coul) {
    const p = this.p, J = p.j[coul];
    const complet = this.joue(coul);
    const nom = this.o.nomsJoueurs?.[coul];
    const parts = [
      el("h2", {}, `${coul === "b" ? "♔" : "♚"}${TEXTE} ${COULEURS[coul]}`, nom && el("span", { class: "gris petit" }, ` — ${nom}`)),
      el("div", { class: "jeu-nom" }, `Jeu : ${J.liste?.jeu || "?"}`),
    ];
    const reglages = J.liste?.mise_en_place || [];
    if (reglages.length) {
      // Réglages du jeu (paramètres du monde, mods, début de partie) : publics, visibles des deux joueurs.
      parts.push(el("details", { class: "mise-en-place", open: this.ouvertMEP?.[coul] ?? true,
        ontoggle: (e) => { (this.ouvertMEP ??= {})[coul] = e.target.open; } },
        el("summary", {}, "Mise en place du jeu"),
        el("ul", {}, reglages.map((r) => el("li", {}, r)))));
    }
    if (J.choix_gel !== null && complet) {
      parts.push(el("div", { class: "alerte bleu" }, "❄ Tu as mangé une pièce : clique une pièce ADVERSE sur le plateau pour la geler."));
    }
    if (complet) {
      for (const e of J.a_jouer) {
        const quoi = e.gratuit
          ? `${e.type ? `mouvement gratuit du ${NOMS[e.type]}` : "mouvement gratuit (n'importe quelle pièce)"}, sans manger le roi`
          : `bouge un(e) ${NOMS[e.type]}`;
        parts.push(el("div", { class: "alerte vert" }, `▶ À jouer maintenant : ${quoi}`));
      }
    }
    if (J.gel) {
      const g = p.plateau[J.gel[0]][J.gel[1]];
      parts.push(el("div", { class: "bleu petit" }, `❄ Pièce gelée : ${NOMS[g.t]} ${nomCase(...J.gel)} (c'est le malus ; dégel quand ${complet ? "tu bouges" : "ils bougent"} une autre pièce)`));
    }
    const visibles = TYPES.filter((t) => p.defiVisible(coul, t));
    for (const [slot, classe] of [["malus", "rouge"], ["bonus", "vert"]]) {
      const m = J[slot];
      if (!m) continue;
      const texte = slot === "malus" ? decrireMalus(m) : decrireBonus(m);
      const boite = el("div", { class: `boite ${classe}` }, el("div", { class: `${classe} gras` }, `${slot === "malus" ? "⚠ MALUS" : "✚ BONUS"} : ${texte}`));
      if (!complet) {
        boite.append(el("div", { class: "gris petit" }, m.cible ? "Posé sur un défi." : "Pas encore posé."));
      } else if (m.cible) {
        boite.append(el("div", { class: "gris petit" }, `Posé sur le défi ${NOMS[m.cible]}.`));
      } else {
        const action = slot === "malus" ? "appliquerMalus" : "utiliserBonus";
        boite.append(el("div", { class: "petit" }, "Obligatoire : pose-le sur le défi que tu vas faire."),
          el("div", { class: "rangee" }, visibles.map((t) =>
            el("button", { onclick: () => this.o.agir(action, [coul, t]) }, `${glyphe(t)} ${NOMS[t]}`))));
      }
      parts.push(boite);
    }
    parts.push(el("h3", {}, "Défis"));
    if (complet && J.annulation && !p.gagnant) {
      // Retour en arrière : seulement sa dernière action sur un défi ; 2e clic = rétablir.
      const A = J.annulation, annule = A.etat === "annule";
      parts.push(el("div", { class: "rangee" },
        el("button", { class: "discret", onclick: () => this.o.agir("annuler", [coul]),
          title: annule ? "Remet l'action que tu viens d'annuler" : "Erreur de clic ? Annule ta dernière action sur un défi" },
          `${annule ? "↷ Rétablir" : "↶ Annuler"} : ${libelleAnnulation(A)}`)));
    }
    if (complet) {
      parts.push(el("div", { class: "gris petit" }, J.relance
        ? `🎲 Relance utilisée : elle revient quand ton défi ${NOMS[J.relance]} est réussi, raté ou abandonné.`
        : "🎲 Relance disponible (nouveau défi sans malus)."));
      const S = J.serie, seuil = SEUIL_SERIE[S.type];
      if (S.type && seuil && S.n >= seuil - 1) {
        parts.push(el("div", { class: S.n >= seuil ? "rouge petit" : "petit" }, S.n >= seuil
          ? `🔥 Série : ${NOMS[S.type]} ×${S.n}. Tes nouveaux défis ${NOMS[S.type]} sont plus durs tant que tu ne bouges pas un autre type de pièce.`
          : `Série : ${NOMS[S.type]} ×${S.n}. Encore un coup avec ce type et ses défis suivants seront plus durs.`));
      }
    }
    if (!complet) {
      parts.push(el("div", { class: "gris petit" }, "Les défis de l'adversaire sont cachés."));
    } else if (!visibles.length) {
      parts.push(el("div", { class: "gris petit" }, "Aucun défi jouable pour l'instant."));
    } else {
      const bloque = p.aPoser(coul).length > 0;
      for (const t of visibles) parts.push(this.carte(coul, t, J.defis[t], bloque));
    }
    parts.push(el("div", { class: "manges" }, "Pièces mangées : ",
      J.captures.length ? J.captures.map((t) => glyphe(t)).join(" ") : "—"));
    racine.replaceChildren(...parts);
  }

  carte(coul, t, d, bloque) {
    const J = this.p.j[coul];
    const tag = TAGS[d.tag];
    return el("div", { class: "carte" },
      el("div", { class: "tete-carte" },
        el("span", { class: "type" }, `${glyphe(t)} ${NOMS[t]}`),
        el("span", { class: "gris petit" }, `niv. ${d.niveau}`),
        tag && el("span", { class: `tag ${tag[1]}` }, tag[0]),
        d.serie && el("span", { class: "tag rouge" }, "SÉRIE")),
      this.contenuDefi(d, t),
      el("div", { class: "rangee" },
        el("button", { class: "ok", disabled: bloque, onclick: () => this.o.agir("valider", [coul, t]) }, "✔ Réussi"),
        el("button", { class: "ko", title: "Le défi ne peut plus être réussi (condition ratée pour de bon)", onclick: () => {
          if (confirm(`Défi ${NOMS[t]} raté ?\n\nUn nouveau défi est tiré et tu reçois un malus (contrainte en jeu ou défi plus dur).`)) {
            this.o.agir("rater", [coul, t]);
          }
        } }, "✖ Raté"),
        el("button", { class: "ko", onclick: () => {
          if (confirm(`Abandonner le défi ${NOMS[t]} ?\n\nUn nouveau défi est tiré et tu reçois un malus (contrainte en jeu ou défi plus dur).`)) {
            this.o.agir("abandonner", [coul, t]);
          }
        } }, "⚑ Abandonner"),
        el("button", { disabled: !!J.relance,
          title: J.relance ? `Relance utilisée (défi ${NOMS[J.relance]})` : "Nouveau défi sans malus, une seule relance à la fois",
          onclick: () => {
            if (confirm(`Relancer le défi ${NOMS[t]} ?\n\nUn nouveau défi est tiré, sans malus (le malus / bonus posé dessus reste). Ta relance revient quand ce nouveau défi est réussi, raté ou abandonné.`)) {
              this.o.agir("relancer", [coul, t]);
            }
          } }, "🎲 Relancer")),
      J.relance === t && el("div", { class: "gris petit" }, "🎲 Défi obtenu par la relance."),
      bloque && el("div", { class: "gris petit" }, "Pose d'abord ton malus / bonus."));
  }

  historique() {
    const journal = this.p.journal;
    if (this.vuJournal !== null && journal.length > this.vuJournal) {
      for (const ligne of journal.slice(this.vuJournal)) if (IMPORTANT.test(ligne)) this.o.toast?.(ligne);
    }
    this.vuJournal = journal.length;
    this.histo.replaceChildren(...journal.map((l) => el("li", {}, l)));
    this.histo.scrollTop = this.histo.scrollHeight;
  }

  info() {
    const p = this.p;
    let texte;
    if (p.gagnant) texte = `♚ ${COULEURS[p.gagnant]} ont gagné !`;
    else if (["b", "n"].some((c) => this.joue(c) && p.j[c].choix_gel !== null)) texte = "❄ Clique une pièce adverse pour la geler";
    else {
      const jouent = ["b", "n"].filter((c) => this.joue(c) && p.j[c].a_jouer.length).map((c) => COULEURS[c]);
      texte = jouent.length ? `▶ ${jouent.join(" et ")} : clique une pièce encadrée en vert, puis sa case` : "Faites vos défis !";
    }
    this.infoEl.textContent = texte;
  }

  victoire() {
    const g = this.p.gagnant;
    const moi = this.o.mode === "local" ? null : g === this.o.maCouleur;
    const fond = el("div", { class: "modale-fond" });
    fond.append(el("div", { class: "modale" },
      el("h2", {}, moi === null ? `♚ ${COULEURS[g]} gagnent !` : moi ? "🏆 Victoire !" : "Défaite…"),
      el("p", {}, `${COULEURS[g]} ont mangé le roi adverse.`),
      el("div", { class: "rangee" },
        el("button", { onclick: () => this.o.exporter() }, "💾 Exporter la partie"),
        el("button", { onclick: () => fond.remove() }, "Voir le plateau"),
        el("button", { class: "discret", onclick: () => this.o.quitter(true) }, "Accueil"))));
    document.body.append(fond);
  }
}
