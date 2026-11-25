/* =====================================================================
   ChestQuest — serveur de salons (Cloudflare Worker + Durable Object, gratuit)
   ---------------------------------------------------------------------
   Un salon = un Durable Object (un par code). Il ne connaît PAS les règles :
   il relaie les messages entre l'hôte et l'invité, et garde le dernier état
   envoyé par l'hôte pour qu'il puisse reprendre la partie s'il recharge la page.
   L'hôte fait tourner le moteur : c'est lui qui décide (premier clic = premier servi).

   Connexion : wss://<worker>/salon/<CODE>?role=hote|invite[&creer=1]
   Un salon inactif est effacé au bout de 48 h.
   Déploiement : voir ../README.md (section « Serveur »).
   ===================================================================== */
import { DurableObject } from "cloudflare:workers";

const DUREE_VIE = 48 * 3600 * 1000;
const TAILLE_MAX = 1_000_000;
const ROLES = ["hote", "invite"];

const json = (o) => JSON.stringify(o);

export class Salon extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Réponse au "ping" de maintien sans réveiller l'objet.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  autres(role) {
    return this.ctx.getWebSockets(role === "hote" ? "invite" : "hote");
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role");
    if (!ROLES.includes(role)) return new Response("Rôle invalide", { status: 400 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
    const creer = url.searchParams.get("creer") === "1";
    const existe = await this.ctx.storage.get("cree");

    const [client, serveur] = Object.values(new WebSocketPair());
    let erreur = null;
    if (creer && role === "hote" && existe) erreur = "pris";
    else if (!existe && !(creer && role === "hote")) erreur = "introuvable";
    if (erreur) {
      serveur.accept();
      serveur.send(json({ t: "erreur", code: erreur }));
      serveur.close(4001, erreur);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (creer) await this.ctx.storage.put("cree", Date.now());

    // Reconnexion : l'ancienne connexion du même rôle est remplacée.
    for (const ancien of this.ctx.getWebSockets(role)) {
      try { ancien.send(json({ t: "erreur", code: "remplace" })); ancien.close(4002, "remplacé"); } catch { /* déjà fermé */ }
    }
    this.ctx.acceptWebSocket(serveur, [role]);
    await this.ctx.storage.setAlarm(Date.now() + DUREE_VIE);

    const autres = this.autres(role);
    serveur.send(json({ t: "presence", autre: autres.length > 0 }));
    if (role === "hote" && !creer) {
      serveur.send(json({ t: "reprise", memo: (await this.ctx.storage.get("memo")) ?? null }));
    }
    for (const a of autres) {
      try { a.send(json({ t: "presence", autre: true })); } catch { /* ignoré */ }
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > TAILLE_MAX) return;
    const [role] = this.ctx.getTags(ws);
    if (role === "hote") {
      let m;
      try { m = JSON.parse(message); } catch { return; }
      if (m.t === "etat" || m.t === "salon") {
        await this.ctx.storage.put("memo", m);
        await this.ctx.storage.setAlarm(Date.now() + DUREE_VIE);
      }
    }
    for (const a of this.autres(role)) {
      try { a.send(message); } catch { /* ignoré */ }
    }
  }

  async webSocketClose(ws) {
    this.depart(ws);
  }

  async webSocketError(ws) {
    this.depart(ws);
  }

  depart(ws) {
    const [role] = this.ctx.getTags(ws);
    const restants = this.ctx.getWebSockets(role).filter((x) => x !== ws);
    if (!restants.length) {
      for (const a of this.autres(role)) {
        try { a.send(json({ t: "presence", autre: false })); } catch { /* ignoré */ }
      }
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
