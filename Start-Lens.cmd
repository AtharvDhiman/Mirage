@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "dist\index.html" goto setup
if not exist ".tmp\vision\Scripts\python.exe" goto setup
if not exist ".tmp\vision-model\f394118eec4441c9a3f3e282402778f550ca8241\model.safetensors" goto setup
".tmp\vision\Scripts\python.exe" -B tools\vision\serve.py --open
if errorlevel 1 pause
exit /b
:setup
echo Complete the one-time setup in tools\vision\README.md first.
echo For recorded examples and manual checks, open https://atharvdhiman.github.io/Mirage/
pause
exit /b 1
