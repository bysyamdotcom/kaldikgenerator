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
title Pasang sekali - Aplikasi Wisuda A21
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang.
  echo Unduh versi "LTS" dari https://nodejs.org lalu pasang dengan Next-Next-Finish.
  echo Setelah itu tutup jendela ini dan klik dua kali file ini lagi.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo [1/3] Memasang / memeriksa clasp. Butuh internet, sekitar 1-3 menit...
call npm install --omit=dev --no-audit --no-fund
if not exist node_modules\@google\clasp\package.json (
  echo clasp gagal terpasang. Hapus folder node_modules, periksa internet, lalu jalankan file ini lagi.
  goto gagal
)
echo [1/3] clasp siap.
echo.
echo [2/3] Login akun Google. Browser akan terbuka:
echo       pilih akun Google pemilik Spreadsheet, centang semua izin, lalu klik Izinkan.
call npm run -s login
if errorlevel 1 goto gagal
echo.
echo [3/3] Hubungkan folder ini ke proyek Apps Script.
node scripts\atur-script-id.js
if errorlevel 1 goto gagal
echo.
echo ==== SELESAI ====
echo Berikutnya cukup klik dua kali 3-KIRIM-DAN-TERBITKAN.bat setiap ada perubahan.
pause
exit /b 0

:gagal
echo.
echo ==== ADA YANG GAGAL ====
echo Baca pesan di atas. Kirim tangkapan layar jendela ini ke Claude bila bingung.
pause
exit /b 1
