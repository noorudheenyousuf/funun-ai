@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FUNUN AI - Shamela Book Importer

echo ========================================================
echo   FUNUN AI - Local Shamela Book Importer (0 AI Credits)
echo ========================================================
echo.

set "SHAMELA_DIR=D:\shamela5"
set /p "INPUT_DIR=Enter Shamela folder path [Press Enter for D:\shamela5]: "
if not "%INPUT_DIR%"=="" set "SHAMELA_DIR=%INPUT_DIR%"

echo.
echo Using Shamela folder: "%SHAMELA_DIR%"
echo.
echo Choose an option:
echo   [1] Import specific Book IDs (e.g. 1234 5678)
echo   [2] Import next N new books (default: 20)
echo   [3] Import ALL new books in folder
echo.
set /p "CHOICE=Enter choice (1, 2, or 3): "

if "%CHOICE%"=="1" goto BY_IDS
if "%CHOICE%"=="2" goto BY_LIMIT
if "%CHOICE%"=="3" goto ALL_BOOKS

echo.
echo Invalid choice. Exiting...
pause
exit /b 1

:BY_IDS
echo.
set /p "BOOK_IDS=Enter Shamela Book IDs separated by space (e.g. 1234 5678): "
if "%BOOK_IDS%"=="" (
  echo No Book IDs entered.
  pause
  exit /b 1
)
echo.
python workers/importer/bulk_shamela_to_hf.py --shamela-root "%SHAMELA_DIR%" --book-ids %BOOK_IDS% --resume
goto DONE

:BY_LIMIT
echo.
set "LIMIT_COUNT=20"
set /p "INPUT_LIMIT=How many new books to import? [Press Enter for 20]: "
if not "%INPUT_LIMIT%"=="" set "LIMIT_COUNT=%INPUT_LIMIT%"
echo.
python workers/importer/bulk_shamela_to_hf.py --shamela-root "%SHAMELA_DIR%" --limit %LIMIT_COUNT% --resume
goto DONE

:ALL_BOOKS
echo.
python workers/importer/bulk_shamela_to_hf.py --shamela-root "%SHAMELA_DIR%" --all --resume
goto DONE

:DONE
echo.
echo ========================================================
echo   Import finished! Press any key to close.
echo ========================================================
pause >nul
