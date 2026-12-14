@echo off
title FUNUN AI - Qdrant 1GB Sub-Page Vector Indexer (0 Antigravity Credits)
cd /d "%~dp0"

echo ============================================================
echo   FUNUN AI - Qdrant Cloud Sub-Page Vector Indexer (int8)
echo   Reads local hf_staging / HuggingFace .json.gz volumes
echo ============================================================
echo.
echo Choose what to index into Qdrant Cloud:
echo   [1] Fiqh + Usul al-Fiqh (Recommended - 95 books, fits ~55%% of 1GB)
echo   [2] Specific Discipline(s) (e.g. tafsir hadith aqeedah)
echo   [3] Specific Book IDs or Slugs (e.g. 9059 11444 or shamela-9059)
echo   [4] ALL Published Books
echo.
set /p CHOICE="Enter choice (1, 2, 3, or 4) [default: 1]: "
if "%CHOICE%"=="" set CHOICE=1

if "%CHOICE%"=="1" (
    echo.
    echo Indexing Fiqh + Usul al-Fiqh with auto-resume...
    python workers\importer\index_qdrant_vectors.py --category fiqh usul-al-fiqh --resume
    goto :done
)

if "%CHOICE%"=="2" (
    echo.
    set /p CATS="Enter discipline slugs separated by space (e.g. tafsir hadith aqeedah): "
    python workers\importer\index_qdrant_vectors.py --category %CATS% --resume
    goto :done
)

if "%CHOICE%"=="3" (
    echo.
    set /p BOOKS="Enter Book IDs or slugs separated by space (e.g. 9059 11444): "
    python workers\importer\index_qdrant_vectors.py --book %BOOKS% --resume
    goto :done
)

if "%CHOICE%"=="4" (
    echo.
    echo Indexing ALL published books with auto-resume...
    python workers\importer\index_qdrant_vectors.py --all --resume
    goto :done
)

echo Invalid choice: %CHOICE%

:done
echo.
echo ============================================================
echo   Finished! You can close this window or run again anytime
echo   (progress is saved automatically in .qdrant_indexed_volumes.json).
echo ============================================================
pause
