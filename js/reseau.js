// Connexion WebSocket au serveur de salons, avec reconnexion automatique.
import { SERVEUR } from "./config.js";

const LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans I, O, 0, 1 (confusions)

export function nouveauCode() {
  let s = "";
  const alea = crypto.getRandomValues(new Uint32Array(5));
  for (const x of alea) s += LETTRES[x % LETTRES.length];
  return s;
}

export const codeValide = (code) => /^[A-Z0-9]{5}$/.test(code);

const ERREURS = {
  pris: "Ce code de salon est déjà utilisé.",
  introuvable: "Salon introuvable (code faux ou salon expiré).",
  remplace: "Ce salon a été ouvert ailleurs (autre onglet ?).",
};

// Mode test : ?test=1 dans l'adresse → pas de serveur, les salons passent entre les onglets
// du même navigateur (BroadcastChannel). Pratique pour tester avant de déployer le Worker.
export const MODE_TEST = (() => {
  try {
    if (new URLSearchParams(location.search).has("test")) sessionStorage.setItem("chestquest_test", "1");
    return sessionStorage.getItem("chestquest_test") === "1";
  } catch { return false; }
})();

/**
 * handlers : { message(m), etat(texte, ok), erreur(texte) }
 * creer=true seulement pour la toute première connexion de l'hôte.
 */
export class Connexion {
  constructor(code, role, creer, handlers) {
    if (MODE_TEST) return new ConnexionTest(code, role, creer, handlers);
    this.code = code;
    this.role = role;
    this.creer = creer;
    this.h = handlers;
    this.fini = false;
    this.essais = 0;
    this.ouvrir();
  }

  ouvrir() {
    const url = `${SERVEUR}/salon/${this.code}?role=${this.role}${this.creer ? "&creer=1" : ""}`;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { return this.h.erreur(`Connexion impossible : ${e.message}`); }
    this.ws = ws;
    ws.onopen = () => {
      this.essais = 0;
      this.creer = false; // une reconnexion ne recrée jamais le salon
      this.h.etat("Connecté", true);
      clearInterval(this.ping);
      this.ping = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25000);
    };
    ws.onmessage = (e) => {
      if (e.data === "pong") return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "erreur") {
        this.fini = true;
        this.h.erreur(ERREURS[m.code] || `Erreur du serveur : ${m.code}`, m.code);
        return;
      }
      this.h.message(m);
    };
    ws.onclose = () => {
      clearInterval(this.ping);
      if (this.fini) return;
      this.essais += 1;
      const delai = Math.min(10000, 500 * 2 ** this.essais);
      this.h.etat(`Connexion perdue, nouvel essai dans ${Math.round(delai / 1000)} s…`, false);
      this.minuterie = setTimeout(() => !this.fini && this.ouvrir(), delai);
    };
  }

  envoyer(obj) {
    if (this.ws?.readyState === 1) { this.ws.send(JSON.stringify(obj)); return true; }
    return false;
  }

  fermer() {
    this.fini = true;
    clearTimeout(this.minuterie);
    clearInterval(this.ping);
    try { this.ws?.close(1000, "quitte"); } catch { /* ignoré */ }
  }
}

/** Imite le serveur de salons (worker/src/index.js) entre onglets du même navigateur. */
class ConnexionTest {
  constructor(code, role, creer, handlers) {
    this.code = code;
    this.role = role;
    this.h = handlers;
    this.cle = `chestquest_test_salon_${code}`;
    const existe = localStorage.getItem(this.cle) !== null;
    let erreur = null;
    if (creer && role === "hote" && existe) erreur = "pris";
    else if (!existe && !(creer && role === "hote")) erreur = "introuvable";
    setTimeout(() => {
      if (erreur) return this.h.erreur(ERREURS[erreur], erreur);
      if (creer) localStorage.setItem(this.cle, "null");
      this.canal = new BroadcastChannel(this.cle);
      this.canal.onmessage = (e) => this.recevoir(e.data);
      this.autre = false;
      this.h.etat("Connecté (mode test)", true);
      this.canal.postMessage({ de: role, q: "arrive" });
      this.h.message({ t: "presence", autre: false });
      if (role === "hote" && !creer) this.h.message({ t: "reprise", memo: JSON.parse(localStorage.getItem(this.cle)) });
      this.quitte = () => this.canal?.postMessage({ de: role, q: "part" });
      addEventListener("pagehide", this.quitte);
    }, 50);
  }

  recevoir(d) {
    if (d.de === this.role) return;
    if (d.q === "arrive" || d.q === "ici") {
      if (d.q === "arrive") this.canal.postMessage({ de: this.role, q: "ici" });
      if (!this.autre) { this.autre = true; this.h.message({ t: "presence", autre: true }); }
    } else if (d.q === "part") {
      this.autre = false;
      this.h.message({ t: "presence", autre: false });
    } else if (d.m) {
      this.h.message(d.m);
    }
  }

  envoyer(obj) {
    if (!this.canal) return false;
    if (this.role === "hote" && (obj.t === "etat" || obj.t === "salon")) localStorage.setItem(this.cle, JSON.stringify(obj));
    this.canal.postMessage({ de: this.role, m: JSON.parse(JSON.stringify(obj)) });
    return true;
  }

  fermer() {
    this.quitte?.();
    removeEventListener("pagehide", this.quitte);
    this.canal?.close();
    this.canal = null;
  }
}
