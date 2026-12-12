import base64
import hashlib
import hmac
import ipaddress
import os
import secrets
import time

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from database import SECRET

ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
SESSION_LIFETIME = 7200


def digest(value):
    return hmac.new(SECRET.read_bytes(), value.encode("utf-8"), hashlib.sha256).hexdigest()


def admin_hash(code, salt=None):
    salt = salt or secrets.token_bytes(16)
    derived = hashlib.scrypt(
        code.encode("utf-8"), salt=salt + SECRET.read_bytes(), n=16384, r=8, p=1, dklen=32
    )
    return "scrypt$" + salt.hex() + "$" + derived.hex()


def verify_admin(code, stored):
    if not stored.startswith("scrypt$"):
        return hmac.compare_digest(stored, digest(code))
    try:
        _, salt, _ = stored.split("$")
        return hmac.compare_digest(stored, admin_hash(code, bytes.fromhex(salt)))
    except (ValueError, TypeError):
        return False


def encrypt_code(uid, code):
    key = hmac.new(SECRET.read_bytes(), b"robosite-student-code-encryption-v1", hashlib.sha256).digest()
    nonce = secrets.token_bytes(12)
    encrypted = AESGCM(key).encrypt(nonce, code.encode("ascii"), uid.encode("ascii"))
    return base64.urlsafe_b64encode(nonce + encrypted).decode("ascii")


def decrypt_code(uid, token):
    key = hmac.new(SECRET.read_bytes(), b"robosite-student-code-encryption-v1", hashlib.sha256).digest()
    raw = base64.urlsafe_b64decode(token)
    return AESGCM(key).decrypt(raw[:12], raw[12:], uid.encode("ascii")).decode("ascii")


def make_code():
    code = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return code[:4] + "-" + code[4:]


def normal_code(value):
    return str(value).strip().upper().replace("-", "").replace(" ", "")


def login(handler, db, data):
    now = int(time.time())
    address = handler.client_address[0]
    if os.environ.get("ROBOSITE_TRUST_PROXY") == "1" and ipaddress.ip_address(address).is_loopback:
        forwarded = handler.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
        try:
            address = str(ipaddress.ip_address(forwarded))
        except ValueError:
            pass
    db.execute("BEGIN IMMEDIATE")
    db.execute("DELETE FROM attempts WHERE created < ?", (now - 900,))
    count = db.execute("SELECT COUNT(*) FROM attempts WHERE address=?", (address,)).fetchone()[0]
    total = db.execute("SELECT COUNT(*) FROM attempts").fetchone()[0]
    if count >= 12 or total >= 300:
        return handler.reply(429, {"error": "Слишком много попыток. Попробуйте через 15 минут."})
    code = str(data.get("code", ""))
    role = "admin" if data.get("admin") is True else "student"
    uid = None
    if role == "admin":
        row = db.execute("SELECT value FROM settings WHERE key='admin_hash'").fetchone()
        ok = bool(row and verify_admin(code, row["value"]))
    else:
        normalized = normal_code(code)
        row = (
            db.execute(
                "SELECT id FROM users WHERE code_hash=? AND active=1", (digest(normalized),)
            ).fetchone()
            if len(normalized) == 8
            else None
        )
        ok = bool(row)
        if row:
            uid = row["id"]
    if not ok:
        db.execute("INSERT INTO attempts VALUES(?,?)", (address, now))
        return handler.reply(401, {"error": "Код не подошёл."})
    old = handler.session(db)
    if old:
        db.execute("DELETE FROM sessions WHERE token_hash=?", (old["token_hash"],))
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(24)
    db.execute("DELETE FROM sessions WHERE expires<=?", (now,))
    db.execute(
        "INSERT INTO sessions VALUES(?,?,?,?,?,?)",
        (digest(token), role, uid, now, now + SESSION_LIFETIME, csrf),
    )
    if uid:
        db.execute(
            "INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)",
            (uid, "login", "Вход в профиль", now),
        )
    return handler.reply(
        200, {"ok": True, "role": role}, {"Set-Cookie": handler.cookie(token, SESSION_LIFETIME)}
    )
