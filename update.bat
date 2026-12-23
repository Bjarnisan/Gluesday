@echo off
rem Gluesday - double-click to get the newest version and start it. Your saved cards (the projects folder) are not touched.
cd /d "%~dp0"
where git >nul 2>nul || (echo Git is missing. Install it from https://git-scm.com and try again. & pause & exit /b 1)
rem (all in one line: the update may replace this file while it runs)
(git pull --ff-only || (echo The update did not work. Gluesday starts as it was. & pause)) & call "%~dp0start.bat" %* & exit /b
