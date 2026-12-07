@echo off
REM Chạy máy chủ phân tích (API) trên cổng 8000
cd /d %~dp0backend
if not exist .venv (
  echo Tao moi truong Python lan dau...
  py -3.12 -m venv .venv
  .venv\Scripts\python -m pip install --upgrade pip
  .venv\Scripts\pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
  .venv\Scripts\pip install -r requirements.txt
)
.venv\Scripts\uvicorn app.main:app --reload --port 8000
