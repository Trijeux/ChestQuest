# ChestQuest (site)

Real-time chess with gaming challenges, as a static site (GitHub Pages) plus a Cloudflare Worker for online rooms. All rules and decisions are in `C:\Users\antho\Desktop\Jeux_en_dev\Python\defi_en_arbre\a_faire.txt` (sections 3 and 4; grids: section 5). The Python prototype is in `...\defi_en_arbre\chestquest_test\`.

- To write challenge lists for players: read `...\defi_en_arbre\chest_rule.txt` and `REGLES_GRILLES.txt`, and ask their questions first.
- No build step: plain HTML / CSS / JS modules. Run locally with `Lancer_local.bat` (`py -m http.server`).
- `js/moteur.js` = the rules, a faithful port of the Python `moteur.py`. Keep the same data format (snake_case keys) so saves stay compatible.
- Grids (Pyramide / Colonnes / Bingo, section 5 of `a_faire.txt`): `js/grille.js` (port of `arbre.py`, same file format "defi_en_arbre"), `js/app_grille.js`, `js/vue_grille.js`, `js/editeur_grille.js`. No malus/bonus in grids (chess only). Up to 4 players in teams.
- Online: the HOST runs the engine. Guests send actions, the host broadcasts the full state. The Worker (`worker/`) only relays messages and stores the host's last state. Guests have an id (`de` added by the Worker; the host targets one guest with `a`). Chess salons: max 1 guest; grid salons: max 3.
- `?test=1` = online mode without a server (BroadcastChannel between tabs).
- `donnees/demo*.json` and `donnees/grilles/demo_*.json` = test lists / grids. **Never modify them.**
- Tests: `tests/moteur.html`, `tests/vue.html`, `tests/enligne.html`, `tests/grille.html`, `tests/enligne_grille.html` (open them through the local server).
