// Grilles de défis (Pyramide, Colonnes, Bingo) : configuration, solo, salons à plusieurs
// (jusqu'à 4 joueurs, en équipes) et pilotage de la partie. L'hôte fait tourner la partie :
// les invités envoient leurs actions, l'hôte renvoie l'état complet à tout le monde.
import { el, telecharger, choisirJSON, chargerDonnee, toast, GRILLES_DEMO, pseudo } from "./commun.js";
import { Grille, PartieGrille, verifierGrille, ACTIONS_GRILLE, MODES_GRILLE, EQUIPES, infoEquipe, MAX_JOUEURS, Refus } from "./grille.js";
import { Connexion, nouveauCode } from "./reseau.js";
import { VueGrille } from "./vue_grille.js";

const CLE_SOLO = "chestquest_grille_solo";
const ID_HOTE = "hote";
const ID_SOLO = "solo";

let ctx; // fourni par app.js : { ecran(...), accueil(), session(v) }
const G = {
  mode: null,        // "solo" | "hote" | "invite"
  partie: null,
  vue: null,
  cx: null,
  code: null,
  monId: null,
  lobby: null,       // { cfg, joueurs: [{ id, nom, equipe, grille }] }
  presents: new Set(), // hôte : ids des invités connectés
  hotePresent: false,  // invité
};

export function initGrilles(c) { ctx = c; }

export function arreterGrille() {
  G.cx?.fermer();
  Object.assign(G, { mode: null, partie: null, vue: null, cx: null, code: null, monId: null, lobby: null, presents: new Set(), hotePresent: false });
}

export function sauvegardeSolo() {
  try {
    const d = JSON.parse(localStorage.getItem(CLE_SOLO));
    return d ? PartieGrille.depuisDict(d) : null;
  } catch { return null; }
}

const nomOuDefaut = (n, i) => (n || "").trim().slice(0, 24) || `Joueur ${i}`;

// ==================================================================== choix d'une grille
/** Menu déroulant : grilles de démo + "fichier…". Renvoie { element, valeur() (dict ou null), pret }. */
export function selecteurGrille(onChange = () => {}) {
  let perso = null;
  const select = el("select", {},
    GRILLES_DEMO.map((d) => el("option", { value: d.fichier }, d.nom)),
    el("option", { value: "@fichier" }, "📄 Charger mon fichier de grille…"));
  const cache = {};
  let courant = null;
  const charger = async () => {
    if (select.value === "@fichier") {
      try {
        const data = await choisirJSON();
        if (data) {
          perso = verifierGrille(data);
          let opt = select.querySelector('option[value="@perso"]');
          if (!opt) { opt = el("option", { value: "@perso" }); select.prepend(opt); }
          opt.textContent = `📄 ${perso.nom || "Ma grille"}`;
          select.value = "@perso";
        } else select.value = perso ? "@perso" : GRILLES_DEMO[0].fichier;
      } catch (e) {
        toast(e.message, "erreur");
        select.value = perso ? "@perso" : GRILLES_DEMO[0].fichier;
      }
    }
    if (select.value === "@perso") courant = perso;
    else {
      try { courant = cache[select.value] ??= verifierGrille(await chargerDonnee(select.value)); } catch (e) { toast(e.message, "erreur"); courant = null; }
    }
    onChange(courant);
  };
  select.addEventListener("change", charger);
  const pret = charger();
  return { element: select, valeur: () => courant, pret };
}

function texteGrille(d) {
  if (!d) return "";
  const g = new Grille(d);
  const jeux = g.jeux();
  const vides = g.casesSansTitre().length;
  return `${g.resume()}${jeux.length ? ` · ${jeux.length > 3 ? `${jeux.length} jeux` : jeux.join(", ")}` : ""}${vides ? ` · ⚠ ${vides} case(s) sans titre` : ""}`;
}

// ==================================================================== configuration
export function configGrille(mode) {
  const enLigne = mode === "hote";
  let sauvegarde = null;
  const resume = el("div", { class: "petit gris" });
  const blocMode = el("div", { class: "champ" });
  const blocBingo = el("div", { class: "champ" });
  const choixMode = el("select", {}, Object.entries(MODES_GRILLE).map(([k, v]) => el("option", { value: k }, v)));
  const objectif = el("select", {}, el("option", { value: "lignes" }, "Faire X ligne(s) (rangée, colonne ou diagonale)"), el("option", { value: "carton" }, "Carton plein (toutes les cases)"));
  const nbLignes = el("input", { type: "number", min: 1, max: 26, value: 1, style: "width:70px" });
  const commune = el("input", { type: "checkbox", checked: true });
  const lockout = el("input", { type: "checkbox" });
  const ligneLockout = el("label", { class: "case-a-cocher" }, lockout, " LOCKOUT : une seule grille partagée. Une case prise par une équipe est bloquée pour les autres. Gagne la première équipe à faire X lignes ; si plus personne ne peut, le plus de cases gagne.");
  const nom = el("input", { value: pseudo(), maxlength: 24, placeholder: "Ton nom" });
  const infoSauv = el("div", { class: "petit gris" });
  const blocNouvelle = el("div", { class: "colonne" });

  const maj = () => {
    const d = sel.valeur();
    resume.textContent = texteGrille(d);
    const bingo = d?.type === "bingo";
    blocMode.hidden = bingo;
    blocBingo.hidden = !bingo;
    ligneLockout.hidden = !enLigne || !bingo || !commune.checked;
    const lo = lockout.checked && !ligneLockout.hidden;
    objectif.querySelector('option[value="carton"]').disabled = lo;
    if (lo) objectif.value = "lignes";
    nbLignes.hidden = objectif.value !== "lignes";
    if (bingo) nbLignes.max = new Grille(d).lignesBingo().length;
  };
  const sel = selecteurGrille((d) => { if (d) choixMode.value = d.mode; maj(); });
  [objectif, commune, lockout].forEach((x) => x.addEventListener("change", maj));

  blocMode.append(el("label", {}, "Mode"), choixMode);
  blocBingo.append(el("label", {}, "Objectif du bingo"), el("div", { class: "rangee" }, objectif, nbLignes));
  blocNouvelle.append(
    el("div", { class: "champ" }, el("label", {}, enLigne ? "Ta grille" : "Grille"), sel.element, resume),
    blocMode, blocBingo,
    enLigne && el("label", { class: "case-a-cocher" }, commune, " Grille commune : tout le monde joue la même grille. Sinon chaque équipe envoie la sienne (chacun son jeu), du même type et de la même taille."),
    ligneLockout,
    el("p", { class: "petit" }, el("a", { href: "editeur.html?grille=1", target: "_blank" }, "✏️ Créer ma grille dans l'éditeur")));

  const choixSauv = el("button", { onclick: async () => {
    try {
      const data = await choisirJSON();
      if (!data) return;
      sauvegarde = PartieGrille.depuisDict(data);
      if (!enLigne && !sauvegarde.seul) throw new Refus("Cette sauvegarde est une partie à plusieurs : reprends-la en créant un salon.");
      infoSauv.textContent = `Sauvegarde chargée : ${sauvegarde.grille(sauvegarde.equipes[0].id).resume()}, ${sauvegarde.equipes.length} équipe(s)${sauvegarde.gagnant ? " (partie terminée)" : ""}.`;
      blocNouvelle.classList.add("desactive");
      annuler.hidden = false;
    } catch (e) { sauvegarde = null; toast(e.message, "erreur"); }
  } }, "📂 Charger une sauvegarde…");
  const annuler = el("button", { class: "discret", hidden: true, onclick: () => {
    sauvegarde = null; infoSauv.textContent = ""; blocNouvelle.classList.remove("desactive"); annuler.hidden = true;
  } }, "Annuler la sauvegarde");

  const valider = async () => {
    await sel.pret;
    if (enLigne && !nom.value.trim()) return toast("Donne ton nom (les autres joueurs le verront).", "erreur");
    if (enLigne) pseudo(nom.value);
    if (!sauvegarde && !sel.valeur()) return toast("Choisis une grille.", "erreur");
    const cfg = {
      grille: sel.valeur(), commune: enLigne ? commune.checked : true,
      lockout: !ligneLockout.hidden && lockout.checked, objectif: objectif.value,
      lignes_requises: Number(nbLignes.value) || 1, mode: choixMode.value,
      sauvegarde: sauvegarde ? sauvegarde.versDict() : null,
    };
    if (!enLigne) {
      let p;
      try {
        if (sauvegarde) {
          p = sauvegarde;
          p.placerJoueurs({ [ID_SOLO]: { nom: pseudo() || "Moi", equipe: p.equipes[0].id } });
        } else {
          p = new PartieGrille({ grilles: { 1: cfg.grille }, equipes: [{ id: "1", joueurs: [ID_SOLO] }],
            joueurs: { [ID_SOLO]: { nom: pseudo() || "Moi", equipe: "1" } }, ...cfg });
        }
      } catch (e) { return toast(e.message, "erreur"); }
      return lancerSolo(p);
    }
    creerSalon(cfg, nom.value.trim());
  };

  ctx.ecran(el("div", { class: "formulaire" },
    el("h1", {}, enLigne ? "Créer un salon de grille" : "Grille en solo"),
    el("p", { class: "gris" }, enLigne
      ? "Pyramide, Colonnes ou Bingo, jusqu'à 4 joueurs. Dans le salon, tu répartis les joueurs en équipes : chacun pour soi, en coop, ou 2 contre 2."
      : "Pyramide, Colonnes ou Bingo, tout seul. Ta progression est gardée dans ce navigateur."),
    enLigne && el("div", { class: "champ" }, el("label", {}, "Ton nom"), nom),
    el("fieldset", {}, el("legend", {}, "Nouvelle partie"), blocNouvelle),
    el("fieldset", {}, el("legend", {}, "…ou reprendre une partie exportée"),
      el("p", { class: "petit gris" }, "La sauvegarde contient déjà les grilles, les équipes et les options."),
      el("div", { class: "rangee" }, choixSauv, annuler), infoSauv),
    el("div", { class: "rangee" },
      el("button", { class: "discret", onclick: () => ctx.accueil() }, "← Retour"),
      el("button", { class: "gros", onclick: valider }, enLigne ? "Créer le salon" : "▶ Jouer"))));
}

// ==================================================================== partie (commun)
function exporter() {
  if (!G.partie) return;
  const d = new Date();
  const z = (n) => String(n).padStart(2, "0");
  telecharger(`chestquest_grille_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}.json`, G.partie.versDict());
}

function quitter(direct = false) {
  if (G.mode === "solo") { arreterGrille(); return ctx.accueil(); }
  if (!direct && !confirm("Quitter la partie ?\n\nPense à l'exporter si tu veux la reprendre plus tard.")) return;
  ctx.session(null);
  arreterGrille();
  ctx.accueil();
}

function ecranJeu() {
  const racine = el("div", {});
  ctx.ecran(racine);
  const o = { mode: G.mode, monId: G.monId, agir, exporter, quitter };
  if (G.mode === "hote") o.terminer = () => { try { G.partie.terminer(); } catch (e) { toast(e.message, "erreur"); } diffuser(); };
  if (G.mode === "solo") o.recommencer = () => { G.partie.recommencer(); diffuser(); };
  G.vue = new VueGrille(racine, o);
  G.vue.maj(G.partie);
  majConnexion();
}

function agir(nom, args) {
  if (G.mode === "invite") {
    if (!G.cx?.envoyer({ t: "action", nom, args })) toast("Pas connecté au salon.", "erreur");
    return;
  }
  const refus = executer(G.monId, nom, args);
  if (refus) toast(refus, "erreur");
}

function executer(joueur, nom, args) {
  try {
    ACTIONS_GRILLE[nom](G.partie, joueur, ...args);
  } catch (e) {
    if (!(e instanceof Refus)) console.error(e);
    return e.message;
  } finally {
    diffuser();
  }
  return null;
}

function diffuser() {
  G.vue?.maj(G.partie);
  if (G.mode === "solo" && G.partie) {
    try { localStorage.setItem(CLE_SOLO, JSON.stringify(G.partie.versDict())); } catch { /* quota */ }
  }
  if (G.mode === "hote" && G.partie) G.cx?.envoyer({ t: "etat", genre: "grille", etat: G.partie.versDict() });
}

function majConnexion() {
  if (!G.vue || G.mode === "solo") return;
  if (G.mode === "hote") {
    const n = [...G.presents].filter((id) => G.partie?.joueurs[id]).length;
    const total = Object.keys(G.partie?.joueurs || {}).length - 1;
    G.vue.connexion(`${n}/${total} joueur${total > 1 ? "s" : ""} connecté${n > 1 ? "s" : ""}`, n === total);
  } else G.vue.connexion(G.hotePresent ? "Hôte connecté" : "Hôte absent", G.hotePresent);
}

// ==================================================================== solo
function lancerSolo(p) {
  arreterGrille();
  G.mode = "solo";
  G.monId = ID_SOLO;
  G.partie = p;
  diffuser();
  ecranJeu();
}

export function reprendreSolo() {
  const p = sauvegardeSolo();
  if (!p) return toast("Pas de grille solo à reprendre.", "erreur");
  p.placerJoueurs({ [ID_SOLO]: { nom: pseudo() || "Moi", equipe: p.equipes[0].id } });
  lancerSolo(p);
}

export function oublierSolo() { localStorage.removeItem(CLE_SOLO); }

// ==================================================================== hôte
function handlersHote(surErreur) {
  return { message: messageHote, etat: etatConnexion, erreur: surErreur };
}

function creerSalon(cfg, nomHote, essai = 0) {
  arreterGrille();
  G.mode = "hote";
  G.monId = ID_HOTE;
  G.code = nouveauCode();
  const sauv = cfg.sauvegarde && PartieGrille.depuisDict(cfg.sauvegarde);
  G.lobby = { cfg, joueurs: [{ id: ID_HOTE, nom: nomHote, equipe: sauv ? sauv.equipes[0].id : "1", grille: null }] };
  G.cx = new Connexion(G.code, "hote", true, handlersHote((texte, code) => {
    if (code === "pris" && essai < 5) return creerSalon(cfg, nomHote, essai + 1);
    toast(texte, "erreur");
    if (!G.partie) { arreterGrille(); ctx.accueil(); }
  }), { max: MAX_JOUEURS - 1 });
  ctx.session({ code: G.code, role: "hote", genre: "grille" });
  ecranSalonHote();
}

export function reprendreHoteGrille(code) {
  arreterGrille();
  G.mode = "hote";
  G.monId = ID_HOTE;
  G.code = code;
  G.cx = new Connexion(code, "hote", false, handlersHote((texte) => {
    toast(texte, "erreur"); ctx.session(null); arreterGrille(); ctx.accueil();
  }), { max: MAX_JOUEURS - 1 });
  ctx.ecran(el("div", { class: "formulaire" }, el("h1", {}, `Salon ${code}`), el("p", {}, "Reconnexion…")));
}

function equipesPossibles() {
  const s = G.lobby.cfg.sauvegarde;
  return s ? s.equipes.map((e) => e.id) : EQUIPES.map((e) => e.id);
}

function diffuserSalon() {
  if (!G.lobby) return;
  G.cx?.envoyer({ t: "salon", genre: "grille", code: G.code, lobby: G.lobby });
  if (!G.partie) ecranSalonHote();
}

function messageHote(m) {
  if (m.t === "presence") {
    G.presents = new Set(m.joueurs || []);
    if (G.partie) majConnexion();
    else if (G.lobby) ecranSalonHote();
  } else if (m.t === "reprise") {
    if (G.partie || G.lobby) return; // simple reconnexion
    const memo = m.memo;
    if (memo?.genre !== "grille") {
      toast("Rien à reprendre dans ce salon.", "erreur");
      ctx.session(null); arreterGrille(); ctx.accueil();
    } else if (memo.t === "etat") {
      G.partie = PartieGrille.depuisDict(memo.etat);
      ecranJeu();
      diffuser();
    } else {
      G.lobby = memo.lobby;
      diffuserSalon();
    }
  } else if (m.t === "bonjour") {
    if (!m.de) return;
    if (G.partie) {
      const j = G.partie.joueurs[m.de];
      if (j && m.nom) j.nom = nomOuDefaut(m.nom, 0);
      return diffuser();
    }
    if (!G.lobby) return;
    let j = G.lobby.joueurs.find((x) => x.id === m.de);
    if (!j) {
      if (G.lobby.joueurs.length >= MAX_JOUEURS) return G.cx.envoyer({ t: "refus", a: m.de, message: "Le salon est plein (4 joueurs maximum)." });
      const pris = new Set(G.lobby.joueurs.map((x) => x.equipe));
      const possibles = equipesPossibles();
      j = { id: m.de, nom: nomOuDefaut(m.nom, G.lobby.joueurs.length + 1), equipe: possibles.find((e) => !pris.has(e)) || possibles[0], grille: null };
      G.lobby.joueurs.push(j);
    } else if (m.nom) j.nom = nomOuDefaut(m.nom, 0);
    diffuserSalon();
  } else if (m.t === "nom") {
    const j = G.lobby?.joueurs.find((x) => x.id === m.de);
    if (j) j.nom = nomOuDefaut(m.nom, 0);
    if (G.partie?.joueurs[m.de]) { G.partie.joueurs[m.de].nom = nomOuDefaut(m.nom, 0); diffuser(); }
    if (!G.partie) diffuserSalon();
  } else if (m.t === "grille") {
    if (G.partie || !G.lobby) return;
    const j = G.lobby.joueurs.find((x) => x.id === m.de);
    if (!j) return;
    try {
      const d = verifierGrille(m.grille);
      const ref = new Grille(G.lobby.cfg.grille);
      if (new Grille(d).signature() !== ref.signature()) throw new Refus(`La grille doit être une ${ref.resume()}.`);
      j.grille = d;
      toast(`${j.nom} a envoyé sa grille.`);
    } catch (e) {
      G.cx.envoyer({ t: "refus", a: m.de, message: e.message });
    }
    diffuserSalon();
  } else if (m.t === "action") {
    if (!G.partie || !ACTIONS_GRILLE[m.nom] || !Array.isArray(m.args) || !m.de) return;
    const refus = executer(m.de, m.nom, m.args.slice(0, 1));
    if (refus) G.cx.envoyer({ t: "refus", a: m.de, message: refus });
  }
}

function etatConnexion(texte, ok) {
  if (G.vue) {
    if (ok) majConnexion(); else G.vue.connexion(texte, false);
  } else {
    const s = document.querySelector("#etat-cx");
    if (s) s.textContent = ok ? "" : texte;
  }
}

/** Ce qui empêche de lancer (liste vide = prêt). */
function problemes() {
  const L = G.lobby;
  const c = L.cfg;
  const pb = [];
  const invites = L.joueurs.filter((j) => j.id !== ID_HOTE);
  if (!invites.some((j) => G.presents.has(j.id))) pb.push("Il faut au moins un autre joueur connecté.");
  if (!c.sauvegarde && !c.commune) {
    for (const e of [...new Set(L.joueurs.map((j) => j.equipe))]) {
      if (!grilleEquipe(e)) pb.push(`L'équipe ${infoEquipe(e).nom} n'a pas de grille : un de ses joueurs doit envoyer la sienne.`);
    }
  }
  return pb;
}

/** Grille de l'équipe e (grilles différentes) : celle du premier membre qui en a une (l'hôte d'abord). */
function grilleEquipe(e) {
  const L = G.lobby;
  for (const j of L.joueurs) {
    if (j.equipe !== e) continue;
    const d = j.id === ID_HOTE ? L.cfg.grille : j.grille;
    if (d) return d;
  }
  return null;
}

function lancerHote() {
  const L = G.lobby;
  const c = L.cfg;
  const pb = problemes();
  if (pb.length) return toast(pb[0], "erreur");
  const joueurs = Object.fromEntries(L.joueurs.map((j, i) => [j.id, { nom: nomOuDefaut(j.nom, i + 1), equipe: j.equipe }]));
  let p;
  try {
    if (c.sauvegarde) {
      p = PartieGrille.depuisDict(c.sauvegarde);
      p.placerJoueurs(joueurs);
    } else {
      const ids = [...new Set(L.joueurs.map((j) => j.equipe))].sort();
      const equipes = ids.map((id) => ({ id, joueurs: L.joueurs.filter((j) => j.equipe === id).map((j) => j.id) }));
      const grilles = Object.fromEntries(ids.map((id) => [id, c.commune ? c.grille : grilleEquipe(id)]));
      p = new PartieGrille({ grilles, equipes, joueurs, commune: c.commune, lockout: c.lockout,
        objectif: c.objectif, lignes_requises: c.lignes_requises, mode: c.mode });
      if (c.lockout && !p.lockout) toast("Une seule équipe : pas de lockout, vous jouez en coop.");
    }
  } catch (e) { return toast(e.message, "erreur"); }
  G.partie = p;
  ecranJeu();
  diffuser();
}

function repartir(genre) {
  const L = G.lobby;
  const possibles = equipesPossibles();
  L.joueurs.forEach((j, i) => {
    if (genre === "seul") j.equipe = possibles[i % possibles.length];
    else if (genre === "coop") j.equipe = possibles[0];
    else j.equipe = possibles[Math.floor(i / 2) % possibles.length];
  });
  diffuserSalon();
}

function lignesOptions(c, g) {
  const l = [];
  if (c.sauvegarde) {
    const s = PartieGrille.depuisDict(c.sauvegarde);
    l.push(`Reprise d'une partie sauvegardée : ${s.grille(s.equipes[0].id).resume()}, ${s.equipes.length} équipe(s).`);
    l.push(`Objectif : ${s.texteObjectif()}${s.lockout ? " · lockout" : ""}.`);
    return l;
  }
  l.push(c.commune ? `Grille commune : ${g.nom} — ${g.resume()}.` : `Chaque équipe joue sa grille : ${g.resume()} obligatoire.`);
  if (g.estBingo) l.push(`Objectif : ${c.objectif === "carton" ? "carton plein" : `${c.lignes_requises} ligne(s)`}.${c.lockout ? " LOCKOUT (case prise = bloquée pour les autres)." : " Course."}`);
  else l.push(`Objectif : un défi ⚑ du haut. ${MODES_GRILLE[c.mode].split(":")[0]}. Course.`);
  return l;
}

function ecranSalonHote() {
  const L = G.lobby;
  const c = L.cfg;
  const g = new Grille(c.sauvegarde ? Object.values(c.sauvegarde.grilles)[0] : c.grille);
  const lien = `${location.origin}${location.pathname}?salon=${G.code}`;
  const possibles = equipesPossibles();
  const pb = problemes();
  const lignes = L.joueurs.map((j) => {
    const present = j.id === ID_HOTE || G.presents.has(j.id);
    const choix = el("select", { onchange: (e) => { j.equipe = e.target.value; diffuserSalon(); } },
      possibles.map((id) => el("option", { value: id, selected: id === j.equipe }, `Équipe ${infoEquipe(id).nom}`)));
    const grilleTxt = c.sauvegarde || c.commune ? null
      : j.id === ID_HOTE ? `✔ ${c.grille.nom}` : j.grille ? `✔ ${j.grille.nom}` : "… pas encore de grille";
    return el("tr", {},
      el("td", {}, el("span", { class: "pastille", style: `background:${infoEquipe(j.equipe).couleur}` }), " ", el("b", {}, j.nom), j.id === ID_HOTE ? " (toi)" : ""),
      el("td", {}, choix),
      grilleTxt !== null && el("td", { class: "petit" }, grilleTxt),
      el("td", { class: present ? "vert petit" : "gris petit" }, present ? "connecté" : "absent"),
      el("td", {}, j.id !== ID_HOTE && !present && el("button", { class: "discret", title: "Retirer ce joueur", onclick: () => {
        L.joueurs = L.joueurs.filter((x) => x !== j); diffuserSalon();
      } }, "✖")));
  });
  ctx.ecran(el("div", { class: "formulaire salon" },
    el("h1", {}, "Salon de grille créé"),
    el("p", {}, `Donne ce code aux autres joueurs (${MAX_JOUEURS} joueurs maximum, toi compris) :`),
    el("div", { class: "grand-code" }, G.code),
    el("div", { class: "rangee centre" },
      el("button", { onclick: () => navigator.clipboard?.writeText(G.code).then(() => toast("Code copié.")) }, "📋 Copier le code"),
      el("button", { onclick: () => navigator.clipboard?.writeText(lien).then(() => toast("Lien copié.")) }, "🔗 Copier le lien")),
    el("ul", { class: "etat-salon" }, lignesOptions(c, g).map((t) => el("li", {}, t))),
    el("fieldset", {}, el("legend", {}, `Joueurs et équipes (${L.joueurs.length}/${MAX_JOUEURS})`),
      el("table", { class: "table-joueurs" }, lignes),
      !c.sauvegarde && el("div", { class: "rangee centre" },
        el("button", { onclick: () => repartir("seul") }, "Chacun pour soi"),
        el("button", { onclick: () => repartir("coop") }, "Tous ensemble (coop)"),
        el("button", { onclick: () => repartir("deux") }, "2 contre 2")),
      el("p", { class: "petit gris" }, "Une équipe joue en coop : une seule progression, chaque membre peut valider.")),
    pb.length ? el("ul", { class: "etat-salon gris" }, pb.map((t) => el("li", {}, `… ${t}`))) : el("p", { class: "vert" }, "✔ Tout le monde est prêt."),
    el("p", { id: "etat-cx", class: "rouge petit" }),
    el("div", { class: "rangee" },
      el("button", { class: "discret", onclick: () => quitter() }, "Fermer le salon"),
      el("button", { class: "gros", disabled: pb.length > 0, onclick: lancerHote }, "▶ Lancer la partie"))));
}

// ==================================================================== invité
/** Appelé par app.js quand le salon rejoint est un salon de grille. */
export function prendreInvite(cx, code, id, premierMessage, hotePresent) {
  G.cx?.fermer?.();
  Object.assign(G, { mode: "invite", partie: null, vue: null, cx, code, monId: id, lobby: null, hotePresent });
  cx.h = { message: messageInvite, etat: etatConnexion, erreur: (texte) => { toast(texte, "erreur"); ctx.session(null); arreterGrille(); ctx.accueil(); } };
  ctx.session({ code, role: "invite", id, genre: "grille" });
  messageInvite(premierMessage);
}

function messageInvite(m) {
  if (m.t === "presence") {
    G.hotePresent = m.autre;
    if (m.autre) G.cx.envoyer({ t: "bonjour", nom: pseudo() });
    if (G.vue) majConnexion(); else ecranSalonInvite();
  } else if (m.t === "salon") {
    G.lobby = m.lobby;
    if (!G.vue) ecranSalonInvite();
  } else if (m.t === "etat") {
    G.partie = PartieGrille.depuisDict(m.etat);
    if (!G.vue) ecranJeu(); else G.vue.maj(G.partie);
  } else if (m.t === "refus") {
    toast(m.message, "erreur");
  }
}

function ecranSalonInvite() {
  const L = G.lobby;
  const blocs = [el("h1", {}, `Salon ${G.code}`)];
  if (!G.hotePresent) blocs.push(el("p", { class: "gris" }, "… En attente de l'hôte"));
  if (!L) blocs.push(el("p", { class: "gris" }, "Connexion au salon…"));
  else {
    const c = L.cfg;
    const g = new Grille(c.sauvegarde ? Object.values(c.sauvegarde.grilles)[0] : c.grille);
    const moi = L.joueurs.find((j) => j.id === G.monId);
    const champNom = el("input", { value: moi?.nom || pseudo(), maxlength: 24 });
    blocs.push(el("div", { class: "rangee centre" }, el("label", {}, "Ton nom "), champNom,
      el("button", { onclick: () => {
        if (!champNom.value.trim()) return toast("Donne un nom.", "erreur");
        pseudo(champNom.value);
        G.cx.envoyer({ t: "nom", nom: champNom.value.trim() });
      } }, "Changer")));
    blocs.push(el("ul", { class: "etat-salon" }, lignesOptions(c, g).map((t) => el("li", {}, t))));
    blocs.push(el("fieldset", {}, el("legend", {}, "Joueurs et équipes (l'hôte les répartit)"),
      el("ul", { class: "etat-salon" }, L.joueurs.map((j) => el("li", { class: j.id === G.monId ? "gras" : "" },
        el("span", { class: "pastille", style: `background:${infoEquipe(j.equipe).couleur}` }), ` ${j.nom}${j.id === G.monId ? " (toi)" : ""} — équipe ${infoEquipe(j.equipe).nom}`,
        !c.commune && !c.sauvegarde && el("span", { class: "gris petit" }, j.id === "hote" ? ` · ${c.grille.nom}` : j.grille ? ` · ${j.grille.nom}` : " · pas de grille"))))));
    if (!c.commune && !c.sauvegarde) {
      const sel = selecteurGrille();
      blocs.push(el("fieldset", {}, el("legend", {}, "Ta grille"),
        el("p", { class: "petit gris" }, `Obligatoire : ${g.resume()}. Il suffit d'une grille par équipe.`),
        moi?.grille && el("p", { class: "vert" }, `✔ Envoyée : ${moi.grille.nom}`),
        el("div", { class: "rangee" }, sel.element,
          el("button", { onclick: async () => {
            await sel.pret;
            const d = sel.valeur();
            if (!d) return toast("Choisis une grille.", "erreur");
            if (new Grille(d).signature() !== g.signature()) return toast(`Il faut une ${g.resume()}.`, "erreur");
            G.cx.envoyer({ t: "grille", grille: d });
          } }, "Envoyer ma grille")),
        el("p", { class: "petit" }, el("a", { href: "editeur.html?grille=1", target: "_blank" }, "✏️ Créer ma grille dans l'éditeur"))));
    }
    blocs.push(el("p", { class: "gris" }, "… L'hôte va lancer la partie."));
  }
  blocs.push(el("p", { id: "etat-cx", class: "rouge petit" }),
    el("button", { class: "discret", onclick: () => quitter(true) }, "Quitter le salon"));
  ctx.ecran(el("div", { class: "formulaire salon" }, blocs));
}
