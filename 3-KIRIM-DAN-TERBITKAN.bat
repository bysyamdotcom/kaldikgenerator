@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo "%~dp0" | findstr /i /c:"My Drive" /c:"Google Drive" /c:"Drive Saya" /c:"Drive Bersama" /c:"Shared drives" /c:"OneDrive" >nul
if not errorlevel 1 (
  echo ==== FOLDER INI ADA DI GOOGLE DRIVE / ONEDRIVE ====
  echo Lokasi sekarang: %~dp0
  echo.
  echo Folder yang disinkron ke cloud membuat pemasangan gagal ^(EBADF^).
  echo Pindahkan folder aplikasi-wisuda-a21 ke C:\aplikasi-wisuda-a21
  echo lalu klik dua kali file .bat dari lokasi baru itu.
  echo.
  pause
  exit /b 1
)
title Kirim dan terbitkan - Aplikasi Wisuda A21
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang.
  echo Unduh versi "LTS" dari https://nodejs.org lalu pasang dengan Next-Next-Finish.
  echo Setelah itu tutup jendela ini dan klik dua kali file ini lagi.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo [1/2] Mengecek kode lalu mengirim ke editor Apps Script...
call npm run -s push
if errorlevel 1 goto gagal
echo.
echo [2/2] Menerbitkan versi baru ke link aplikasi yang sama...
node scripts\terbitkan.js
if errorlevel 1 goto gagal
echo ==== SELESAI ====
echo Buka link aplikasi lalu tekan Ctrl+F5 untuk melihat versi terbaru.
pause
exit /b 0

:gagal
echo.
echo ==== ADA YANG GAGAL ====
echo Baca pesan di atas. Kirim tangkapan layar jendela ini ke Claude bila bingung.
pause
exit /b 1
