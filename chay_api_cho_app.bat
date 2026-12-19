@echo off
rem FruitCount - may chu phan tich dung cho APP (dien thoai Android, may ao, ban Windows).
rem Khac chay_api.bat: mo cong 8000 cho ca mang Wi-Fi va tu noi cong qua cap USB.
cd /d %~dp0backend
if not exist .venv (
  echo Chua co moi truong Python. Hay chay chay_api.bat mot lan truoc ^(de cai thu vien^), tat no di, roi chay lai tep nay.
  pause
  exit /b 1
)
echo.
echo ================================================================
echo   FruitCount - may chu phan tich cho app
echo   ^(tat chay_api.bat truoc neu dang mo, vi cung dung cong 8000^)
echo ================================================================
echo.
echo  Cach 1 - cung Wi-Fi: trong app bam "Tu tim may chu", hoac nhap mot dia chi:
.venv\Scripts\python -c "import socket;ips=sorted({i[4][0] for i in socket.getaddrinfo(socket.gethostname(),None,socket.AF_INET)}-{'127.0.0.1'});print('\n'.join('     http://%%s:8000'%%i for i in ips) or '     (khong thay dia chi Wi-Fi)')"
echo.
echo  Cach 2 - cap USB ^(da bat Go loi USB tren dien thoai^):
set "ADB="
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if exist "%ProgramFiles(x86)%\Android\android-sdk\platform-tools\adb.exe" set "ADB=%ProgramFiles(x86)%\Android\android-sdk\platform-tools\adb.exe"
if exist "%ProgramFiles%\Android\android-sdk\platform-tools\adb.exe" set "ADB=%ProgramFiles%\Android\android-sdk\platform-tools\adb.exe"
if not defined ADB for %%x in (adb.exe) do if not "%%~$PATH:x"=="" set "ADB=%%~$PATH:x"
if defined ADB (
  "%ADB%" reverse tcp:8000 tcp:8000 >nul 2>&1 && (echo      Da noi cong qua cap. Trong app dung http://localhost:8000) || (echo      Chua thay dien thoai cam cap - bo qua neu dung Wi-Fi.)
) else (
  echo      Khong tim thay adb - bo qua neu dung Wi-Fi.
)
echo.
echo  Lan dau Windows hoi tuong lua: tick "Private networks" roi bam Allow.
echo  De cua so nay mo trong luc dung app. Tat may chu: Ctrl+C.
echo.
.venv\Scripts\uvicorn app.main:app --host 0.0.0.0 --port 8000
pause
