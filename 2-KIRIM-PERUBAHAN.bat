@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Kirim perubahan - Aplikasi Wisuda A21
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang.
  echo Unduh versi "LTS" dari https://nodejs.org lalu pasang dengan Next-Next-Finish.
  echo Setelah itu tutup jendela ini dan klik dua kali file ini lagi.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo Mengecek kode lalu mengirim isi folder src ke editor Apps Script...
call npm run -s push
if errorlevel 1 goto gagal
echo.
echo ==== TERKIRIM ====
echo Kode di editor Apps Script sudah diperbarui.
echo Panitia BELUM melihat perubahan ini sampai Bapak menjalankan 3-KIRIM-DAN-TERBITKAN.bat.
pause
exit /b 0

:gagal
echo.
echo ==== ADA YANG GAGAL ====
echo Baca pesan di atas. Kirim tangkapan layar jendela ini ke Claude bila bingung.
pause
exit /b 1
