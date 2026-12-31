@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Index books

echo Indexing today's part of the listed books...
echo Do not close this window. Run it once a day.
echo.
python workers\importer\add_book.py --list
echo.
pause
