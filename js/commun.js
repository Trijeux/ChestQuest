// Petits outils partagés par les pages.

export const $ = (sel, racine = document) => racine.querySelector(sel);

/** Crée un élément : el("div", {class: "x", onclick: f}, enfant1, "texte"...) */
export function el(tag, attrs = {}, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const enf of enfants.flat()) {
    if (enf === null || enf === undefined || enf === false) continue;
    e.append(enf instanceof Node ? enf : document.createTextNode(String(enf)));
  }
  return e;
}

export function telecharger(nomFichier, data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: nomFichier });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Ouvre le sélecteur de fichier et renvoie le JSON lu (ou null si annulé). */
export function choisirJSON() {
  return new Promise((ok, ko) => {
    const input = el("input", { type: "file", accept: ".json,application/json" });
    input.addEventListener("change", async () => {
      const f = input.files[0];
      if (!f) return ok(null);
      try { ok(JSON.parse(await f.text())); } catch { ko(new Error("Ce fichier n'est pas un JSON valide.")); }
    });
    input.click();
  });
}

export async function chargerDonnee(nom) {
  const r = await fetch(`donnees/${nom}`);
  if (!r.ok) throw new Error(`Impossible de charger donnees/${nom}`);
  return r.json();
}

export const LISTES_DEMO = [
  { fichier: "demo.json", nom: "Démo ChestQuest (Jeu test A)" },
  { fichier: "demo_2.json", nom: "Démo ChestQuest 2 (Jeu test B)" },
];

export const GRILLES_DEMO = [
  { fichier: "grilles/demo_pyramide.json", nom: "Démo Pyramide (base de 8)" },
  { fichier: "grilles/demo_colonnes.json", nom: "Démo Colonnes (9 × 9)" },
  { fichier: "grilles/demo_bingo.json", nom: "Démo Bingo (5 × 5)" },
];

/** Nom du joueur (salons de grille), gardé dans le navigateur. */
export function pseudo(valeur) {
  try {
    if (valeur === undefined) return localStorage.getItem("chestquest_pseudo") || "";
    localStorage.setItem("chestquest_pseudo", String(valeur).trim().slice(0, 24));
  } catch { /* stockage bloqué */ }
  return String(valeur ?? "");
}

let zoneToasts;
export function toast(texte, genre = "info") {
  if (!zoneToasts) zoneToasts = document.body.appendChild(el("div", { class: "toasts" }));
  const t = el("div", { class: `toast ${genre}` }, texte);
  zoneToasts.append(t);
  setTimeout(() => t.classList.add("sort"), 3800);
  setTimeout(() => t.remove(), 4300);
}

export const nomFichier = (s) => (s || "liste").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase() || "liste";
