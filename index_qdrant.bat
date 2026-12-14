@echo off
title FUNUN AI - Qdrant 1GB Vector Manager (0 Antigravity Credits)
cd /d "%~dp0"
python workers\importer\index_qdrant_vectors.py --interactive
echo.
pause
