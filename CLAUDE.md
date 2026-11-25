# ChestQuest (site)

Real-time chess with gaming challenges, as a static site (GitHub Pages) plus a Cloudflare Worker for online rooms. All rules and decisions are in `C:\Users\antho\Desktop\Jeux_en_dev\Python\defi_en_arbre\a_faire.txt` (sections 3 and 4). The Python prototype is in `...\defi_en_arbre\chestquest_test\`.

- To write challenge lists for players: read `...\defi_en_arbre\chest_rule.txt` and `REGLES_GRILLES.txt`, and ask their questions first.
- No build step: plain HTML / CSS / JS modules. Run locally with `Lancer_local.bat` (`py -m http.server`).
- `js/moteur.js` = the rules, a faithful port of the Python `moteur.py`. Keep the same data format (snake_case keys) so saves stay compatible.
- Online: the HOST runs the engine. The guest sends actions, the host broadcasts the full state. The Worker (`worker/`) only relays messages and stores the host's last state.
- `?test=1` = online mode without a server (BroadcastChannel between tabs).
- `donnees/demo*.json` = test lists. **Never modify them.**
- Tests: `tests/moteur.html`, `tests/vue.html`, `tests/enligne.html` (open them through the local server).
