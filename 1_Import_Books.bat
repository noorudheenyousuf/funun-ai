@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Import books

echo Adding the next 1000 books of D:\shamela that are not in Funun AI yet, important books first...
echo Close Shamela first. Do not close this window.
echo.
python workers\importer\bulk_shamela_to_hf.py --priority --limit 1000
echo.
pause
