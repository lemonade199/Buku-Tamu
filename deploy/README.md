# CI/CD Buku Tamu Digital

## CI (GitHub Actions)

`.github/workflows/ci.yml` berjalan otomatis setiap push dan pull request ke `main`:

1. **Test backend**: pytest (database SQLite sementara, tidak menyentuh data asli).
2. **Test & build frontend**: typecheck, Vitest, dan `npm run build`.
3. **Cek build Docker**: `docker compose build`, hanya kalau dua langkah di atas lulus.

Hasilnya terlihat di tab **Actions** repo GitHub, dan sebagai tanda ✅/❌ di setiap commit.

## CD (deploy otomatis ke server AWS)

Server memeriksa GitHub setiap 5 menit lewat `deploy/auto-deploy.sh`:

- Ada commit baru di `main` **dan CI-nya lulus** → server menjalankan `git pull` dan `docker compose up -d --build`.
- CI gagal → tidak di-deploy, dan dicatat sekali di log.
- CI belum selesai → menunggu putaran berikutnya.

GitHub tidak perlu kunci SSH, dan port SSH server tidak perlu dibuka ke internet. Server di AWS Learner Lab hanya menyala selama lab aktif, dan begitu lab dinyalakan lagi, server langsung mengejar versi terbaru.

### Pasang sekali di server

```bash
cd ~/Buku-Tamu
git pull
(crontab -l 2>/dev/null; echo '*/5 * * * * cd /home/ubuntu/Buku-Tamu && flock -n /tmp/bukutamu-deploy.lock bash deploy/auto-deploy.sh >> /home/ubuntu/deploy.log 2>&1') | crontab -
```

Cek log deploy:

```bash
tail -n 20 ~/deploy.log
```

Matikan deploy otomatis:

```bash
crontab -l | grep -v auto-deploy.sh | crontab -
```
