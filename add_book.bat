@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Add / continue ONE book (import + index + progress)

echo ========================================================
echo   FUNUN AI - Add or continue a book
echo   Paste a Shamela link, a Funun link/slug, or just the id.
echo   Already-indexed volumes are skipped. Run again tomorrow
echo   to continue (free Gemini key = about 1000 chunks/day).
echo ========================================================
echo.
python workers\importer\add_book.py %*
echo.
pause
