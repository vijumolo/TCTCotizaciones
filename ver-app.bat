@echo off
REM ============================================================
REM  Cotizaciones TCT - ver la app en este equipo
REM  Levanta un servidor local y abre la app en el navegador.
REM ============================================================
setlocal
set "RAIZ=%~dp0"
set "BUN=C:\Users\dell\AppData\Roaming\OpenBot\provider-runtimes\bun\win32-x64\1.4.5\bin\bun.exe"

if not exist "%BUN%" (
  echo.
  echo   No se encontro el runtime local en:
  echo   %BUN%
  echo.
  echo   Instala Bun o ajusta la variable BUN en este archivo.
  echo.
  pause
  exit /b 1
)

start "" http://127.0.0.1:8787
"%BUN%" run "%RAIZ%herramientas\servidor-local.ts"

endlocal
