@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动《像素街霸 2.0》联机大厅...
python -X utf8 -B scripts\generate_assets.py --if-stale
if errorlevel 1 goto failed
python -X utf8 -B server.py --port 8080 --open
if not errorlevel 1 exit /b 0
:failed
echo 启动失败，请检查上面的提示。
pause
exit /b 1
