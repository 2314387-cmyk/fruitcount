@echo off
REM Mo giao dien web tai http://localhost:5500
cd /d %~dp0
start http://localhost:5500
py -3.12 serve_web.py 5500 || python serve_web.py 5500
