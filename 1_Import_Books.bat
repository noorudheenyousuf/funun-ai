@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Import books

echo Adding the books of D:\shamela that are not in Funun AI yet...
echo Close Shamela first. Do not close this window.
echo.
python workers\importer\bulk_shamela_to_hf.py --all
echo.
pause
