/* =====================================================================
   ChestQuest — serveur de salons (Cloudflare Worker + Durable Object, gratuit)
   ---------------------------------------------------------------------
   Un salon = un Durable Object (un par code). Il ne connaît PAS les règles :
   il relaie les messages entre l'hôte et les invités, et garde le dernier état
   envoyé par l'hôte pour qu'il puisse reprendre la partie s'il recharge la page.
   L'hôte fait tourner le moteur : c'est lui qui décide (premier clic = premier servi).

   Connexion : wss://<worker>/salon/<CODE>?role=hote|invite[&id=<joueur>][&creer=1&max=<invités>]
   - Échecs : 1 invité (max=1, par défaut). Un nouvel invité remplace l'ancien.
   - Grilles : jusqu'à 3 invités (max=3). Chaque invité a un id ; s'il se reconnecte avec
     le même id, il remplace son ancienne connexion. Salon plein → erreur "plein".
   Messages :
   - invité → hôte : le serveur ajoute "de" (l'id de l'invité).
   - hôte → invités : à tous, ou à un seul si le message a "a" (id de l'invité).
   - présence : l'hôte reçoit { t: "presence", autre, joueurs: [ids] },
     un invité reçoit { t: "presence", autre } (autre = l'hôte est là).
   Un salon inactif est effacé au bout de 48 h.
   Déploiement : voir ../README.md (section « Serveur »).
   ===================================================================== */
import { DurableObject } from "cloudflare:workers";

const DUREE_VIE = 48 * 3600 * 1000;
const TAILLE_MAX = 1_000_000;
const ROLES = ["hote", "invite"];
const ID_OK = /^[A-Za-z0-9]{1,16}$/;

const json = (o) => JSON.stringify(o);
const envoyer = (ws, texte) => { try { ws.send(texte); } catch { /* fermé */ } };

export class Salon extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Réponse au "ping" de maintien sans réveiller l'objet.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Id d'un invité (tag "j:<id>"). */
  idDe(ws) {
    const t = this.ctx.getTags(ws).find((x) => x.startsWith("j:"));
    return t ? t.slice(2) : null;
  }

  invites(sauf = null) { return this.ctx.getWebSockets("invite").filter((x) => x !== sauf); }
  hotes(sauf = null) { return this.ctx.getWebSockets("hote").filter((x) => x !== sauf); }

  presenceHote(sauf = null) {
    const ids = [...new Set(this.invites(sauf).map((x) => this.idDe(x)))];
    const m = json({ t: "presence", autre: ids.length > 0, joueurs: ids });
    for (const h of this.hotes(sauf)) envoyer(h, m);
  }

  presenceInvites(sauf = null) {
    const m = json({ t: "presence", autre: this.hotes(sauf).length > 0 });
    for (const i of this.invites(sauf)) envoyer(i, m);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role");
    const id = url.searchParams.get("id") || "1";
    if (!ROLES.includes(role) || !ID_OK.test(id)) return new Response("Rôle ou id invalide", { status: 400 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
    const creer = url.searchParams.get("creer") === "1";
    const existe = await this.ctx.storage.get("cree");

    const [client, serveur] = Object.values(new WebSocketPair());
    const refuser = (code) => {
      serveur.accept();
      serveur.send(json({ t: "erreur", code }));
      serveur.close(4001, code);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (creer && role === "hote" && existe) return refuser("pris");
    if (!existe && !(creer && role === "hote")) return refuser("introuvable");
    if (creer) {
      const max = Math.max(1, Math.min(7, Number.parseInt(url.searchParams.get("max"), 10) || 1));
      await this.ctx.storage.put({ cree: Date.now(), max });
    }

    // Qui est remplacé par cette connexion ?
    let remplaces;
    if (role === "hote") remplaces = this.hotes();
    else {
      remplaces = this.invites().filter((x) => this.idDe(x) === id);
      const max = (await this.ctx.storage.get("max")) ?? 1;
      const autresIds = new Set(this.invites().map((x) => this.idDe(x)).filter((x) => x !== id));
      if (autresIds.size >= max) {
        if (max > 1) return refuser("plein");
        remplaces = this.invites(); // échecs : le nouvel invité remplace l'ancien
      }
    }
    for (const ancien of remplaces) {
      envoyer(ancien, json({ t: "erreur", code: "remplace" }));
      try { ancien.close(4002, "remplacé"); } catch { /* déjà fermé */ }
    }
    this.ctx.acceptWebSocket(serveur, role === "hote" ? ["hote"] : ["invite", `j:${id}`]);
    await this.ctx.storage.setAlarm(Date.now() + DUREE_VIE);

    const sauf = (x) => !remplaces.includes(x);
    if (role === "hote") {
      const ids = [...new Set(this.invites().filter(sauf).map((x) => this.idDe(x)))];
      serveur.send(json({ t: "presence", autre: ids.length > 0, joueurs: ids }));
      if (!creer) serveur.send(json({ t: "reprise", memo: (await this.ctx.storage.get("memo")) ?? null }));
      const m = json({ t: "presence", autre: true });
      for (const i of this.invites().filter(sauf)) envoyer(i, m);
    } else {
      serveur.send(json({ t: "presence", autre: this.hotes().length > 0 }));
      const ids = [...new Set(this.invites().filter(sauf).map((x) => this.idDe(x)))];
      const m = json({ t: "presence", autre: true, joueurs: ids });
      for (const h of this.hotes()) envoyer(h, m);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > TAILLE_MAX) return;
    let m;
    try { m = JSON.parse(message); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (this.ctx.getTags(ws).includes("hote")) {
      if (m.t === "etat" || m.t === "salon") {
        await this.ctx.storage.put("memo", m);
        await this.ctx.storage.setAlarm(Date.now() + DUREE_VIE);
      }
      const cibles = m.a ? this.invites().filter((x) => this.idDe(x) === m.a) : this.invites();
      for (const i of cibles) envoyer(i, message);
    } else {
      m.de = this.idDe(ws);
      const texte = json(m);
      for (const h of this.hotes()) envoyer(h, texte);
    }
  }

  async webSocketClose(ws) {
    this.depart(ws);
  }

  async webSocketError(ws) {
    this.depart(ws);
  }

  depart(ws) {
    if (this.ctx.getTags(ws).includes("hote")) {
      if (!this.hotes(ws).length) this.presenceInvites(ws);
    } else {
      this.presenceHote(ws);
    }
    try { ws.close(1000, "fin"); } catch { /* déjà fermé */ }
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.close(4003, "salon expiré"); } catch { /* ignoré */ }
    }
    await this.ctx.storage.deleteAll();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/salon\/([A-Z0-9]{5})$/);
    if (!m) {
      return new Response("ChestQuest — serveur de salons OK", {
        headers: { "content-type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" },
      });
    }
    return env.SALONS.get(env.SALONS.idFromName(m[1])).fetch(request);
  },
};
