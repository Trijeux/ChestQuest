@echo off
rem Lance le site en local (les modules JavaScript ne marchent pas en ouvrant index.html directement).
cd /d "%~dp0"
start "" http://localhost:8000/
py -m http.server 8000
