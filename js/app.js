// Accueil, configuration, salon en ligne et pilotage de la partie d'échecs.
// Les grilles (Pyramide, Colonnes, Bingo) sont dans app_grille.js.
import { $, el, telecharger, choisirJSON, chargerDonnee, LISTES_DEMO, toast, pseudo } from "./commun.js";
import { Partie, Refus, ACTIONS, COULEURS, autre, verifierListe } from "./moteur.js";
import { Connexion, nouveauCode, codeValide, nouvelId } from "./reseau.js";
import { VueJeu } from "./jeu.js";
import { initGrilles, arreterGrille, configGrille, reprendreHoteGrille, prendreInvite, sauvegardeSolo, reprendreSolo, oublierSolo } from "./app_grille.js";

const CLE_SESSION = "chestquest_session";
const app = $("#app");

const E = {
  mode: null,          // "local" | "hote" | "invite"
  partie: null,
  vue: null,
  cx: null,            // Connexion
  code: null,
  couleurHote: "b",
  autrePresent: false,
  config: null,        // côté hôte : { listeHote, listeInvite, commun, modeMalus, modeBonus, sauvegarde }
  infoSalon: null,     // côté invité : dernier message "salon"
  generiques: null,
};

const couleurInvite = () => autre(E.couleurHote);

async function generiques() {
  if (!E.generiques) {
    try { E.generiques = await chargerDonnee("generiques.json"); } catch { E.generiques = { malus: {}, aides: {} }; }
  }
  return E.generiques;
}

function session(valeur) {
  if (valeur === undefined) {
    try {
      const s = JSON.parse(localStorage.getItem(CLE_SESSION));
      return s && Date.now() - s.date < 48 * 3600 * 1000 ? s : null;
    } catch { return null; }
  }
  if (valeur === null) localStorage.removeItem(CLE_SESSION);
  else localStorage.setItem(CLE_SESSION, JSON.stringify({ ...valeur, date: Date.now() }));
}

function arreterConnexion() {
  E.cx?.fermer();
  E.cx = null;
}

function ecran(...enfants) {
  document.querySelectorAll(".modale-fond").forEach((m) => m.remove());
  app.replaceChildren(...enfants);
}

initGrilles({ ecran, accueil: () => accueil(), session });

// ==================================================================== accueil
function accueil() {
  arreterConnexion();
  arreterGrille();
  Object.assign(E, { mode: null, partie: null, vue: null, code: null, config: null, infoSalon: null, autrePresent: false });
  const s = session();
  const solo = sauvegardeSolo();
  const champCode = el("input", { class: "code", maxlength: 5, placeholder: "CODE", autocomplete: "off",
    oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } });
  const rejoindreClic = () => {
    const code = champCode.value.trim();
    if (!codeValide(code)) return toast("Le code fait 5 caractères (lettres et chiffres).", "erreur");
    rejoindre(code);
  };
  champCode.addEventListener("keydown", (e) => e.key === "Enter" && rejoindreClic());
  ecran(el("div", { class: "accueil" },
    el("h1", {}, "♚︎ ChestQuest"),
    el("p", { class: "accroche" }, "Des défis gaming en temps réel : les échecs, où chaque pièce se déplace en réussissant un défi, et les grilles (Pyramide, Colonnes, Bingo), seul ou jusqu'à 4 joueurs."),
    s && el("div", { class: "carte-accueil reprise" },
      el("h2", {}, "Reprendre"),
      el("p", {}, `Salon ${s.genre === "grille" ? "de grille " : ""}${s.code} (${s.role === "hote" ? "hôte" : "invité"})`),
      el("div", { class: "rangee" },
        el("button", { class: "gros", onclick: () => {
          if (s.role !== "hote") rejoindre(s.code, true);
          else if (s.genre === "grille") reprendreHoteGrille(s.code);
          else reprendreHote(s.code);
        } }, "▶ Reprendre"),
        el("button", { class: "discret", onclick: () => { session(null); accueil(); } }, "Oublier"))),
    el("h2", { class: "titre-section" }, "♚︎ Échecs à défis", el("span", { class: "gris petit" }, " · 2 joueurs · mange le roi adverse pour gagner")),
    el("div", { class: "cartes-accueil" },
      el("div", { class: "carte-accueil" },
        el("h2", {}, "Créer un salon"),
        el("p", {}, "Tu es l'hôte : tu choisis les listes de défis et les modes, puis tu donnes le code à ton adversaire."),
        el("button", { class: "gros", onclick: () => configurer("hote") }, "Créer")),
      el("div", { class: "carte-accueil" },
        el("h2", {}, "Rejoindre un salon"),
        el("p", {}, "Entre le code donné par l'hôte (échecs ou grille)."),
        el("div", { class: "rangee" }, champCode, el("button", { class: "gros", onclick: rejoindreClic }, "Rejoindre"))),
      el("div", { class: "carte-accueil" },
        el("h2", {}, "Partie locale"),
        el("p", {}, "Les deux joueurs sur le même écran (pratique pour tester)."),
        el("button", { class: "gros", onclick: () => configurer("local") }, "Jouer en local"))),
    el("h2", { class: "titre-section" }, "▦ Grilles de défis", el("span", { class: "gris petit" }, " · Pyramide, Colonnes, Bingo · seul ou jusqu'à 4, en équipes")),
    el("div", { class: "cartes-accueil" },
      solo && el("div", { class: "carte-accueil reprise" },
        el("h2", {}, "Ma grille solo"),
        el("p", {}, `${solo.grille(solo.equipes[0].id).nom} — ${solo.avancement(solo.equipes[0].id)}${solo.gagnant ? " · terminée" : ""}`),
        el("div", { class: "rangee" },
          el("button", { class: "gros", onclick: reprendreSolo }, "▶ Continuer"),
          el("button", { class: "discret", onclick: () => { if (confirm("Effacer la progression de ta grille solo ?")) { oublierSolo(); accueil(); } } }, "Effacer"))),
      el("div", { class: "carte-accueil" },
        el("h2", {}, "Grille en solo"),
        el("p", {}, "Une grille tout seul. Ta progression est gardée dans ce navigateur."),
        el("button", { class: "gros", onclick: () => configGrille("solo") }, "Jouer une grille")),
      el("div", { class: "carte-accueil" },
        el("h2", {}, "Salon de grille"),
        el("p", {}, "Course, coop ou lockout (bingo), jusqu'à 4 joueurs. Grille commune ou chacun son jeu. Pour rejoindre : le même champ « Rejoindre » des échecs."),
        el("button", { class: "gros", onclick: () => configGrille("hote") }, "Ouvrir un salon de grille"))),
    el("p", { class: "gris centre-texte" },
      el("a", { href: "editeur.html" }, "✏️ Créer ou modifier une liste de défis ou une grille"), " · ",
      el("a", { href: "regles.html" }, "📖 Règles"))));
}

// ==================================================================== choix d'une liste
/** Menu déroulant : listes de démo + "fichier…". Renvoie { element, valeur() } (valeur = liste ou null). */
function selecteurListe(onChange = () => {}) {
  let perso = null;
  const select = el("select", {},
    LISTES_DEMO.map((d) => el("option", { value: d.fichier }, d.nom)),
    el("option", { value: "@fichier" }, "📄 Charger mon fichier de liste…"));
  const cache = {};
  let courant = null;
  const charger = async () => {
    const v = select.value;
    if (v === "@fichier") {
      try {
        const data = await choisirJSON();
        if (data) {
          perso = verifierListe(data);
          let opt = select.querySelector('option[value="@perso"]');
          if (!opt) { opt = el("option", { value: "@perso" }); select.prepend(opt); }
          opt.textContent = `📄 ${perso.nom || "Ma liste"} (${perso.jeu || "?"})`;
          select.value = "@perso";
        } else {
          select.value = perso ? "@perso" : LISTES_DEMO[0].fichier;
        }
      } catch (e) {
        toast(e.message, "erreur");
        select.value = perso ? "@perso" : LISTES_DEMO[0].fichier;
      }
    }
    if (select.value === "@perso") courant = perso;
    else {
      try { courant = cache[select.value] ??= verifierListe(await chargerDonnee(select.value)); } catch (e) { toast(e.message, "erreur"); courant = null; }
    }
    onChange(courant);
  };
  select.addEventListener("change", charger);
  const pret = charger();
  return { element: select, valeur: () => courant, pret };
}

// ==================================================================== configuration
function configurer(mode) {
  const enLigne = mode === "hote";
  let sauvegarde = null;
  const liste1 = selecteurListe();
  const liste2 = selecteurListe();
  const commun = el("input", { type: "checkbox", checked: true });
  const malus = el("input", { type: "checkbox", checked: true });
  const bonus = el("input", { type: "checkbox" });
  const couleur = el("select", {}, el("option", { value: "b" }, "Blancs"), el("option", { value: "n" }, "Noirs"),
    el("option", { value: "?" }, "Au hasard"));
  const infoSauv = el("div", { class: "petit gris" });
  const blocNouvelle = el("div", {});
  const ligneListe2 = el("div", { class: "champ" });

  const majCommun = () => {
    ligneListe2.replaceChildren();
    if (commun.checked) return;
    if (enLigne) ligneListe2.append(el("p", { class: "petit gris" }, "Ton adversaire choisira sa propre liste en rejoignant le salon."));
    else ligneListe2.append(el("label", {}, "Liste des Noirs"), liste2.element);
  };
  commun.addEventListener("change", majCommun);
  majCommun();

  blocNouvelle.append(
    el("div", { class: "champ" }, el("label", {}, enLigne ? "Ta liste de défis" : "Liste des Blancs"), liste1.element),
    el("label", { class: "case-a-cocher" }, commun, enLigne ? " Jeu commun (ton adversaire utilise la même liste)" : " Jeu commun (les Noirs utilisent la même liste)"),
    ligneListe2,
    el("label", { class: "case-a-cocher" }, malus, " Mode MALUS : manger une pièce donne un malus à l'adversaire"),
    el("label", { class: "case-a-cocher" }, bonus, " Mode BONUS : manger une pièce te donne un bonus"),
    el("p", { class: "petit" }, el("a", { href: "editeur.html", target: "_blank" }, "✏️ Créer ma liste de défis dans l'éditeur")));

  const choixSauv = el("button", { onclick: async () => {
    try {
      const data = await choisirJSON();
      if (!data) return;
      sauvegarde = Partie.depuisDict(data);
      if (data.couleur_hote) couleur.value = data.couleur_hote;
      infoSauv.textContent = `Sauvegarde chargée : ${sauvegarde.journal.length} actions, modes ${sauvegarde.mode_malus ? "malus " : ""}${sauvegarde.mode_bonus ? "bonus" : ""}${sauvegarde.gagnant ? " (partie terminée)" : ""}.`;
      blocNouvelle.classList.add("desactive");
      annuler.hidden = false;
    } catch (e) { toast(e.message, "erreur"); }
  } }, "📂 Charger une sauvegarde…");
  const annuler = el("button", { class: "discret", hidden: true, onclick: () => {
    sauvegarde = null; infoSauv.textContent = ""; blocNouvelle.classList.remove("desactive"); annuler.hidden = true;
  } }, "Annuler la sauvegarde");

  const valider = async () => {
    await Promise.all([liste1.pret, liste2.pret]);
    if (!sauvegarde && !liste1.valeur()) return toast("Choisis une liste de défis.", "erreur");
    if (!sauvegarde && !enLigne && !commun.checked && !liste2.valeur()) return toast("Choisis la liste des Noirs.", "erreur");
    const cfg = { listeHote: liste1.valeur(), listeInvite: null, commun: commun.checked,
      modeMalus: malus.checked, modeBonus: bonus.checked, sauvegarde: sauvegarde ? sauvegarde.versDict() : null };
    if (mode === "local") {
      const p = sauvegarde || new Partie({ b: cfg.listeHote, n: cfg.commun ? cfg.listeHote : liste2.valeur() },
        cfg.modeMalus, cfg.modeBonus, await generiques());
      return lancerLocal(p);
    }
    E.couleurHote = couleur.value === "?" ? (Math.random() < 0.5 ? "b" : "n") : couleur.value;
    creerSalon(cfg);
  };

  ecran(el("div", { class: "formulaire" },
    el("h1", {}, enLigne ? "Créer un salon" : "Partie locale"),
    el("fieldset", {}, el("legend", {}, "Nouvelle partie"), blocNouvelle),
    el("fieldset", {}, el("legend", {}, "…ou reprendre une partie exportée"),
      el("p", { class: "petit gris" }, "La sauvegarde contient déjà les listes de défis et les modes."),
      el("div", { class: "rangee" }, choixSauv, annuler), infoSauv),
    enLigne && el("div", { class: "champ" }, el("label", {}, "Ta couleur"), couleur),
    el("div", { class: "rangee" },
      el("button", { class: "discret", onclick: accueil }, "← Retour"),
      el("button", { class: "gros", onclick: valider }, enLigne ? "Créer le salon" : "▶ Lancer la partie"))));
}

// ==================================================================== partie (commun)
function exporter() {
  if (!E.partie) return;
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
  telecharger(`chestquest_${date}.json`, E.partie.versDict({ couleur_hote: E.couleurHote }));
}

function quitter(direct = false) {
  if (!direct && !confirm("Quitter la partie ?\n\nPense à l'exporter si tu veux la reprendre plus tard.")) return;
  session(null);
  accueil();
}

function ecranJeu(mode, maCouleur) {
  const racine = el("div", {});
  ecran(racine);
  E.vue = new VueJeu(racine, { mode, maCouleur, agir, exporter, quitter, toast: (t) => toast(t) });
  E.vue.maj(E.partie);
  if (E.cx) E.vue.connexion(E.autrePresent ? "Adversaire connecté" : "Adversaire absent", E.autrePresent);
}

/** Action d'un joueur sur cet écran. */
function agir(nom, args) {
  if (E.mode === "invite") {
    if (!E.cx?.envoyer({ t: "action", nom, args })) toast("Pas connecté au salon.", "erreur");
    return;
  }
  const refus = executer(nom, args);
  if (refus) toast(refus, "erreur");
}

function executer(nom, args) {
  try {
    ACTIONS[nom](E.partie, ...args);
  } catch (e) {
    if (!(e instanceof Refus)) console.error(e);
    return e.message;
  } finally {
    diffuser();
  }
  return null;
}

function diffuser() {
  E.vue?.maj(E.partie);
  if (E.mode === "hote" && E.partie) {
    E.cx?.envoyer({ t: "etat", etat: E.partie.versDict({ couleur_hote: E.couleurHote }), couleurInvite: couleurInvite() });
  }
}

// ==================================================================== local
function lancerLocal(partie) {
  E.mode = "local";
  E.partie = partie;
  session(null);
  ecranJeu("local", "b");
}

// ==================================================================== hôte
function creerSalon(cfg, essai = 0) {
  E.mode = "hote";
  E.config = cfg;
  E.code = nouveauCode();
  E.partie = null;
  E.cx = new Connexion(E.code, "hote", true, {
    message: messageHote,
    etat: etatConnexion,
    erreur: (texte, code) => {
      if (code === "pris" && essai < 5) return creerSalon(cfg, essai + 1);
      toast(texte, "erreur");
      if (!E.partie) accueil();
    },
  }, { max: 1 });
  session({ code: E.code, role: "hote" });
  ecranSalonHote();
}

function reprendreHote(code) {
  E.mode = "hote";
  E.code = code;
  E.partie = null;
  E.config = null;
  E.cx = new Connexion(code, "hote", false, {
    message: messageHote,
    etat: etatConnexion,
    erreur: (texte) => { toast(texte, "erreur"); session(null); accueil(); },
  });
  app.replaceChildren(el("div", { class: "formulaire" }, el("h1", {}, `Salon ${code}`), el("p", {}, "Reconnexion…")));
}

function infoSalon() {
  const c = E.config;
  return { t: "salon", code: E.code, couleurInvite: couleurInvite(), commun: c.commun, sauvegarde: !!c.sauvegarde,
    modeMalus: c.sauvegarde ? c.sauvegarde.mode_malus : c.modeMalus, modeBonus: c.sauvegarde ? c.sauvegarde.mode_bonus : c.modeBonus,
    listeInviteOk: !!c.listeInvite || c.commun || !!c.sauvegarde,
    jeuHote: c.sauvegarde ? null : c.listeHote?.jeu,
    config: c, couleurHote: E.couleurHote };
}

function messageHote(m) {
  if (m.t === "presence") {
    E.autrePresent = m.autre;
    if (m.autre) {
      if (E.partie) diffuser(); else if (E.config) E.cx.envoyer(infoSalon());
    }
    if (E.vue) E.vue.connexion(m.autre ? "Adversaire connecté" : "Adversaire absent", m.autre);
    else if (E.config) ecranSalonHote();
  } else if (m.t === "reprise") {
    if (E.partie || E.config) return; // simple reconnexion : on garde ce qu'on a
    const memo = m.memo;
    if (memo?.genre === "grille") {
      arreterConnexion();
      return reprendreHoteGrille(E.code);
    }
    if (memo?.t === "etat") {
      E.partie = Partie.depuisDict(memo.etat);
      E.couleurHote = autre(memo.couleurInvite);
      ecranJeu("hote", E.couleurHote);
      diffuser();
    } else if (memo?.t === "salon") {
      E.config = memo.config;
      E.couleurHote = memo.couleurHote;
      ecranSalonHote();
      E.cx.envoyer(infoSalon());
    } else {
      toast("Rien à reprendre dans ce salon.", "erreur");
      session(null);
      accueil();
    }
  } else if (m.t === "bonjour") {
    if (E.partie) diffuser(); else if (E.config) E.cx.envoyer(infoSalon());
  } else if (m.t === "liste") {
    if (E.partie || !E.config) return;
    try {
      E.config.listeInvite = verifierListe(m.liste);
      toast("Ton adversaire a choisi sa liste.");
    } catch (e) {
      E.cx.envoyer({ t: "refus", message: e.message });
    }
    E.cx.envoyer(infoSalon());
    ecranSalonHote();
  } else if (m.t === "action") {
    if (!E.partie || !ACTIONS[m.nom] || !Array.isArray(m.args)) return;
    const args = [...m.args];
    args[0] = couleurInvite(); // l'invité ne joue que sa couleur
    const refus = executer(m.nom, args);
    if (refus) E.cx.envoyer({ t: "refus", message: refus });
  }
}

function etatConnexion(texte, ok) {
  if (E.vue) {
    E.vue.connexion(ok ? (E.autrePresent ? "Adversaire connecté" : "Adversaire absent") : texte, ok && E.autrePresent);
  } else {
    const s = $("#etat-cx");
    if (s) s.textContent = ok ? "" : texte;
  }
}

async function lancerHote() {
  const c = E.config;
  let p;
  if (c.sauvegarde) p = Partie.depuisDict(c.sauvegarde);
  else {
    const listes = {};
    listes[E.couleurHote] = c.listeHote;
    listes[couleurInvite()] = c.commun ? c.listeHote : c.listeInvite;
    p = new Partie(listes, c.modeMalus, c.modeBonus, await generiques());
  }
  E.partie = p;
  ecranJeu("hote", E.couleurHote);
  diffuser();
}

function ecranSalonHote() {
  const c = E.config;
  const info = infoSalon();
  const pret = E.autrePresent && info.listeInviteOk;
  const lien = `${location.origin}${location.pathname}?salon=${E.code}`;
  ecran(el("div", { class: "formulaire salon" },
    el("h1", {}, "Salon créé"),
    el("p", {}, "Donne ce code à ton adversaire :"),
    el("div", { class: "grand-code" }, E.code),
    el("div", { class: "rangee centre" },
      el("button", { onclick: () => navigator.clipboard?.writeText(E.code).then(() => toast("Code copié.")) }, "📋 Copier le code"),
      el("button", { onclick: () => navigator.clipboard?.writeText(lien).then(() => toast("Lien copié.")) }, "🔗 Copier le lien")),
    el("ul", { class: "etat-salon" },
      el("li", {}, `Tu joues les ${COULEURS[E.couleurHote]}.`),
      el("li", {}, c.sauvegarde ? "Reprise d'une partie sauvegardée." : `Ta liste : ${c.listeHote?.nom} (${c.listeHote?.jeu}).${c.commun ? " Jeu commun." : ""}`),
      el("li", { class: E.autrePresent ? "vert" : "gris" }, E.autrePresent ? "✔ Adversaire connecté" : "… En attente de l'adversaire"),
      !info.listeInviteOk && el("li", { class: c.listeInvite ? "vert" : "gris" },
        c.listeInvite ? `✔ Liste de l'adversaire : ${c.listeInvite.nom} (${c.listeInvite.jeu})` : "… L'adversaire doit choisir sa liste"),
      c.listeInvite && !c.commun && el("li", { class: "vert" }, `✔ Liste de l'adversaire : ${c.listeInvite.nom} (${c.listeInvite.jeu})`)),
    el("p", { id: "etat-cx", class: "rouge petit" }),
    el("div", { class: "rangee" },
      el("button", { class: "discret", onclick: () => quitter() }, "Fermer le salon"),
      el("button", { class: "gros", disabled: !pret, onclick: lancerHote }, "▶ Lancer la partie"))));
}

// ==================================================================== invité
function rejoindre(code, reprise = false) {
  arreterConnexion();
  arreterGrille();
  const s = session();
  E.mode = "invite";
  E.code = code;
  E.partie = null;
  E.vue = null;
  E.infoSalon = null;
  // « Reprendre » : même id qu'avant, on retrouve sa place. Sinon un nouvel id
  // (deux onglets du même navigateur = deux joueurs, pratique avec ?test=1).
  E.monId = reprise && s?.code === code && s.role === "invite" && s.id ? s.id : nouvelId();
  E.cx = new Connexion(code, "invite", false, {
    message: messageInvite,
    etat: etatConnexion,
    erreur: (texte) => { toast(texte, "erreur"); session(null); accueil(); },
  }, { id: E.monId });
  session({ code, role: "invite", id: E.monId, genre: s?.code === code ? s.genre : undefined });
  ecranSalonInvite();
}

function messageInvite(m) {
  if (m.genre === "grille") {
    // Salon de grille : app_grille.js prend la connexion.
    const cx = E.cx;
    E.cx = null;
    E.mode = null;
    return prendreInvite(cx, E.code, E.monId, m, E.autrePresent);
  }
  if (m.t === "presence") {
    E.autrePresent = m.autre;
    if (m.autre) E.cx.envoyer({ t: "bonjour", nom: pseudo() });
    if (E.vue) E.vue.connexion(m.autre ? "Hôte connecté" : "Hôte absent", m.autre);
    else ecranSalonInvite();
  } else if (m.t === "salon") {
    E.infoSalon = m;
    if (!E.vue) ecranSalonInvite();
  } else if (m.t === "etat") {
    E.partie = Partie.depuisDict(m.etat);
    E.couleurHote = autre(m.couleurInvite);
    if (!E.vue) ecranJeu("invite", m.couleurInvite);
    else E.vue.maj(E.partie);
  } else if (m.t === "refus") {
    toast(m.message, "erreur");
  }
}

function ecranSalonInvite() {
  const s = E.infoSalon;
  const blocs = [el("h1", {}, `Salon ${E.code}`)];
  if (!E.autrePresent) blocs.push(el("p", { class: "gris" }, "… En attente de l'hôte"));
  else if (!s) blocs.push(el("p", { class: "gris" }, "Connexion au salon…"));
  else {
    blocs.push(el("ul", { class: "etat-salon" },
      el("li", {}, `Tu joues les ${COULEURS[s.couleurInvite]}.`),
      el("li", {}, s.sauvegarde ? "Reprise d'une partie sauvegardée." : s.commun ? `Jeu commun : ${s.jeuHote}.` : `L'hôte joue sur : ${s.jeuHote}.`),
      el("li", {}, `Modes : ${[s.modeMalus && "malus", s.modeBonus && "bonus"].filter(Boolean).join(" + ") || "aucun"}.`)));
    if (!s.commun && !s.sauvegarde) {
      const sel = selecteurListe();
      blocs.push(el("fieldset", {}, el("legend", {}, "Ta liste de défis"),
        s.config?.listeInvite ? el("p", { class: "vert" }, `✔ Envoyée : ${s.config.listeInvite.nom} (${s.config.listeInvite.jeu})`) : null,
        el("div", { class: "rangee" }, sel.element,
          el("button", { onclick: async () => {
            await sel.pret;
            if (!sel.valeur()) return toast("Choisis une liste.", "erreur");
            E.cx.envoyer({ t: "liste", liste: sel.valeur() });
          } }, "Envoyer ma liste")),
        el("p", { class: "petit" }, el("a", { href: "editeur.html", target: "_blank" }, "✏️ Créer ma liste dans l'éditeur"))));
    }
    blocs.push(el("p", { class: "gris" }, "… L'hôte va lancer la partie."));
  }
  blocs.push(el("p", { id: "etat-cx", class: "rouge petit" }),
    el("button", { class: "discret", onclick: () => quitter(true) }, "Quitter le salon"));
  ecran(el("div", { class: "formulaire salon" }, blocs));
}

// ==================================================================== démarrage
const salonUrl = new URLSearchParams(location.search).get("salon");
if (salonUrl && codeValide(salonUrl.toUpperCase())) {
  history.replaceState(null, "", location.pathname);
  rejoindre(salonUrl.toUpperCase());
} else {
  accueil();
}
