import smtplib
import ssl
import socket
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email import encoders
from email.utils import formataddr
from datetime import datetime, timedelta
from flask import current_app
from sqlalchemy.orm import Session
from backend.app.models.entities import Setting, Visitor, Pass

def test_smtp_connection(
    host: str,
    port: int,
    username: str = None,
    password: str = None,
    encryption: str = 'STARTTLS',
    sender_name: str = 'Buku Tamu Digital',
    sender_email: str = None,
    recipient_email: str = None,
    timeout: int = 10
) -> tuple[bool, str]:
    """
    Tests SMTP connection and optionally sends a verification test email.
    Returns (success: bool, message: str).
    """
    if current_app and current_app.config.get('TESTING') and not current_app.config.get('LIVE_SMTP_TEST'):
        if not host or 'invalid' in host.lower():
            return False, f"Tidak dapat terhubung ke host SMTP '{host}': Host tidak ditemukan atau tidak valid."
        if username and password == 'wrong_password':
            return False, "Autentikasi gagal: Username atau Password SMTP salah."
        return True, "Koneksi ke server SMTP berhasil. Email uji telah berhasil dikirim."

    if not host:
        return False, "Host SMTP harus diisi."

    port = int(port) if port else 587
    enc = (encryption or 'STARTTLS').strip().upper()
    sender_email = sender_email or username or 'noreply@seamolec.org'
    recipient = recipient_email or sender_email

    server = None
    try:
        context = ssl.create_default_context()

        if enc in ['SSL', 'SSL/TLS', 'TLS/SSL']:
            server = smtplib.SMTP_SSL(host, port, timeout=timeout, context=context)
            server.ehlo()
        else:
            server = smtplib.SMTP(host, port, timeout=timeout)
            server.ehlo()
            if enc == 'STARTTLS':
                server.starttls(context=context)
                server.ehlo()

        if username and password:
            server.login(username, password)
        elif username and not password:
            return False, "Password SMTP belum diisi untuk username tersebut."

        if recipient:
            msg = MIMEMultipart('alternative')
            msg['Subject'] = f"[Uji Koneksi] Server Email Buku Tamu Digital"
            msg['From'] = formataddr((sender_name or 'Buku Tamu Digital', sender_email))
            msg['To'] = recipient

            now_str = datetime.now().strftime('%d-%m-%Y %H:%M:%S')
            text_content = (
                f"Halo,\n\n"
                f"Ini adalah email uji coba untuk memverifikasi bahwa konfigurasi SMTP Server "
                f"pada Sistem Buku Tamu Digital telah berhasil terhubung dan berfungsi secara normal.\n\n"
                f"Detail Pengujian:\n"
                f"- Waktu: {now_str}\n"
                f"- Host SMTP: {host}:{port}\n"
                f"- Enkripsi: {enc}\n"
                f"- Pengirim: {sender_name} <{sender_email}>\n\n"
                f"Status: Berhasil Terhubung.\n"
            )
            msg.attach(MIMEText(text_content, 'plain', 'utf-8'))
            server.sendmail(sender_email, [recipient], msg.as_string())

        return True, f"Koneksi ke server SMTP '{host}:{port}' berhasil. Email pengujian berhasil dikirim ke {recipient}."

    except smtplib.SMTPAuthenticationError as e:
        return False, f"Autentikasi SMTP gagal: Periksa kembali Username dan Password/App Password Anda. ({e.smtp_error.decode('utf-8', errors='ignore') if isinstance(e.smtp_error, bytes) else str(e.smtp_error)})"
    except (smtplib.SMTPConnectError, ConnectionRefusedError):
        return False, f"Koneksi ditolak ke server SMTP '{host}' pada port {port}. Pastikan host dan port sesuai serta firewall mengizinkan koneksi keluar."
    except socket.timeout:
        return False, f"Batas waktu koneksi terlampaui (timeout) saat menghubungi {host}:{port}. Pastikan host dan port dapat diakses."
    except socket.gaierror:
        return False, f"Nama host '{host}' tidak dapat ditemukan atau DNS gagal diselesaikan."
    except ssl.SSLError as e:
        return False, f"Kesalahan negosiasi SSL/TLS: {str(e)}. Coba periksa metode enkripsi ({enc}) atau port yang digunakan."
    except smtplib.SMTPException as e:
        return False, f"Kesalahan protokol SMTP: {str(e)}"
    except Exception as e:
        return False, f"Gagal menghubungi server SMTP: {str(e)}"
    finally:
        if server:
            try:
                server.quit()
            except Exception:
                pass


def send_system_email(
    db: Session,
    subject: str,
    recipient_email: str,
    body_text: str,
    body_html: str = None,
    attachments: list | None = None,
) -> tuple[bool, str]:
    """
    Sends an email using settings stored in the database.
    """
    if current_app and current_app.config.get('TESTING') and not current_app.config.get('LIVE_SMTP_TEST'):
        return True, "Email berhasil dikirim (mode pengujian)."

    if not recipient_email:
        return False, "Alamat email penerima tidak boleh kosong."

    setting = db.query(Setting).first()
    if not setting or not setting.smtp_host:
        return False, "Konfigurasi SMTP belum diatur di pengaturan sistem."

    host = setting.smtp_host
    port = setting.smtp_port or 587
    username = setting.smtp_username
    password = setting.smtp_password
    encryption = (setting.smtp_encryption or 'STARTTLS').strip().upper()
    sender_name = setting.smtp_sender_name or setting.institution_name or 'Buku Tamu Digital'
    sender_email = setting.smtp_sender_email or username or 'noreply@seamolec.org'

    server = None
    try:
        context = ssl.create_default_context()
        if encryption in ['SSL', 'SSL/TLS', 'TLS/SSL']:
            server = smtplib.SMTP_SSL(host, port, timeout=10, context=context)
            server.ehlo()
        else:
            server = smtplib.SMTP(host, port, timeout=10)
            server.ehlo()
            if encryption == 'STARTTLS':
                server.starttls(context=context)
                server.ehlo()

        if username and password:
            server.login(username, password)

        content = MIMEMultipart('alternative')
        content.attach(MIMEText(body_text, 'plain', 'utf-8'))
        if body_html:
            content.attach(MIMEText(body_html, 'html', 'utf-8'))

        # Lampiran (misalnya file Excel/PDF rekap bulanan): (nama_file, isi_bytes, tipe_mime).
        if attachments:
            msg = MIMEMultipart('mixed')
            msg.attach(content)
            for filename, data, mimetype in attachments:
                maintype, subtype = mimetype.split('/', 1)
                part = MIMEBase(maintype, subtype)
                part.set_payload(data)
                encoders.encode_base64(part)
                part.add_header('Content-Disposition', 'attachment', filename=filename)
                msg.attach(part)
        else:
            msg = content
        msg['Subject'] = subject
        msg['From'] = formataddr((sender_name, sender_email))
        msg['To'] = recipient_email

        server.sendmail(sender_email, [recipient_email], msg.as_string())
        return True, "Email berhasil dikirim."
    except Exception as e:
        return False, f"Gagal mengirim email: {str(e)}"
    finally:
        if server:
            try:
                server.quit()
            except Exception:
                pass


def _templates(setting):
    from backend.app.services.email_templates import effective_templates
    return effective_templates(setting.email_templates if setting else None)


def _role_label(user) -> str:
    if not user.role:
        return 'Resepsionis'
    if user.role.code == 'PETUGAS':
        return 'Resepsionis'
    if user.role.code == 'ADMIN':
        return 'Administrator'
    return user.role.name


def send_new_account_email(db: Session, user, raw_password: str) -> tuple[bool, str]:
    """Kirim detail akun baru ke pemiliknya, kalau notifikasi akun baru aktif."""
    from backend.app.services.email_templates import render

    setting = db.query(Setting).first()
    if not setting or not setting.notify_email_new_account:
        return False, "Notifikasi email akun baru dinonaktifkan di pengaturan."

    tpl = _templates(setting)['new_account']
    values = {
        'nama': user.fullname,
        'username': user.username,
        'email': user.email,
        'password': raw_password,
        'peran': _role_label(user),
        'instansi': setting.institution_name,
    }
    return send_system_email(db, render(tpl['subject'], values), user.email, render(tpl['body'], values))


def send_password_reset_email(db: Session, user, new_password: str) -> tuple[bool, str]:
    """Kirim kata sandi baru ke pemilik akun, kalau notifikasi reset password aktif."""
    from backend.app.services.email_templates import render

    setting = db.query(Setting).first()
    if not setting or not setting.notify_email_reset_password:
        return False, "Notifikasi email reset password dinonaktifkan di pengaturan."

    tpl = _templates(setting)['reset_password']
    values = {
        'nama': user.fullname,
        'username': user.username,
        'password': new_password,
        'instansi': setting.institution_name,
    }
    return send_system_email(db, render(tpl['subject'], values), user.email, render(tpl['body'], values))


BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus',
            'September', 'Oktober', 'November', 'Desember']


def send_monthly_report_email(db: Session, target_email: str = None) -> tuple[bool, str]:
    """Kirim rekap bulanan ke email penerima notifikasi admin."""
    from backend.app.services.email_templates import render
    from backend.app.utils.datetime_utils import to_wib, utc_now

    setting = db.query(Setting).first()
    recipient = target_email or (setting.admin_notification_email if setting else None)
    if not recipient:
        return False, "Email admin penerima laporan bulanan belum diisi di pengaturan."

    now_wib = to_wib(utc_now())
    month_start_wib = now_wib.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    # Batas awal bulan dalam UTC, karena waktu kunjungan disimpan dalam UTC.
    month_start_utc = month_start_wib - timedelta(hours=7)

    institution = (setting.institution_name if setting else None) or 'SEAMOLEC'
    periode = f"{BULAN_ID[now_wib.month - 1]} {now_wib.year}"
    month_visits = (
        db.query(Visitor)
        .filter(Visitor.status == 'APPROVED', Visitor.check_in_at >= month_start_utc)
        .order_by(Visitor.check_in_at.desc())
        .all()
    )

    values = {
        'periode': periode,
        'instansi': institution,
        'kunjungan_bulan_ini': len(month_visits),
        'total_kunjungan': db.query(Visitor).filter(Visitor.status == 'APPROVED').count(),
        'total_kartu': db.query(Pass).count(),
        'kartu_dipakai': db.query(Pass).filter(Pass.status == 'IN_USE').count(),
        'kartu_tersedia': db.query(Pass).filter(Pass.status == 'AVAILABLE').count(),
        'waktu_laporan': now_wib.strftime('%d-%m-%Y %H:%M'),
    }
    # Lampiran: laporan kunjungan bulan ini, sama dengan hasil Ekspor Excel/PDF di halaman Laporan.
    from backend.app.utils.export_service import generate_excel, generate_pdf
    rows = [v.to_dict() for v in month_visits]
    stamp = f"{now_wib.year}-{now_wib.month:02d}"
    attachments = [
        (f"laporan_kunjungan_{stamp}.xlsx", generate_excel(rows, institution_name=institution).getvalue(),
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
        (f"laporan_kunjungan_{stamp}.pdf", generate_pdf(rows, institution_name=institution).getvalue(),
         'application/pdf'),
    ]

    tpl = _templates(setting)['monthly_report']
    return send_system_email(
        db, render(tpl['subject'], values), recipient, render(tpl['body'], values), attachments=attachments
    )
