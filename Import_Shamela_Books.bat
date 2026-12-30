@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Import new Shamela books

echo ========================================================
echo   Uploads the books in your Shamela folder that are not
echo   in the library yet. Nothing is indexed (no AI credits).
echo   Shamela folder: D:\shamela5 (or SHAMELA_ROOT in .env.local)
echo ========================================================
echo.
python workers\importer\bulk_shamela_to_hf.py --all --resume
echo.
pause
