// Affichage des grilles (Pyramide, Colonnes, Bingo) : dessin des cases (jeu + éditeur)
// et écran de jeu. L'écran ne modifie jamais la partie : chaque action passe par
// options.agir(nom, args), exécutée ici (solo, hôte) ou envoyée à l'hôte (invité).
import { el } from "./commun.js";
import { MODES_GRILLE, infoEquipe } from "./grille.js";

const ECART = 8;

/** Taille d'une case selon le nombre de cases sur la ligne la plus large. */
export function tailleCase(grille) {
  const n = grille.estRectangle ? grille.largeur(0) : grille.base;
  return n <= 6 ? 108 : n <= 8 ? 96 : n <= 10 ? 82 : 68;
}

/**
 * Dessine la grille dans `conteneur` (cases positionnées en absolu).
 * o : { etat(id) → "normal"|"disponible"|"valide"|"pris"|"verrouille"|"cache",
 *       couleur(id) → couleur de fond d'une case validée / prise (ou null),
 *       montrer(id) → true pour afficher le texte d'une case cachée (« tout révéler »),
 *       surbrillance: Set d'ids (lignes de bingo complètes), selection: id,
 *       clic(id), dblclic(id), survol(id | null, event) }
 */
export function dessinerCases(conteneur, grille, o) {
  const taille = tailleCase(grille);
  const pas = taille + ECART;
  const n = grille.nbLignes;
  const largeur = grille.estRectangle ? grille.largeur(0) : grille.base;
  conteneur.replaceChildren();
  conteneur.classList.add("grille-cases");
  conteneur.style.width = `${largeur * pas - ECART}px`;
  conteneur.style.height = `${n * pas - ECART}px`;
  conteneur.style.setProperty("--cg", `${taille}px`);
  for (const id of grille.ids()) {
    const d = grille.defis[id];
    const etat = o.etat(id);
    const sommet = grille.estSommet(id);
    const decal = grille.estRectangle ? 0 : (d.ligne * pas) / 2;
    const classes = ["cellule", etat];
    if (sommet) classes.push("sommet");
    if (o.surbrillance?.has(id)) classes.push("ligne-faite");
    if (o.selection === id) classes.push("selection");
    const c = el("div", { class: classes.join(" "), "data-id": id });
    c.style.left = `${d.col * pas + decal}px`;
    c.style.top = `${(n - 1 - d.ligne) * pas}px`;
    const fond = (etat === "valide" || etat === "pris") && o.couleur?.(id);
    if (fond) c.style.background = fond;
    const cache = etat === "cache" && !o.montrer?.(id);
    if (cache) {
      c.append(el("span", { class: "icone-cachee" }, sommet ? "⚑" : "🔒"));
    } else {
      if (sommet) c.append(el("span", { class: "marque-sommet" }, "⚑"));
      c.append(el("span", { class: "titre-case" }, d.titre || "…"));
      if (d.jeu) c.append(el("span", { class: "jeu-case" }, d.jeu));
      if (etat === "verrouille") c.append(el("span", { class: "coin" }, "🔒"));
      else if (etat === "valide") c.append(el("span", { class: "coin" }, "✔"));
    }
    conteneur.append(c);
  }
  conteneur.onclick = (e) => { const c = e.target.closest(".cellule"); if (c) o.clic?.(c.dataset.id); };
  conteneur.ondblclick = (e) => { const c = e.target.closest(".cellule"); if (c) o.dblclic?.(c.dataset.id); };
  conteneur.onmousemove = (e) => { const c = e.target.closest(".cellule"); o.survol?.(c ? c.dataset.id : null, e); };
  conteneur.onmouseleave = (e) => o.survol?.(null, e);
}

/** Lignes de texte décrivant une case (bulle et panneau). */
export function lignesDefi(grille, id, etatTexte = "") {
  const d = grille.defis[id];
  const l = [];
  if (grille.estSommet(id)) l.push(el("div", { class: "vert gras" }, "⚑ DÉFI FINAL"));
  l.push(el("div", { class: "titre-defi" }, d.titre || "(sans titre)"));
  if (d.jeu) l.push(el("div", { class: "bleu" }, `🎮 ${d.jeu}`));
  if (etatTexte) l.push(el("div", { class: "gris petit" }, etatTexte));
  if (d.description) l.push(el("div", { class: "desc" }, d.description));
  const regles = d.conditions.filter((c) => c.trim());
  if (regles.length) l.push(el("div", { class: "contenu-defi" }, el("b", {}, "Règles :"), el("ul", {}, regles.map((c) => el("li", {}, c)))));
  return l;
}

export function placerBulle(bulle, e) {
  bulle.classList.add("visible");
  const x = Math.min(e.clientX + 16, window.innerWidth - bulle.offsetWidth - 8);
  const y = Math.min(e.clientY + 14, window.innerHeight - bulle.offsetHeight - 8);
  bulle.style.left = `${x}px`;
  bulle.style.top = `${y}px`;
}

const TEXTE_ETAT = {
  valide: "✔ Réussi",
  disponible: "Jouable",
  verrouille: "🔒 Pas jouable pour l'instant (mode chemin : seules les cases autour du dernier défi le sont)",
  cache: "Caché",
};

// ======================================================================= écran de jeu
export class VueGrille {
  /**
   * options : { mode: "solo" | "hote" | "invite", monId, agir(nom, args), exporter(), quitter(),
   *             terminer() (hôte, à plusieurs), recommencer() (solo) }
   */
  constructor(racine, options) {
    this.o = options;
    this.selection = null;
    this.toutVoir = false;
    this.finAnnoncee = false;
    this.zone = el("div", {});
    this.panneau = el("aside", { class: "panneau" });
    this.connexionEl = el("span", { class: "connexion" });
    this.infoEl = el("div", { class: "info-jeu" });
    this.bulle = el("div", { class: "bulle" });
    const voir = options.mode === "solo" && el("label", { class: "case-a-cocher petit" },
      el("input", { type: "checkbox", onchange: (e) => { this.toutVoir = e.target.checked; this.maj(this.p); } }),
      " 👁 Tout révéler (aperçu)");
    const barre = el("div", { class: "barre-jeu" },
      el("a", { href: "regles.html#grilles", target: "_blank", class: "lien" }, "Règles"),
      this.connexionEl,
      el("span", { class: "espace" }),
      voir,
      el("button", { onclick: () => this.o.exporter() }, "💾 Exporter"),
      el("button", { class: "discret", onclick: () => this.o.quitter() }, "Quitter"));
    racine.replaceChildren(el("div", { class: "jeu-grille" },
      el("main", { class: "centre-grille" }, barre, this.infoEl, el("div", { class: "defilement-grille" }, this.zone)),
      this.panneau), this.bulle);
  }

  connexion(texte, ok) {
    this.connexionEl.textContent = texte ? (ok ? "🟢 " : "🔴 ") + texte : "";
  }

  /** Équipe de ce joueur (null = spectateur). */
  get monEquipe() { return this.p.equipeDe(this.o.monId); }
  /** Équipe dont on regarde la grille. */
  get equipeVue() { return this.monEquipe ?? this.p.equipes[0].id; }

  maj(partie) {
    this.p = partie;
    const e = this.equipeVue;
    const g = partie.grille(e);
    if (this.selection && !g.defis[this.selection]) this.selection = null;
    const surb = new Set(g.estBingo ? g.lignesCompletes(partie.valides(e)).flat() : []);
    dessinerCases(this.zone, g, {
      etat: (id) => partie.etat(e, id),
      couleur: (id) => {
        const p = partie.lockout ? partie.proprietaire(id) : e;
        return partie.seul && !partie.lockout ? null : infoEquipe(p).couleur;
      },
      montrer: () => this.toutVoir,
      surbrillance: surb,
      selection: this.selection,
      clic: (id) => { this.selection = id; this.maj(this.p); },
      dblclic: (id) => this.valider(id, true),
      survol: (id, ev) => this.survol(id, ev),
    });
    this.info();
    this.dessinerPanneau();
    if (!this.defile) {
      // On commence par le bas de la grille : on y descend une fois, au premier affichage.
      this.defile = true;
      requestAnimationFrame(() => { const z = this.zone.parentElement; z.scrollTop = z.scrollHeight; });
    }
    if (partie.gagnant && !this.finAnnoncee) {
      this.finAnnoncee = true;
      this.victoire();
    }
    if (!partie.gagnant) this.finAnnoncee = false;
  }

  peutVoir(id) {
    const e = this.equipeVue;
    return this.toutVoir || this.p.etat(e, id) !== "cache";
  }

  survol(id, ev) {
    if (!id || !this.peutVoir(id)) return this.bulle.classList.remove("visible");
    const g = this.p.grille(this.equipeVue);
    this.bulle.replaceChildren(...lignesDefi(g, id, this.texteEtat(id)));
    placerBulle(this.bulle, ev);
  }

  texteEtat(id) {
    const etat = this.p.etat(this.equipeVue, id);
    if (etat === "pris") return `Prise par l'équipe ${infoEquipe(this.p.proprietaire(id)).nom}`;
    if (etat === "valide" && !this.p.seul) {
      const h = this.p.historique[this.equipeVue].find((x) => x.id === id);
      return `✔ Réussi${h?.joueur ? ` par ${h.joueur}` : ""}`;
    }
    return TEXTE_ETAT[etat] || "";
  }

  info() {
    const p = this.p;
    let t = "";
    if (p.gagnant) t = `🏆 ${p.texteGagnant()}`;
    else if (!this.monEquipe) t = `Tu regardes la partie (grille de l'équipe ${infoEquipe(this.equipeVue).nom}).`;
    else t = `Objectif : ${p.texteObjectif()}${p.lockout ? " · LOCKOUT" : ""}`;
    this.infoEl.textContent = t;
  }

  valider(id, confirmer = false) {
    if (!this.monEquipe || this.p.gagnant) return;
    const g = this.p.grille(this.equipeVue);
    if (this.p.etat(this.equipeVue, id) !== "disponible") return;
    if (confirmer && !confirm(`Valider le défi « ${g.defis[id].titre || id} » ?`)) return;
    this.o.agir("valider", [id]);
  }

  dessinerPanneau() {
    const p = this.p;
    const e = this.equipeVue;
    const g = p.grille(e);
    const blocs = [];
    blocs.push(el("h2", {}, g.nom || "Grille"));
    blocs.push(el("div", { class: "gris petit" }, g.resume(),
      !g.estBingo ? ` · ${MODES_GRILLE[p.mode].split(":")[0]}` : "",
      p.lockout ? " · lockout" : "", !p.seul && !p.lockout ? " · course" : ""));
    if (g.description) blocs.push(el("p", { class: "desc petit" }, g.description));

    // ---- défi sélectionné
    const carte = el("div", { class: "carte" });
    if (!this.selection) {
      carte.append(el("div", { class: "gris" }, "Clique une case pour voir le défi. Double-clic sur une case jouable pour la valider."));
    } else if (!this.peutVoir(this.selection)) {
      carte.append(el("div", { class: "gris" }, "🔒 Case cachée : valide une case voisine pour la révéler."));
    } else {
      const id = this.selection;
      const etat = p.etat(e, id);
      carte.append(...lignesDefi(g, id, this.texteEtat(id)));
      const actions = el("div", { class: "rangee" });
      if (this.monEquipe && !p.gagnant && etat === "disponible") {
        actions.append(el("button", { class: "ok gros", onclick: () => this.valider(id) }, "✔ Défi réussi !"));
      }
      if (this.monEquipe && g.estBingo && etat === "valide" && (!p.gagnant || p.seul)) {
        actions.append(el("button", { onclick: () => {
          if (confirm(`Décocher « ${g.defis[id].titre || id} » ?`)) this.o.agir("annuler", [id]);
        } }, "Décocher"));
      }
      if (actions.children.length) carte.append(actions);
    }
    blocs.push(carte);

    if (this.monEquipe && !g.estBingo && p.historique[e].length && (!p.gagnant || p.seul)) {
      blocs.push(el("button", { onclick: () => {
        const der = g.defis[p.dernier(e)];
        if (confirm(`Annuler la dernière validation (« ${der.titre || der.id} ») ?`)) this.o.agir("annuler", [null]);
      } }, "↶ Annuler la dernière validation"));
    }

    // ---- équipes
    if (!p.seul) {
      blocs.push(el("h3", {}, "Équipes"));
      blocs.push(el("ul", { class: "liste-equipes" }, p.equipes.map((x) => {
        const info = infoEquipe(x.id);
        const moi = x.id === this.monEquipe;
        return el("li", { class: moi ? "moi" : "" },
          el("span", { class: "pastille", style: `background:${info.couleur}` }),
          el("div", {},
            el("b", {}, `${info.nom}${moi ? " (toi)" : ""}`), " ",
            el("span", { class: "gris petit" }, p.membres(x.id).join(", ") || "personne"),
            el("div", { class: "petit" }, p.avancement(x.id),
              p.gagnant?.includes(x.id) ? " 🏆" : "")));
      })));
      if (p.lockout && !p.gagnant) {
        blocs.push(el("p", { class: "gris petit" }, `Lockout : une case prise est bloquée pour les autres. Si plus personne ne peut faire ${p.texteObjectif()}, le plus de cases gagne.`));
      }
    } else {
      blocs.push(el("p", {}, el("b", {}, "Avancement : "), p.avancement(e)));
    }

    // ---- historique
    blocs.push(el("h3", {}, "Historique"));
    blocs.push(this.historique());

    // ---- fin
    const boutons = el("div", { class: "rangee" });
    if (this.o.terminer && !p.seul && !p.gagnant) {
      boutons.append(el("button", { onclick: () => {
        if (confirm("Terminer la partie maintenant ?\n\nL'équipe qui a réussi le plus de défis gagne.")) this.o.terminer();
      } }, "🏁 Terminer la partie"));
    }
    if (this.o.recommencer) {
      boutons.append(el("button", { class: "discret", onclick: () => {
        if (confirm("Recommencer la grille à zéro ?")) this.o.recommencer();
      } }, "Recommencer la grille"));
    }
    if (boutons.children.length) blocs.push(boutons);
    this.panneau.replaceChildren(...blocs);
  }

  historique() {
    const p = this.p;
    const lignes = [];
    for (const x of p.equipes) {
      const g = p.grille(x.id);
      for (const h of p.historique[x.id]) {
        // En course, on ne voit pas les défis des autres équipes, seulement qu'elles avancent.
        const voir = x.id === this.equipeVue || p.lockout;
        const quoi = voir ? `« ${g.defis[h.id].titre || h.id} »` : g.estBingo ? "une case" : `un défi (ligne ${g.defis[h.id].ligne + 1})`;
        const qui = p.seul ? "" : `${h.joueur || "?"} (${infoEquipe(x.id).nom}) `;
        lignes.push({ date: h.date, k: lignes.length, texte: `${qui}${p.seul ? "Réussi" : "a réussi"} ${quoi}` });
      }
    }
    lignes.sort((a, b) => b.date.localeCompare(a.date) || b.k - a.k);
    if (!lignes.length) return el("p", { class: "gris petit" }, "Aucun défi réussi pour l'instant.");
    return el("ol", { class: "historique-grille", reversed: true },
      lignes.map((l) => el("li", {}, el("span", { class: "gris" }, `${l.date.slice(11)} `), l.texte)));
  }

  victoire() {
    const p = this.p;
    const fond = el("div", { class: "modale-fond" });
    const raison = { bloque: "Plus personne ne pouvait faire ses lignes : le plus de cases gagne.", manuel: "Partie terminée par l'hôte : le plus de défis réussis gagne." }[p.fin];
    fond.append(el("div", { class: "modale" },
      el("h2", {}, `🏆 ${p.texteGagnant()}`),
      raison && el("p", { class: "gris" }, raison),
      !p.seul && el("ul", { class: "etat-salon" }, p.equipes.map((x) => el("li", {}, `${infoEquipe(x.id).nom} : ${p.avancement(x.id)}`))),
      el("div", { class: "rangee" },
        el("button", { onclick: () => fond.remove() }, "Voir la grille"),
        el("button", { onclick: () => this.o.exporter() }, "💾 Exporter"))));
    document.body.append(fond);
  }
}
