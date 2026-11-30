"""Template email yang bisa diubah admin di Pengaturan → Aturan notifikasi.

Penanda seperti {nama} diganti dengan data asli saat email dikirim. Penanda yang tidak dikenal
dibiarkan apa adanya, jadi salah ketik tidak membuat pengiriman email gagal.
"""
import re

MAX_SUBJECT = 200
MAX_BODY = 5000

TEMPLATE_DEFS = {
    "new_account": {
        "label": "Akun baru",
        "subject": "Akun Anda di Sistem Buku Tamu Digital {instansi} Telah Dibuat",
        "body": (
            "Halo {nama},\n\n"
            "Akun Anda pada Sistem Buku Tamu Digital {instansi} telah dibuat oleh Administrator.\n\n"
            "Detail akun:\n"
            "- Username: {username}\n"
            "- Email: {email}\n"
            "- Kata sandi sementara: {password}\n"
            "- Peran: {peran}\n\n"
            "Segera masuk ke sistem dan ganti kata sandi Anda di menu Profil.\n\n"
            "Salam,\n"
            "Tim Administrator {instansi}"
        ),
        "placeholders": {
            "nama": "Nama lengkap pemilik akun",
            "username": "Username untuk login",
            "email": "Email akun",
            "password": "Kata sandi sementara",
            "peran": "Peran akun (misalnya Resepsionis)",
            "instansi": "Nama instansi",
        },
    },
    "reset_password": {
        "label": "Reset password",
        "subject": "Kata Sandi Akun Buku Tamu Digital {instansi} Telah Diatur Ulang",
        "body": (
            "Halo {nama},\n\n"
            "Kata sandi akun Anda pada Sistem Buku Tamu Digital {instansi} telah diatur ulang oleh Administrator.\n\n"
            "- Username: {username}\n"
            "- Kata sandi baru: {password}\n\n"
            "Silakan masuk dengan kata sandi tersebut, lalu segera ganti di menu Profil.\n\n"
            "Salam,\n"
            "Tim Administrator {instansi}"
        ),
        "placeholders": {
            "nama": "Nama lengkap pemilik akun",
            "username": "Username untuk login",
            "password": "Kata sandi baru",
            "instansi": "Nama instansi",
        },
    },
    "monthly_report": {
        "label": "Rekap bulanan",
        "subject": "[Laporan Bulanan] Rekap Buku Tamu Digital {instansi} - {periode}",
        "body": (
            "Yth. Pimpinan,\n\n"
            "Berikut ringkasan Sistem Buku Tamu Digital {instansi} untuk periode {periode}:\n\n"
            "- Kunjungan bulan ini: {kunjungan_bulan_ini} tamu\n"
            "- Total kunjungan tercatat: {total_kunjungan} tamu\n"
            "- Jumlah kartu pass: {total_kartu} kartu\n"
            "- Kartu sedang dipakai: {kartu_dipakai} kartu\n"
            "- Kartu tersedia: {kartu_tersedia} kartu\n\n"
            "Laporan dibuat pada {waktu_laporan} WIB. Laporan lengkap bisa diunduh dalam format Excel atau PDF "
            "di menu Laporan.\n\n"
            "Salam,\n"
            "Sistem Buku Tamu Digital {instansi}"
        ),
        "placeholders": {
            "periode": "Bulan dan tahun laporan (misalnya November 2026)",
            "instansi": "Nama instansi",
            "kunjungan_bulan_ini": "Jumlah kunjungan disetujui bulan ini",
            "total_kunjungan": "Jumlah semua kunjungan tercatat",
            "total_kartu": "Jumlah kartu pass",
            "kartu_dipakai": "Kartu yang sedang dipakai",
            "kartu_tersedia": "Kartu yang tersedia di rak",
            "waktu_laporan": "Tanggal dan jam laporan dibuat",
        },
    },
}


def default_templates() -> dict:
    return {key: {"subject": d["subject"], "body": d["body"]} for key, d in TEMPLATE_DEFS.items()}


def effective_templates(saved) -> dict:
    """Template yang dipakai: simpanan admin, atau bawaan untuk bagian yang belum diubah."""
    result = default_templates()
    if isinstance(saved, dict):
        for key in result:
            item = saved.get(key)
            if isinstance(item, dict):
                for field in ("subject", "body"):
                    value = item.get(field)
                    if isinstance(value, str) and value.strip():
                        result[key][field] = value
    return result


def template_catalog() -> list:
    """Daftar jenis email beserta penandanya, untuk ditampilkan di halaman Pengaturan."""
    return [
        {
            "key": key,
            "label": d["label"],
            "default_subject": d["subject"],
            "default_body": d["body"],
            "placeholders": [{"name": n, "description": desc} for n, desc in d["placeholders"].items()],
        }
        for key, d in TEMPLATE_DEFS.items()
    ]


def validate_templates(data) -> tuple[dict | None, str | None]:
    """Periksa kiriman dari Pengaturan. Mengembalikan (template_bersih, pesan_error)."""
    if not isinstance(data, dict):
        return None, "Format template email tidak valid."
    clean = {}
    for key, item in data.items():
        if key not in TEMPLATE_DEFS:
            return None, f"Jenis email '{key}' tidak dikenal."
        if not isinstance(item, dict):
            return None, f"Template '{TEMPLATE_DEFS[key]['label']}' tidak valid."
        subject = str(item.get("subject") or "").strip()
        body = str(item.get("body") or "").strip()
        label = TEMPLATE_DEFS[key]["label"]
        if not subject or not body:
            return None, f"Judul dan isi email '{label}' wajib diisi."
        if len(subject) > MAX_SUBJECT:
            return None, f"Judul email '{label}' maksimal {MAX_SUBJECT} karakter."
        if len(body) > MAX_BODY:
            return None, f"Isi email '{label}' maksimal {MAX_BODY} karakter."
        clean[key] = {"subject": subject, "body": body}
    return clean, None


_PLACEHOLDER = re.compile(r"\{(\w+)\}")


def render(text: str, values: dict) -> str:
    return _PLACEHOLDER.sub(lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0), text)
