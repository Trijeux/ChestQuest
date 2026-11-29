# ChestQuest

Les échecs en temps réel à 2 joueurs : chaque pièce se déplace en réussissant un défi gaming. On gagne en mangeant le roi adverse.
Et les grilles de défis (Pyramide, Colonnes, Bingo), seul ou jusqu'à 4 joueurs en équipes (course, coop, lockout).
Les règles sont dans `regles.html`.

## Fichiers
- `index.html` + `js/app.js` : accueil, création et jonction d'un salon, partie locale.
- `js/moteur.js` : les règles. Même format de données que le prototype Python : les sauvegardes sont compatibles.
- `js/jeu.js` : l'écran de jeu.
- `js/reseau.js` : connexion au serveur de salons. Il contient aussi le **mode test** (`?test=1`).
- `js/grille.js` : les règles des grilles (port de `arbre.py`, même format de fichier) + équipes, course, lockout.
- `js/app_grille.js` : solo, salons de grille, équipes. `js/vue_grille.js` : l'écran de jeu des grilles.
- `editeur.html` + `js/editeur.js` : l'éditeur de listes de défis ; `js/editeur_grille.js` : l'éditeur de grilles.
- `donnees/` : listes de démo et malus / aides génériques. **Ne pas modifier `demo.json` ni `demo_2.json`.**
- `donnees/grilles/` : démos des grilles (copies des démos Python, sans le champ bonus). Ne pas les modifier non plus.
- `worker/` : le serveur de salons (Cloudflare Worker + Durable Object).
- `tests/` : pages de test (`moteur.html`, `vue.html`, `enligne.html`, `grille.html`, `enligne_grille.html`).

## Tester en local
1. Lance **Lancer_local.bat**. Il démarre un petit serveur Python et ouvre http://localhost:8000. Ouvrir `index.html` directement ne marche pas, à cause des modules JavaScript.
2. « Partie locale » : les deux joueurs jouent sur le même écran.
3. Mode en ligne **sans serveur** : ouvre http://localhost:8000/?test=1 dans deux onglets du même navigateur (jusqu'à 4 pour une grille). Crée le salon dans le premier, puis rejoins-le avec son code dans les autres.

## Mettre en ligne

### 1. Le site (GitHub Pages)
```
cd C:\Users\antho\Desktop\Jeux_en_dev\Site\ChestQuest
git init
git add .
git commit -m "ChestQuest : première version"
git branch -M main
git remote add origin https://github.com/Trijeux/ChestQuest.git
git push -u origin main
```
Avant ça, crée le dépôt **ChestQuest** sur github.com : vide, public, sans README.
Ensuite, sur GitHub : **Settings → Pages → Source : Deploy from a branch → main / (root) → Save**.
Le site sera sur https://trijeux.github.io/ChestQuest/

### 2. Le serveur de salons (Cloudflare, gratuit)
Le serveur utilise un **Durable Object**, qui garde l'état d'un salon. Contrairement au proxy de WishTvTime, on ne peut pas le coller dans l'éditeur du tableau de bord : il faut déployer le dossier `worker/` avec sa configuration (`wrangler.jsonc`). Le plus simple, sans rien installer :
1. https://dash.cloudflare.com → **Workers & Pages → Create → Import a repository**.
2. Connecte GitHub et choisis le dépôt **ChestQuest**.
3. **Project name : `chestquest`**. Laisse **Build command** vide. **Deploy command : `cd worker && npx wrangler deploy`**. **Preview command : `cd worker && npx wrangler versions upload`**. (Déjà fait le 26/11/2026 : ça marche.)
4. Deploy. L'adresse doit être `https://chestquest.anthonybarman2003.workers.dev`. Ouvre-la : elle doit afficher « ChestQuest — serveur de salons OK ».
5. Si l'adresse est différente, corrige `js/config.js` (en `wss://…`), puis commit et push.

Chaque push sur GitHub redéploie automatiquement le site **et** le serveur.

Autre méthode, avec Node.js installé : `cd worker`, puis `npx wrangler login`, puis `npx wrangler deploy`.
