import os, smtplib, ssl, logging
from email.message import EmailMessage
log = logging.getLogger('mailer')

def configured(): return bool(os.environ.get('SMTP_HOST') and os.environ.get('SMTP_USERNAME') and os.environ.get('SMTP_PASSWORD'))

def send(to, subject, text, html=None):
    if not configured():
        if os.environ.get('APP_ENV') == 'production': raise RuntimeError('Email is not configured')
        log.warning('DEV EMAIL to %s | %s\n%s', to, subject, text); print(f'[DEV EMAIL] to={to} subject={subject}\n{text}', flush=True); return
    m = EmailMessage(); m['Subject'] = subject; m['To'] = to
    m['From'] = os.environ.get('SMTP_FROM') or os.environ['SMTP_USERNAME']; m.set_content(text)
    if html: m.add_alternative(html, subtype='html')
    with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.environ.get('SMTP_PORT', 587)), timeout=20) as s:
        s.starttls(context=ssl.create_default_context()); s.login(os.environ['SMTP_USERNAME'], os.environ['SMTP_PASSWORD']); s.send_message(m)

def otp_html(code, purpose):
    return f"""<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;border:1px solid #e3e8e5;border-radius:12px">
<h2 style="color:#14532d;margin:0 0 8px">Groundwise AI</h2><p style="color:#333">Your {purpose} code:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#0b3d91;margin:12px 0">{code}</p>
<p style="color:#666;font-size:13px">It expires in {os.environ.get('OTP_TTL_MINUTES','10')} minutes. If you did not ask for it, ignore this email.</p></div>"""
