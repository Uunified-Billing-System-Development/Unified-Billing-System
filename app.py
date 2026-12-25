import os
import re
import json
import secrets
import hashlib
import hmac
import time
import unicodedata
import warnings
import argparse
import getpass
import sys
import tempfile
from io import BytesIO
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from functools import wraps
from html import escape
from pathlib import Path

import mysql.connector
from flask import (Flask, abort, flash, g, jsonify, redirect, render_template,
                   request, session, url_for, Response)
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.middleware.proxy_fix import ProxyFix
from PIL import Image, ImageOps, UnidentifiedImageError
import click

# Direct execution is for local developers. Importing app:app remains
# production-safe for a separately managed hosting environment.
DIRECT_LOCAL = __name__ == "__main__"
LOCAL_CONFIG_PATH = Path.home() / ".ubs-developer.json"
LOCAL_ARGS = None
LOCAL_SETTINGS = None

def provision_local_schema(settings):
    """Use the installed local MySQL server; no separate database process."""
    conn = mysql.connector.connect(host="127.0.0.1", port=settings["port"],
        user=settings["user"], password=settings["password"],
        charset="utf8mb4", connection_timeout=5)
    cursor = conn.cursor()
    try:
        # This bundled SQL file is deliberately a simple idempotent DDL script.
        sql = (Path(__file__).resolve().parent/"database.sql").read_text(encoding="utf-8")
        sql = re.sub(r"^--.*$","",sql,flags=re.M)
        for statement in sql.split(";"):
            if statement.strip():
                cursor.execute(statement)
                if cursor.with_rows: cursor.fetchall()
        conn.commit()
    finally:
        cursor.close()
        conn.close()

def local_settings(reconfigure=False):
    """Ask once for local MySQL credentials; never commit them to app.py."""
    if LOCAL_CONFIG_PATH.exists() and not reconfigure:
        try:
            settings=json.loads(LOCAL_CONFIG_PATH.read_text(encoding="utf-8"))
            if (not isinstance(settings,dict) or not isinstance(settings.get("user"),str)
                 or not settings["user"] or not isinstance(settings.get("password"),str)
                 or type(settings.get("port")) is not int or not 1<=settings["port"]<=65535
                 or not isinstance(settings.get("secret_key"),str) or len(settings["secret_key"])<32):
                raise ValueError("Invalid local configuration.")
        except (OSError,ValueError,TypeError):
            raise SystemExit("Could not read local settings. Run python app.py --configure-local.")
        # Ensure missing tables from a previous local schema version are created.
        provision_local_schema(settings)
        return settings

    if not sys.stdin.isatty():
        raise SystemExit("First run requires an interactive terminal. Run python app.py in your terminal.")
    print("First-time local setup — connect to the MySQL server on this computer.")
    user=input("MySQL username [root]: ").strip() or "root"
    port_text=input("MySQL port [3306]: ").strip() or "3306"
    try:
        port=int(port_text)
        if not 1<=port<=65535: raise ValueError
    except ValueError:
        raise SystemExit("Enter a valid MySQL port (1–65535).")
    password=getpass.getpass("MySQL password (press Enter only if your local account has no password): ")
    settings={"user":user,"port":port,"password":password,"secret_key":secrets.token_urlsafe(48)}
    # Save only after the local database connection and setup succeed.
    provision_local_schema(settings)
    fd,temp_path=tempfile.mkstemp(prefix=".ubs-developer-",dir=str(LOCAL_CONFIG_PATH.parent))
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as handle:
            json.dump(settings,handle,indent=2)
        if os.name=="posix": os.chmod(temp_path,0o600)
        os.replace(temp_path,LOCAL_CONFIG_PATH)
    finally:
        if os.path.exists(temp_path): os.unlink(temp_path)
    print("Local settings saved in your user profile. Keep this file private.")
    return settings

if DIRECT_LOCAL:
    if os.getenv("UBS_MODE")=="production":
        raise SystemExit("Production mode must be started by the deployment team using a production WSGI server.")
    parser=argparse.ArgumentParser(description="UBS local development server")
    parser.add_argument("--configure-local",action="store_true",help="Enter new local MySQL credentials")
    parser.add_argument("--reset-local-admin",action="store_true",help="Choose a new local administrator password")
    LOCAL_ARGS=parser.parse_args()
    try:
        LOCAL_SETTINGS=local_settings(LOCAL_ARGS.configure_local)
    except mysql.connector.Error as error:
        raise SystemExit("Local MySQL setup failed. Start MySQL and check the username/password and CREATE privileges. To re-enter them run python app.py --configure-local. Error: "+str(error))
    MODE="local"
else:
    MODE=os.getenv("UBS_MODE","production")
if MODE not in ("production", "local"):
    raise RuntimeError("UBS_MODE must be production or local.")
PRODUCTION = MODE == "production"
USER_PASSWORD_MIN_LENGTH = 12 if PRODUCTION else 6
SESSION_HOURS = 8
WINDOW_SECONDS = 15 * 60

def secret_value(name, default=""):
    filename = os.getenv(name + "_FILE")
    value = os.getenv(name)
    if filename and value is not None:
        raise RuntimeError(f"Set {name} or {name}_FILE, not both.")
    if filename:
        try:
            return Path(filename).read_text(encoding="utf-8").rstrip("\r\n")
        except OSError as error:
            raise RuntimeError(f"Cannot read secret file for {name}.") from error
    return value if value is not None else default

app = Flask(__name__)
if DIRECT_LOCAL:
    app.secret_key=LOCAL_SETTINGS["secret_key"]
    hosts=["localhost","127.0.0.1","192.168.1.53"]
    DB_CONFIG=dict(host="127.0.0.1",port=LOCAL_SETTINGS["port"],user=LOCAL_SETTINGS["user"],
                   password=LOCAL_SETTINGS["password"],database="ubs_dev",charset="utf8mb4",connection_timeout=5)
else:
    app.secret_key=secret_value("UBS_SECRET_KEY") or (None if PRODUCTION else secrets.token_hex(32))
    hosts=[h.strip() for h in os.getenv("UBS_TRUSTED_HOSTS","localhost,127.0.0.1" if not PRODUCTION else "").split(",") if h.strip()]
    DB_CONFIG=dict(host=os.getenv("UBS_DB_HOST","127.0.0.1"),
                   port=int(os.getenv("UBS_DB_PORT","3306")),
                   user=os.getenv("UBS_DB_USER","ubs_app"), password=secret_value("UBS_DB_PASSWORD"),
                   database=os.getenv("UBS_DB_NAME","ubs_dev"),charset="utf8mb4",connection_timeout=5)
if PRODUCTION:
    if not app.secret_key or len(app.secret_key) < 32 or not hosts:
        raise RuntimeError("Production needs a stable secret key (32+ characters) and UBS_TRUSTED_HOSTS.")
    if DB_CONFIG["user"].lower() == "root" or len(DB_CONFIG["password"]) < 16:
        raise RuntimeError("Production needs a non-root database user and strong database password.")
    if any(h.startswith(".") or "*" in h or "/" in h or h in ("localhost","127.0.0.1") for h in hosts):
        raise RuntimeError("Set exact public host names in UBS_TRUSTED_HOSTS.")
# For hosted environments, set this only for exactly one trusted reverse proxy.
if not DIRECT_LOCAL and os.getenv("UBS_TRUST_PROXY") == "1":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
app.config.update(MAX_CONTENT_LENGTH=3*1024*1024,
                  MAX_FORM_MEMORY_SIZE=200*1024, MAX_FORM_PARTS=100,
                  TRUSTED_HOSTS=hosts,
                  SESSION_COOKIE_NAME="__Host-ubs_session" if PRODUCTION else "ubs_session",
                  SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=PRODUCTION, SESSION_COOKIE_PATH="/",
                  SESSION_REFRESH_EACH_REQUEST=False,
                  PERMANENT_SESSION_LIFETIME=timedelta(hours=SESSION_HOURS))
# Managed database deployments can set their own CA file for verified TLS.
if not DIRECT_LOCAL and os.getenv("UBS_DB_SSL_CA"):
    DB_CONFIG.update(ssl_ca=os.environ["UBS_DB_SSL_CA"],
                     ssl_verify_cert=True, ssl_verify_identity=True)
DUMMY_PASSWORD_HASH = generate_password_hash(secrets.token_urlsafe(32))
Image.MAX_IMAGE_PIXELS = 10_000_000
PERMISSIONS = {"view_users","create_users","update_users","deactivate_users",
               "view_bills","create_bills","manage_payments","view_reports"}
PLANS = {"Basic Plan":(199,"Monthly"), "Standard Plan":(499,"Quarterly"),
         "Premium Plan":(999,"Yearly"), "Enterprise Plan":(1999,"Yearly")}

@contextmanager
def database():
    conn = mysql.connector.connect(**DB_CONFIG)
    cur = conn.cursor(dictionary=True)
    try:
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()

def query(sql, params=()):
    with database() as cur:
        cur.execute(sql, params)
        return cur.fetchall()

def one(sql, params=()):
    rows = query(sql, params)
    return rows[0] if rows else None

def json_value(value):
    if isinstance(value, (date, datetime)): return value.isoformat()
    if isinstance(value, Decimal): return float(value)
    if isinstance(value, dict): return {k:json_value(v) for k,v in value.items()}
    if isinstance(value, (list, tuple)): return [json_value(v) for v in value]
    return value

def result(value, status=200):
    return jsonify(json_value(value)), status

def data():
    d = request.get_json(silent=True)
    if not isinstance(d,dict): raise ValueError("Invalid request data.")
    return d

def txt(d, key, maximum=120, required=True):
    v = d.get(key,"")
    if not isinstance(v,str): raise ValueError(f"Invalid {key}.")
    v = v.strip()
    if (required and not v) or len(v)>maximum: raise ValueError(f"Enter valid {key}.")
    return v

def day(v):
    try: return date.fromisoformat(v)
    except (ValueError,TypeError): raise ValueError("Enter a valid date.")

def cash(v, zero=False, maximum="9999999999.99"):
    try:
        d = Decimal(str(v))
        if not d.is_finite() or d < 0 or (not zero and d==0) or d > Decimal(maximum) or d != d.quantize(Decimal(".01")):
            raise ValueError
        return d.quantize(Decimal(".01"))
    except (InvalidOperation,ValueError,TypeError):
        raise ValueError("Enter a valid monetary amount (up to two decimal places).")

def positive_int(v):
    try:
        if isinstance(v,bool): raise ValueError
        i = int(v)
        if Decimal(str(v)) != i or not 1 <= i <= 1000000: raise ValueError
        return i
    except (ValueError,TypeError,InvalidOperation,OverflowError):
        raise ValueError("Quantity must be a whole number between 1 and 1000000.")

def email_ok(v):
    return bool(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",v))

def admin_password(provided=None):
    password = provided if provided is not None else secret_value("UBS_ADMIN_PASSWORD")
    if not 16 <= len(password) <= 128 or password.casefold() in {"admin123", "adminpassword1234", "changemechangeme"}:
        raise ValueError("Initial administrator password must contain 16–128 characters and cannot be a default.")
    return password

def initialize_admin(provided=None):
    # Idempotent: never silently change an existing administrator password.
    with database() as cur:
        cur.execute("SELECT user_id,role,active,password_hash FROM users WHERE username=%s FOR UPDATE",("admin",))
        existing = cur.fetchone()
        if existing:
            if existing["user_id"] != "ADMIN" or existing["role"] != "admin" or not existing["active"]:
                raise ValueError("Administrator record requires manual review.")
            if check_password_hash(existing["password_hash"],"admin123"):
                raise ValueError("Unsafe legacy admin password. Run reset-admin before serving traffic.")
            return
        p = admin_password(provided)
        email = os.getenv("UBS_ADMIN_EMAIL", "admin@example.invalid")
        if not email_ok(email):
            raise ValueError("Invalid UBS_ADMIN_EMAIL.")
        cur.execute("""INSERT INTO users(user_id,username,full_name,email,password_hash,role,permissions)
            VALUES (%s,%s,%s,%s,%s,%s,%s)""",("ADMIN","admin","Administrator",email,
            generate_password_hash(p),"admin",json.dumps(sorted(PERMISSIONS))))

@app.cli.command("init-admin")
def init_admin_command():
    """Create the administrator from the external password secret, once."""
    try:
        initialize_admin()
    except (ValueError, mysql.connector.Error) as error:
        app.logger.exception("Administrator initialization failed")
        raise click.ClickException(str(error))
    click.echo("Administrator initialization verified.")

def reset_admin_password(provided=None):
    p=admin_password(provided)
    with database() as cur:
        cur.execute("SELECT user_id FROM users WHERE user_id=%s AND username=%s AND role='admin' FOR UPDATE",("ADMIN","admin"))
        if not cur.fetchone():
            raise ValueError("Initial administrator not found.")
        cur.execute("UPDATE users SET password_hash=%s,active=TRUE WHERE user_id=%s",(generate_password_hash(p),"ADMIN"))
        cur.execute("DELETE FROM user_sessions WHERE user_id=%s",("ADMIN",))

@app.cli.command("reset-admin")
def reset_admin_command():
    """Explicit administrator password rotation; invalidate its sessions."""
    try:
        reset_admin_password()
    except (ValueError,mysql.connector.Error) as error:
        app.logger.exception("Administrator reset failed")
        raise click.ClickException(str(error))
    click.echo("Administrator password rotated; previous admin sessions revoked.")

def token_digest(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()

def login_limit(username):
    # MySQL-backed counters work across all application processes.
    # Never store passwords or raw client IPs/usernames in the counter table.
    normalized = "".join(c for c in unicodedata.normalize("NFKD",username.casefold())
                         if not unicodedata.combining(c))
    addr = request.remote_addr or "unknown"
    now = int(time.time())
    bucket = now // WINDOW_SECONDS
    thresholds = {"ip:"+addr:60, "account:"+normalized:20,
                  "pair:"+addr+":"+normalized:10}
    keys = sorted((hmac.new(app.secret_key.encode("utf-8"), k.encode("utf-8"), hashlib.sha256).hexdigest(),v)
                  for k,v in thresholds.items())
    blocked = False
    with database() as cur:
        for key, maximum in keys:
            cur.execute("""INSERT INTO login_attempts(rate_key,window_id,attempts) VALUES(%s,%s,1)
                ON DUPLICATE KEY UPDATE attempts=LEAST(attempts+1,1000000)""",(key,bucket))
            cur.execute("SELECT attempts FROM login_attempts WHERE rate_key=%s AND window_id=%s",(key,bucket))
            if cur.fetchone()["attempts"] > maximum:
                blocked = True
    # Cleanup separately, avoiding extra locks during counter updates.
    if secrets.randbelow(40) == 0:
        try:
            with database() as cur:
                cur.execute("DELETE FROM login_attempts WHERE window_id < %s LIMIT 1000",(bucket-1,))
                cur.execute("DELETE FROM user_sessions WHERE expires_at < UTC_TIMESTAMP() LIMIT 1000")
        except mysql.connector.Error:
            app.logger.warning("Expired security record cleanup deferred")
    return WINDOW_SECONDS - now % WINDOW_SECONDS if blocked else 0

def revoke_current_session():
    token = session.get("auth_token")
    if isinstance(token,str) and re.fullmatch(r"[A-Za-z0-9_-]{43}",token):
        with database() as cur:
            cur.execute("DELETE FROM user_sessions WHERE token_hash=%s",(token_digest(token),))
    session.clear()

@app.before_request
def authenticate():
    g.user = None
    # Only health checks are accepted via the private HTTP port in production.
    if request.endpoint in ("healthz","readyz"): return
    if PRODUCTION and not request.is_secure:
        abort(400,description="HTTPS required.")
    if request.endpoint == "static": return
    if session.get("user_id"):
        token = session.get("auth_token")
        if isinstance(token,str) and re.fullmatch(r"[A-Za-z0-9_-]{43}",token):
            g.user = one("""SELECT u.user_id,u.username,u.full_name,u.role,u.permissions
                FROM users u JOIN user_sessions s ON s.user_id=u.user_id
                WHERE u.user_id=%s AND u.active=TRUE AND s.token_hash=%s AND s.expires_at>UTC_TIMESTAMP()""",
                (session["user_id"],token_digest(token)))
        if not g.user: session.clear()
        else:
            p=g.user["permissions"]
            g.user["permissions"] = set(json.loads(p) if isinstance(p,str) else p)
    if request.method not in ("GET","HEAD","OPTIONS"):
        token=request.headers.get("X-CSRF-Token") or request.form.get("_csrf","")
        csrf=session.get("csrf")
        if not isinstance(csrf,str) or not isinstance(token,str) or not re.fullmatch(r"[0-9a-f]{64}",token) or not secrets.compare_digest(token,csrf):
            return jsonify(message="Session expired or invalid request. Reload the page."),403

@app.get("/healthz")
def healthz():
    return jsonify(status="ok")

@app.get("/readyz")
def readyz():
    try:
        row=one("SELECT user_id FROM users WHERE user_id='ADMIN' AND role='admin' AND active=TRUE")
        # Fail readiness on missing infrastructure/schema as well as DB outage.
        query("SELECT token_hash FROM user_sessions LIMIT 0")
        query("SELECT rate_key FROM login_attempts LIMIT 0")
        if not row: return jsonify(status="not ready"),503
    except mysql.connector.Error:
        return jsonify(status="not ready"),503
    return jsonify(status="ready")

def allowed(*perms):
    return bool(g.user and (g.user["role"]=="admin" or not perms or g.user["permissions"].intersection(perms)))

def require(*perms):
    def deco(fn):
        @wraps(fn)
        def wrapped(*args,**kwargs):
            if not g.user:
                if "/api/" in request.path or request.path.startswith("/api/") or request.is_json:
                    return jsonify(message="Please log in again."),401
                return redirect("/index.html")
            if not allowed(*perms):
                if "/api/" in request.path or request.path.startswith("/api/") or request.is_json:
                    return jsonify(message="You do not have permission for this action."),403
                abort(403,description="You do not have permission for this action.")
            return fn(*args,**kwargs)
        return wrapped
    return deco

@app.errorhandler(ValueError)
def invalid(error):
    if request.is_json or "/api/" in request.path or request.path.startswith("/api/"):
        return jsonify(message=str(error)),400
    flash(str(error),"error")
    return redirect("/payment_status.html" if request.path.startswith("/api/payment-status/") else "/dashboard.html")

@app.errorhandler(mysql.connector.IntegrityError)
def conflict(error):
    return jsonify(message="Duplicate or related record prevents this operation."),409

@app.errorhandler(mysql.connector.Error)
def db_error(error):
    app.logger.exception("MySQL request failed")
    return jsonify(message="Database temporarily unavailable."),503

def render(page, payload=None, **context):
    session.setdefault("csrf",secrets.token_hex(32))
    return render_template(page, ubs_data=json_value(payload or {}), csrf=session["csrf"], **context)

@app.get("/")
def home(): return redirect("/dashboard.html" if g.user else "/index.html")

@app.route("/index.html",methods=["GET","POST"])
def login():
    if request.method=="POST":
        username=request.form.get("username","").strip()
        password=request.form.get("password","")
        if len(username)>80 or len(password)>128:
            return render("index.html",error="Invalid username or password."),401
        retry=login_limit(username)
        if retry:
            return render("index.html",error="Too many sign-in attempts. Please try again later."),429,{"Retry-After":str(retry)}
        user=one("SELECT user_id,password_hash FROM users WHERE username=%s AND active=TRUE",(username,))
        valid=check_password_hash(user["password_hash"] if user else DUMMY_PASSWORD_HASH,password)
        if user and valid:
            revoke_current_session()
            token=secrets.token_urlsafe(32)
            with database() as cur:
                cur.execute("""INSERT INTO user_sessions(token_hash,user_id,expires_at)
                    VALUES(%s,%s,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))""",(token_digest(token),user["user_id"]))
            session["user_id"]=user["user_id"]
            session["auth_token"]=token
            session["csrf"]=secrets.token_hex(32)
            session.permanent=True
            return redirect("/dashboard.html")
        return render("index.html",error="Invalid username or password."),401
    if g.user: return redirect("/dashboard.html")
    return render("index.html")

@app.get("/forgot_password.html")
def forgot(): return render("forgot_password.html")

@app.get("/logout_success.html")
def logout_success():
    if g.user: return redirect("/logout.html")
    return render("logout_success.html")

@app.post("/logout")
@require()
def logout():
    revoke_current_session()
    return redirect("/logout_success.html")

@app.route("/create_user.html",methods=["GET","POST"])
@require("create_users")
def create_user():
    if request.method=="GET": return render("create_user.html",minimum_password_length=USER_PASSWORD_MIN_LENGTH)
    d=request.form
    try:
        uid=txt(d,"userid",40); name=txt(d,"fullname"); username=txt(d,"username",80)
        email=txt(d,"email",254); phone=txt(d,"phone",10); dob=day(d.get("dob"))
        gender=txt(d,"gender",12); dept=txt(d,"department",50)
        password=d.get("password","")
        if not email_ok(email) or not re.fullmatch(r"[0-9]{10}",phone): raise ValueError("Enter valid email and phone.")
        if dob>date.today() or gender not in ("male","female","other") or dept not in ("administration","hr","management","finance","sales"): raise ValueError("Invalid user details.")
        if not USER_PASSWORD_MIN_LENGTH <= len(password) <= 128:
            raise ValueError(f"Password must contain at least {USER_PASSWORD_MIN_LENGTH} characters.")
        if (not re.search(r"[A-Z]", password)
                or len(re.findall(r"[0-9]", password)) < 2
                or len(re.findall(r"[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]", password)) < 2):
            raise ValueError("Password must contain at least 1 uppercase letter, 2 numbers and 2 special characters.")
        if password != d.get("confirm-password"):
            raise ValueError("Passwords do not match.")
        photo=request.files.get("photo"); photo_bytes=None; photo_mime=None
        if photo and photo.filename:
            raw=photo.read(2*1024*1024+1)
            if len(raw)>2*1024*1024:
                raise ValueError("Choose a PNG, JPEG or WebP photo under 2 MB.")
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("error", Image.DecompressionBombWarning)
                    with Image.open(BytesIO(raw), formats=["PNG","JPEG","WEBP"]) as image:
                        image=ImageOps.exif_transpose(image)
                        image.thumbnail((1024,1024))
                        # Re-encode instead of serving arbitrary bytes with a client-supplied MIME type.
                        output=BytesIO()
                        image.convert("RGB").save(output,format="JPEG",quality=85)
                        photo_bytes=output.getvalue()
                        photo_mime="image/jpeg"
            except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError,Image.DecompressionBombWarning):
                raise ValueError("Choose a valid PNG, JPEG or WebP photo under 2 MB.")
        with database() as cur:
            cur.execute("""INSERT INTO users(user_id,username,full_name,email,phone,gender,dob,department,password_hash,permissions,photo,photo_mime)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
              (uid,username,name,email,phone,gender,dob,dept,generate_password_hash(password),"[]",photo_bytes,photo_mime))
    except (ValueError,mysql.connector.IntegrityError) as e:
        return render("create_user.html",minimum_password_length=USER_PASSWORD_MIN_LENGTH,error="User ID, username or email already exists." if isinstance(e,mysql.connector.IntegrityError) else str(e)),400
    return redirect("/user_success.html")

ROLE_LABELS={"admin":"Administrator","manager":"Manager",
             "sales":"Sales Executive","employee":"Employee"}
PERMISSION_LABELS={permission:permission.replace("_"," ").title() for permission in PERMISSIONS}

@app.route("/assign_role.html",methods=["GET","POST"])
@require()
def assign_role():
    if g.user["role"]!="admin": abort(403)
    assigned_users=query("SELECT user_id,full_name,role,permissions FROM users ORDER BY user_id")
    for user in assigned_users:
        raw=user["permissions"]
        user["permissions"]=json.loads(raw) if isinstance(raw,str) else raw
    users=[user for user in assigned_users if user["user_id"]!="ADMIN"]
    context=dict(users=users,assigned_users=assigned_users,role_labels=ROLE_LABELS,permission_labels=PERMISSION_LABELS)
    if request.method=="POST":
        uid=request.form.get("user"); role=request.form.get("role")
        perms=set(request.form.getlist("permissions"))
        if role not in ROLE_LABELS or not perms<=PERMISSIONS or uid not in {x["user_id"] for x in users}:
            return render("assign_role.html",**context,error="Choose a valid user, role and permissions."),400
        with database() as cur:
            cur.execute("UPDATE users SET role=%s, permissions=%s WHERE user_id=%s",(role,json.dumps(sorted(perms)),uid))
            cur.execute("DELETE FROM user_sessions WHERE user_id=%s",(uid,))
        return redirect("/role_success.html")
    return render("assign_role.html",**context)

def customers():
    rows=query("""SELECT customer_id AS id, customer_name AS name, dob, gender, customer_type AS type,
    email,phone,alternate,address,city,state,pin,active FROM customers ORDER BY customer_id""")
    for r in rows:
        r["active"]=bool(r["active"])
        for k,v in r.items():
            if v is None: r[k]=""
    return rows

@app.get("/api/customers")
@require("view_bills","create_bills","manage_payments")
def list_customers(): return result(customers())

@app.route("/api/customers/<cid>",methods=["POST","PUT","PATCH"])
@require("create_bills")
def save_customer(cid):
    d=data()
    if not re.fullmatch(r"CUST[0-9]{3,15}",cid): raise ValueError("Use CUST followed by 3–15 digits.")
    with database() as cur:
        cur.execute("SELECT active FROM customers WHERE customer_id=%s FOR UPDATE",(cid,))
        found=cur.fetchone()
        if request.method=="PATCH":
            if not found: return jsonify(message="Customer not found."),404
            if type(d.get("active")) is not bool: raise ValueError("Invalid customer status.")
            cur.execute("UPDATE customers SET active=%s WHERE customer_id=%s",(d["active"],cid))
        else:
            if request.method=="POST" and found: return jsonify(message="Customer ID already exists."),409
            if request.method=="PUT" and not found: return jsonify(message="Customer not found."),404
            name=txt(d,"name"); dob=day(d["dob"]) if d.get("dob") else None
            gender=txt(d,"gender",20,False); typ=txt(d,"type",30); email=txt(d,"email",254)
            phone=txt(d,"phone",10); alt=txt(d,"alternate",10,False)
            addr=txt(d,"address",500); city=txt(d,"city"); state=txt(d,"state"); pin=txt(d,"pin",6)
            if typ not in ("Individual","Business","Wholesale") or gender not in ("","Male","Female","Other") or (dob and dob>date.today()):
                raise ValueError("Invalid customer information.")
            if not email_ok(email) or not re.fullmatch(r"\d{10}",phone) or (alt and not re.fullmatch(r"\d{10}",alt)) or not re.fullmatch(r"\d{6}",pin):
                raise ValueError("Enter valid email, phone and PIN code.")
            vals=(name,dob,gender,typ,email,phone,alt,addr,city,state,pin,cid)
            if found:
                cur.execute("""UPDATE customers SET customer_name=%s,dob=%s,gender=%s,customer_type=%s,email=%s,
                  phone=%s,alternate=%s,address=%s,city=%s,state=%s,pin=%s WHERE customer_id=%s""",vals)
            else:
                cur.execute("""INSERT INTO customers(customer_name,dob,gender,customer_type,email,phone,alternate,address,city,state,pin,customer_id)
                    VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",vals)
    return result(customers())

def plans(): return query("SELECT name,price,frequency,status FROM subscription_plans ORDER BY name")

@app.post("/api/plans")
@require("create_bills")
def save_plan():
    d=data(); name=txt(d,"name",100); action=d.get("action")
    if name not in PLANS: raise ValueError("Select a valid subscription plan.")
    with database() as cur:
        if action=="create":
            price=cash(d.get("price")); frequency=txt(d,"frequency",20)
            if frequency!=PLANS[name][1]: raise ValueError("Invalid billing frequency.")
            cur.execute("INSERT INTO subscription_plans(name,price,frequency) VALUES(%s,%s,%s)",(name,price,frequency))
        elif action=="status":
            status=d.get("status")
            if status not in ("Active","Inactive"): raise ValueError("Invalid plan status.")
            cur.execute("UPDATE subscription_plans SET status=%s WHERE name=%s",(status,name))
        else: raise ValueError("Invalid action.")
    return result(plans())

def pricing():
    return {"rules":query("""SELECT id,name,old_price AS oldPrice,new_price AS newPrice,effective_date AS date,status
                            FROM pricing_rules ORDER BY id"""),
            "history":query("SELECT message,created_at AS time FROM pricing_history ORDER BY id DESC")}

@app.post("/api/pricing")
@require("create_bills")
def save_pricing():
    d=data(); action=d.get("action"); rid=d.get("id")
    with database() as cur:
        old=None
        if rid:
            cur.execute("SELECT * FROM pricing_rules WHERE id=%s FOR UPDATE",(rid,))
            old=cur.fetchone()
            if not old: raise ValueError("Pricing rule not found.")
        if action=="save":
            name=txt(d,"name",100); old_price=cash(d.get("oldPrice"),True); new_price=cash(d.get("newPrice"))
            effective=day(d.get("date")); status=d.get("status")
            if name not in PLANS or status not in ("Approved","Pending") or effective<date.today(): raise ValueError("Enter valid plan, status and effective date (today or later).")
            if old and old["status"]=="Pending":
                cur.execute("UPDATE pricing_rules SET name=%s,old_price=%s,new_price=%s,effective_date=%s,status=%s WHERE id=%s",(name,old_price,new_price,effective,status,rid))
            else:
                if old: status="Pending"
                cur.execute("INSERT INTO pricing_rules(name,old_price,new_price,effective_date,status) VALUES(%s,%s,%s,%s,%s)",(name,old_price,new_price,effective,status))
            message=f"Saved {name}: ₹{new_price} from {effective}. Status: {status}"
        elif action=="approve" and old and old["status"]=="Pending":
            if old["effective_date"]<date.today(): raise ValueError("Effective date has passed. Edit the pending rule first.")
            cur.execute("UPDATE pricing_rules SET status='Approved' WHERE id=%s",(rid,)); message=f"Approved pricing for {old['name']}"
        elif action=="delete" and old and old["status"]=="Pending":
            cur.execute("DELETE FROM pricing_rules WHERE id=%s",(rid,)); message=f"Deleted pricing rule: {old['name']}"
        else: raise ValueError("Approved price versions cannot be deleted or overwritten.")
        cur.execute("INSERT INTO pricing_history(message) VALUES(%s)",(message,))
    return result(pricing())

def usage():
    return query("""SELECT u.id,u.customer_id AS usage_id,c.customer_name AS customer,u.product,u.quantity,
          u.from_date AS fromDate,u.to_date AS toDate,u.verified FROM usage_records u
          JOIN customers c ON c.customer_id=u.customer_id ORDER BY u.id""")

@app.get("/api/usage")
@require("view_bills","create_bills")
def list_usage(): return result(usage())

@app.post("/api/usage")
@require("create_bills")
def save_usage():
    d=data(); cid=txt(d,"usage_id",20); product=txt(d,"product",150)
    quantity=positive_int(d.get("quantity")); start=day(d.get("fromDate")); end=day(d.get("toDate"))
    if start>end: raise ValueError("From date cannot be after To date.")
    with database() as cur:
        cur.execute("SELECT customer_name,active FROM customers WHERE customer_id=%s FOR UPDATE",(cid,))
        c=cur.fetchone()
        if not c or not c["active"]: raise ValueError("Select an existing active customer ID.")
        if c["customer_name"].casefold()!=txt(d,"customer").casefold(): raise ValueError("Customer name does not match that ID.")
        cur.execute("INSERT INTO usage_records(customer_id,product,quantity,from_date,to_date) VALUES(%s,%s,%s,%s,%s)",(cid,product,quantity,start,end))
    return result(usage(),201)

@app.delete("/api/usage/<int:rid>")
@require("create_bills")
def delete_usage(rid):
    with database() as cur:
        cur.execute("DELETE FROM usage_records WHERE id=%s",(rid,))
    return result(usage())

@app.post("/api/usage/verify")
@require("create_bills")
def verify_usage():
    ids=data().get("ids")
    if not isinstance(ids,list) or not ids or len(ids)>1000 or any(type(i)!=int or i<=0 for i in ids): raise ValueError("Invalid records.")
    with database() as cur:
        cur.executemany("UPDATE usage_records SET verified=TRUE WHERE id=%s",[(i,) for i in ids])
    return result(usage())

@app.post("/api/usage/calculate")
@require("view_bills","create_bills")
def calculate_usage():
    d=data(); cid=txt(d,"customer",20)
    if not one("SELECT customer_id FROM customers WHERE customer_id=%s",(cid,)): raise ValueError("Customer ID not found.")
    try:
        q=Decimal(str(d.get("quantity"))); rate=Decimal(str(d.get("rate")))
        if not q.is_finite() or not rate.is_finite() or q<=0 or rate<=0: raise ValueError
        total=(q*rate).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
        if total>Decimal("9999999999.99"): raise ValueError
    except (ValueError,InvalidOperation,TypeError): raise ValueError("Enter valid positive quantity and rate.")
    return result({"total":total})

# Shared invoice and payment data, used by every Sprint 4 page.
INVOICE_SQL = """SELECT i.*,COALESCE(p.paid,0) AS paid
 FROM invoices i LEFT JOIN (SELECT invoice_id,SUM(amount) AS paid FROM payments
 WHERE status='Successful' GROUP BY invoice_id) p ON p.invoice_id=i.invoice_id"""
def invoice_rows(): return query(INVOICE_SQL+" ORDER BY i.invoice_id DESC")
def payment_status(r):
    if r["paid"]>=r["total_amount"]: return "Paid"
    if r["paid"]>0: return "Partially Paid"
    return "Unpaid"

def invoice_json(row):
    return {"invoiceNumber":row["invoice_number"],"invoiceDate":row["invoice_date"],
            "customerId":row["customer_id"],"customerName":row["customer_name"],
            "startDate":row["start_date"],"endDate":row["end_date"],"totalAmount":row["total_amount"]}

@app.get("/api/invoice-customers")
@require("view_bills","create_bills")
def invoice_customers():
    return result([{"id":c["id"],"name":c["name"],"status":"Active" if c["active"] else "Inactive"} for c in customers()])

@app.get("/api/invoices")
@require("view_bills","create_bills")
def invoice_list(): return result([invoice_json(r) for r in invoice_rows()])

@app.get("/api/invoices/<number>")
@require("view_bills","create_bills")
def invoice_details(number):
    row=one("SELECT * FROM invoices WHERE invoice_number=%s",(number,))
    if not row: return jsonify(message="Invoice not found."),404
    out=invoice_json(row)
    out["items"]=query("SELECT item_name AS itemName,quantity,price,amount FROM invoice_items WHERE invoice_id=%s ORDER BY item_id",(row["invoice_id"],))
    return result(out)

@app.post("/api/invoices")
@require("create_bills")
def create_invoice():
    d=data(); cid=txt(d,"customerId",20); invoice_date=day(d.get("invoiceDate"))
    start=day(d.get("startDate")); end=day(d.get("endDate"))
    if start>end: raise ValueError("Billing start date must not exceed end date.")
    items=d.get("items")
    if not isinstance(items,list) or not 1<=len(items)<=100: raise ValueError("Add between 1 and 100 line items.")
    validated=[]; total=Decimal("0")
    for item in items:
        if not isinstance(item,dict): raise ValueError("Invalid line item.")
        name=txt(item,"itemName",150); quantity=positive_int(item.get("quantity")); price=cash(item.get("price"),maximum="99999999.99")
        amount=price*quantity; total+=amount
        if total>Decimal("9999999999.99"): raise ValueError("Invoice total exceeds supported limit.")
        validated.append((name,quantity,price,amount))
    with database() as cur:
        cur.execute("SELECT customer_name,active FROM customers WHERE customer_id=%s FOR UPDATE",(cid,))
        c=cur.fetchone()
        if not c or not c["active"]: raise ValueError("Select an active customer.")
        cur.execute("""INSERT INTO invoices(customer_id,customer_name,invoice_date,start_date,end_date,total_amount)
                        VALUES(%s,%s,%s,%s,%s,%s)""",(cid,c["customer_name"],invoice_date,start,end,total))
        pk=cur.lastrowid
        # Preserve original INV001-style numbering. The unique index also protects
        # the case where a manual invoice already uses the same number.
        number=f"INV{pk:03d}"
        for attempt in range(5):
            try:
                cur.execute("UPDATE invoices SET invoice_number=%s WHERE invoice_id=%s",(number,pk))
                break
            except mysql.connector.IntegrityError:
                if attempt == 4: raise
                number=f"INV{pk:03d}-{secrets.token_hex(3).upper()}"
        cur.executemany("INSERT INTO invoice_items(invoice_id,item_name,quantity,price,amount) VALUES(%s,%s,%s,%s,%s)",
                        [(pk,*i) for i in validated])
    return result({"invoiceNumber":number,"message":f"{number} generated and saved successfully!"},201)

@app.post("/api/invoice-summary")
@require("view_bills","create_bills")
def invoice_summary():
    d=data(); items=d.get("items")
    if not isinstance(items,list) or len(items)>100: raise ValueError("Enter valid line items.")
    discount=cash(d.get("discount"),True,"100"); gst=cash(d.get("gst"),True,"100")
    amounts=[cash(i.get("price"),True,"99999999.99")*positive_int(i.get("quantity")) for i in items if isinstance(i,dict)]
    if len(amounts)!=len(items): raise ValueError("Invalid line item.")
    subtotal=sum(amounts,Decimal("0"))
    rounded=lambda n:n.quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    discount_amount=rounded(subtotal*discount/100); tax=rounded((subtotal-discount_amount)*gst/100)
    return result({"amounts":amounts,"subtotal":subtotal,"discount":discount_amount,"gst":tax,"total":subtotal-discount_amount+tax})

@app.get("/api/invoice-history/customers")
@require("view_bills","create_bills")
def history_customers():
    return result([dict(customer_id=c["id"],customer_name=c["name"],phone=c["phone"],email=c["email"],address=c["address"]) for c in customers()])

@app.get("/api/invoice-history")
@require("view_bills","create_bills")
def history_invoices():
    return result([dict(invoice_id=r["invoice_number"],customer_id=r["customer_id"],customer_name=r["customer_name"],
            invoice_date=r["invoice_date"],total=r["total_amount"],status=payment_status(r)) for r in invoice_rows()])

@app.get("/api/payment-invoices")
@require("manage_payments")
def payment_invoices():
    return result([dict(invoice_no=r["invoice_number"],customer_name=r["customer_name"],total_amount=r["total_amount"],
                       paid_amount=r["paid"],balance=r["total_amount"]-r["paid"]) for r in invoice_rows()])

@app.get("/api/payments")
@require("manage_payments")
def payments():
    return result(query("""SELECT p.payment_id,i.invoice_number AS invoice_no,i.customer_name,p.amount,p.payment_date,
                      p.payment_mode,p.transaction_ref,p.notes,p.status FROM payments p
                      JOIN invoices i ON i.invoice_id=p.invoice_id ORDER BY p.payment_id DESC"""))

def lock_invoice(cur,key,by_number=False):
    field="invoice_number" if by_number else "invoice_id"
    cur.execute(f"SELECT * FROM invoices WHERE {field}=%s FOR UPDATE",(key,))
    invoice=cur.fetchone()
    if not invoice: raise ValueError("Invoice not found.")
    cur.execute("SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE invoice_id=%s AND status='Successful'",(invoice["invoice_id"],))
    invoice["paid"]=cur.fetchone()["paid"]
    return invoice

def insert_payment(cur,pk,amount,payment_date,mode,ref=None,notes=None):
    cur.execute("""INSERT INTO payments(invoice_id,amount,payment_date,payment_mode,transaction_ref,notes)
                  VALUES(%s,%s,%s,%s,%s,%s)""",(pk,amount,payment_date,mode,ref,notes))
    return cur.lastrowid

@app.post("/api/payments")
@require("manage_payments")
def record_payment():
    d=data(); number=txt(d,"invoiceNo",30); amount=cash(d.get("amount"))
    mode=txt(d,"paymentMode",30); selected=day(d.get("paymentDate"))
    ref=txt(d,"transactionRef",100,False); notes=txt(d,"notes",300,False)
    if mode not in ("UPI","Cash","Card","Bank Transfer") or selected>date.today() or (mode!="Cash" and not ref):
        raise ValueError("Enter a valid payment date, mode and transaction reference.")
    with database() as cur:
        invoice=lock_invoice(cur,number,True)
        if amount>invoice["total_amount"]-invoice["paid"]:
            raise ValueError(f"Payment exceeds outstanding balance: ₹{invoice['total_amount']-invoice['paid']}")
        pk=insert_payment(cur,invoice["invoice_id"],amount,selected,mode,ref or None,notes or None)
    return result({"message":"Payment recorded successfully!","payment_id":pk},201)

@app.get("/payment_status.html")
@require("manage_payments")
def payment_management():
    rows=invoice_rows()
    summary={"total_amount":sum(r["total_amount"] for r in rows),
             "paid_amount":sum(r["paid"] for r in rows),
             "unpaid_amount":sum(r["total_amount"]-r["paid"] for r in rows)}
    invoices=[dict(id=r["invoice_id"],invoice_id=r["invoice_number"],customer_name=r["customer_name"],
                   amount=r["total_amount"],status="paid" if payment_status(r)=="Paid" else "unpaid",
                   status_label=payment_status(r)) for r in rows]
    return render("payment_status.html",summary=summary,invoices=invoices)

@app.post("/api/payment-status/add-invoice")
@require("manage_payments")
def add_invoice():
    try:
        d=request.form; number=txt(d,"invoice_id",30).upper(); name=txt(d,"customer_name"); amount=cash(d.get("amount")); status=d.get("status")
        if not re.fullmatch(r"[A-Z0-9_-]{1,30}",number) or status not in ("paid","unpaid"): raise ValueError("Choose a valid manual invoice number and status.")
        with database() as cur:
            cur.execute("SELECT customer_id,customer_name FROM customers WHERE customer_name=%s AND active=TRUE FOR UPDATE",(name,))
            matches=cur.fetchall()
            if len(matches)!=1: raise ValueError("Enter the exact name of an existing, active customer with a unique name.")
            c=matches[0]; today=date.today()
            cur.execute("""INSERT INTO invoices(invoice_number,customer_id,customer_name,invoice_date,start_date,end_date,total_amount)
                            VALUES(%s,%s,%s,%s,%s,%s,%s)""",(number,c["customer_id"],c["customer_name"],today,today,today,amount))
            pk=cur.lastrowid
            cur.execute("INSERT INTO invoice_items(invoice_id,item_name,quantity,price,amount) VALUES(%s,%s,1,%s,%s)",(pk,"Manual invoice",amount,amount))
            if status=="paid": insert_payment(cur,pk,amount,today,"Status adjustment",notes="Marked paid in payment status screen")
        flash("Invoice added successfully.","success")
    except (ValueError,mysql.connector.IntegrityError) as e:
        flash("Invoice ID already exists." if isinstance(e,mysql.connector.IntegrityError) else str(e),"error")
    return redirect("/payment_status.html")

@app.post("/api/payment-status/update-status/<int:invoice_pk>")
@require("manage_payments")
def update_status(invoice_pk):
    try:
        status=request.form.get("status")
        if status not in ("paid","unpaid"): raise ValueError("Invalid payment status.")
        with database() as cur:
            i=lock_invoice(cur,invoice_pk)
            if status=="paid":
                balance=i["total_amount"]-i["paid"]
                if balance>0: insert_payment(cur,invoice_pk,balance,date.today(),"Status adjustment",notes="Marked paid in payment status screen")
            else:
                cur.execute("""SELECT COUNT(*) AS n FROM payments WHERE invoice_id=%s AND status='Successful'
                             AND payment_mode <> 'Status adjustment'""",(invoice_pk,))
                if cur.fetchone()["n"]: raise ValueError("Recorded payments exist. Cannot mark this invoice unpaid without reversing actual payments.")
                cur.execute("""UPDATE payments SET status='Voided' WHERE invoice_id=%s AND payment_mode='Status adjustment'
                             AND status='Successful'""",(invoice_pk,))
        flash("Payment status updated successfully.","success")
    except ValueError as e: flash(str(e),"error")
    return redirect("/payment_status.html")

@app.post("/api/payment-status/delete-invoice/<int:invoice_pk>")
@require("manage_payments")
def delete_invoice(invoice_pk):
    try:
        with database() as cur:
            lock_invoice(cur,invoice_pk)
            cur.execute("SELECT COUNT(*) AS n FROM payments WHERE invoice_id=%s",(invoice_pk,))
            if cur.fetchone()["n"]: raise ValueError("Cannot delete an invoice with payment history.")
            cur.execute("DELETE FROM invoices WHERE invoice_id=%s",(invoice_pk,))
        flash("Invoice deleted successfully.","success")
    except ValueError as e: flash(str(e),"error")
    return redirect("/payment_status.html")

@app.get("/profile-placeholder")
@require()
def profile_placeholder():
    # No logo or image files required: keep the original avatar layout.
    return Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e2e8f0"/><circle cx="50" cy="35" r="17" fill="#94a3b8"/><path d="M18 91a32 32 0 0 1 64 0" fill="#94a3b8"/></svg>',
                    mimetype="image/svg+xml")

@app.get("/profile-photo")
@require()
def profile_photo():
    user=one("SELECT photo,photo_mime FROM users WHERE user_id=%s",(g.user["user_id"],))
    if not user or not user["photo"]: return profile_placeholder()
    response=Response(user["photo"],mimetype=user["photo_mime"])
    response.headers["Cache-Control"]="no-store"
    response.headers["X-Content-Type-Options"]="nosniff"
    return response

# Original page URLs: preserve links and layouts, while using shared records.
PAGES = {
 "dashboard.html": ((),None),
 "logout.html": ((),None),
 "user_success.html": (("create_users",),None),
 "role_success.html": (("update_users",),None),
 "sprint2.html": (("view_bills","create_bills"),"customers"),
 "create_customer.html": (("create_bills",),"customers"),
 "update_customer.html": (("create_bills",),"customers"),
 "search_customer.html": (("view_bills","create_bills"),"customers"),
 "deactivate_customer.html": (("create_bills",),"customers"),
 "pricing.html": (("view_bills","create_bills"),"pricing"),
 "subscription.html": (("view_bills","create_bills"),"plans"),
 "enter_usage.html": (("create_bills",),"usage"),
 "saved_usage.html": (("view_bills","create_bills"),"usage"),
 "usage_history.html": (("view_bills","create_bills"),"usage"),
 "usage_charges.html": (("view_bills","create_bills"),None),
}
@app.get("/generate_invoice.html")
@require("view_bills","create_bills")
def uc16(): return render("generate_invoice.html")
@app.get("/invoice_summary.html")
@require("view_bills","create_bills")
def uc17(): return render("invoice_summary.html")
@app.get("/invoice_history.html")
@require("view_bills","create_bills")
def uc20(): return render("invoice_history.html")
@app.get("/payment.html")
@require("manage_payments")
def uc21(): return render("payment.html")

@app.get("/<path:page>")
@require()
def original_page(page):
    if page not in PAGES: abort(404)
    perms,kind=PAGES[page]
    if not allowed(*perms): abort(403)
    payload={}
    if kind=="customers": payload={"customers":customers()}
    if kind=="pricing": payload=pricing()
    if kind=="plans": payload={"plans":plans()}
    if kind=="usage": payload={"usage":usage(),"customers":customers()}
    return render(page,payload,display_name=g.user["full_name"])

# Original shared sidebar implementation, merged into this single backend file.

MENU_GROUPS = [
    {"label": "Dashboard", "url": "/dashboard.html", "icon": "dashboard"},
    {"label": "Customers", "icon": "users", "children": [
        ("Add Customer", "/create_customer.html"),
        ("Search Customers", "/search_customer.html"),
        ("Update Customer", "/update_customer.html"),
        ("Customer Status", "/deactivate_customer.html"),
    ]},
    {"label": "User Access", "icon": "shield", "children": [
        ("Create User", "/create_user.html"),
        ("Roles & Permissions", "/assign_role.html"),
    ]},
    {"label": "Subscriptions", "url": "/subscription.html", "icon": "refresh"},
    {"label": "Pricing", "url": "/pricing.html", "icon": "tag"},
    {"label": "Usage", "icon": "clock", "children": [
        ("Enter Usage", "/enter_usage.html"),
        ("Usage History", "/usage_history.html"),
        ("Usage Charges", "/usage_charges.html"),
    ]},
    {"label": "Invoices", "icon": "file", "children": [
        ("Generate Invoice", "/generate_invoice.html"),
        ("Invoice Summary", "/invoice_summary.html"),
        ("Invoice History", "/invoice_history.html"),
    ]},
    {"label": "Payments", "icon": "card", "children": [
        ("Payments", "/payment.html"),
        ("Payment Status", "/payment_status.html"),
    ]},
    {"label": "Logout", "url": "/logout.html", "icon": "logout"},
]

ICONS = {
    "dashboard": '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    "users": '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M22 21v-2a4 4 0 0 0-3-3.9"/>',
    "shield": '<path d="M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    "refresh": '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    "tag": '<path d="M2 5v6l9 9a2 2 0 0 0 3 0l4-4a2 2 0 0 0 0-3L9 4H3a1 1 0 0 0-1 1Z"/><path d="m15 5 6.5 6.5a3 3 0 0 1 0 4L18 19M6.5 8.5h.01"/>',
    "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    "file": '<path d="M6 2h9l5 5v15H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h6M8 13h8M8 17h8"/>',
    "card": '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    "logout": '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    "panel": '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path class="ubs-arrow" d="m16 15-3-3 3-3"/>',
}

def _icon(name):
    return f'<svg class="ubs-svg" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>'

PROFILE = (
    '<div class="ubs-profile">'
    '<span class="ubs-avatar">'
    '<img src="/profile-photo" alt="Profile photo">'
    '</span><a class="ubs-logout" href="/logout.html">Logout</a></div>'
)

def clean_header(html, profile=False):
    """Keeps only the title in the page header, plus the profile on signed-in pages."""
    def rebuild(match):
        opening, inner, closing = match.groups()
        inner = re.sub(r"<p\b.*?</p>", "", inner, flags=re.S)
        if profile:
            opening = opening[:-1] + ' data-ubs-header>'
            inner += PROFILE
        return opening + inner + closing
    return re.sub(r"(<header\b[^>]*>)(.*?)(</header>)", rebuild, html, count=1, flags=re.S)

def _sidebar_html():
    parts = [
        '<div class="ubs-shell">',
        '<aside class="ubs-sidebar" id="ubsSidebar" aria-label="Main navigation">',
        '<div class="ubs-side-top">',
        '<button class="ubs-collapse-btn" id="ubsCollapseBtn" type="button" aria-label="Collapse sidebar" title="Collapse sidebar">' + _icon("panel") + '</button>',
        '<span class="ubs-side-caption">UBS</span>',
        '</div><nav class="ubs-side-nav">'
    ]
    for item in MENU_GROUPS:
        label = escape(item["label"])
        icon = _icon(item["icon"])
        if item.get("children"):
            children = "".join(
                f'<a class="ubs-sub-link" href="{escape(url, quote=True)}">{escape(name)}</a>'
                for name, url in item["children"]
            )
            parts.append(
                f'<section class="ubs-nav-group">'
                f'<button class="ubs-nav-trigger" type="button" aria-expanded="false" title="{label}">'
                f'<span class="ubs-nav-icon" aria-hidden="true">{icon}</span>'
                f'<span class="ubs-nav-label">{label}</span><span class="ubs-chevron">›</span></button>'
                f'<div class="ubs-submenu">{children}</div></section>'
            )
        else:
            parts.append(
                f'<a class="ubs-nav-link" href="{escape(item["url"], quote=True)}" title="{label}">'
                f'<span class="ubs-nav-icon" aria-hidden="true">{icon}</span>'
                f'<span class="ubs-nav-label">{label}</span></a>'
            )
    parts.extend(['</nav></aside>', '<div class="ubs-main-area">'])
    return "".join(parts)

def add_menu(response):
    if response.status_code not in (200,400) or response.mimetype != "text/html":
        return response
    response.direct_passthrough = False
    html = response.get_data(as_text=True)
    if 'id="ubsSidebar"' in html:
        return response

    html = clean_header(html, profile=True)

    # Replace the page's old horizontal navigation, or insert the sidebar after header.
    html, replaced = re.subn(r"<nav\b.*?</nav>", lambda m: _sidebar_html(), html,
                             count=1, flags=re.S | re.I)
    if not replaced:
        html, inserted = re.subn(r"</header>", "</header>" + _sidebar_html(), html,
                                 count=1, flags=re.I)
        if not inserted:
            html = re.sub(r"<body[^>]*>", lambda m: m.group(0) + _sidebar_html(),
                          html, count=1, flags=re.I)

    # Keep the original footer outside the application content wrapper.
    if re.search(r"<footer\b", html, flags=re.I):
        html = re.sub(r"<footer\b", "</div></div><footer", html, count=1, flags=re.I)
    else:
        html = re.sub(r"</body>", "</div></div></body>", html, count=1, flags=re.I)

    assets = ""
    if re.search(r"</head>", html, flags=re.I):
        html = re.sub(r"</head>", assets + "</head>", html, count=1, flags=re.I)
    response.set_data(html)
    return response

# Security policy: all executable JS lives in the shared app.js. Existing visual
# CSS uses inline style attributes, so only style-src permits inline CSS.
@app.after_request
def decorate(response):
    response.headers["X-Content-Type-Options"]="nosniff"
    response.headers["X-Frame-Options"]="DENY"
    response.headers["Referrer-Policy"]="no-referrer"
    response.headers["Permissions-Policy"]="camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"]=(
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; "
        "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    if PRODUCTION and request.is_secure:
        response.headers["Strict-Transport-Security"]="max-age=31536000"
    if request.endpoint=="static":
        return response
    # Protect JSON APIs, profile images, auth pages and HTML from shared caches.
    response.headers["Cache-Control"]="no-store"
    if response.mimetype!="text/html": return response
    if request.path in ("/index.html","/forgot_password.html","/logout_success.html"):
        if response.status_code in (200,400,401,429):
            response.set_data(clean_header(response.get_data(as_text=True)))
        return response
    if getattr(g,"user",None): return add_menu(response)
    return response

def prompt_local_admin_password():
    if not sys.stdin.isatty():
        raise SystemExit("Choose the first administrator password in an interactive terminal.")
    while True:
        chosen=getpass.getpass("Choose local admin password (16–128 characters): ")
        try: admin_password(chosen)
        except ValueError as error:
            print(error)
            continue
        if chosen==getpass.getpass("Confirm local admin password: "):
            return chosen
        print("Passwords do not match. Try again.")

if DIRECT_LOCAL:
    try:
        existing=one("SELECT user_id FROM users WHERE username=%s",("admin",))
        if LOCAL_ARGS.reset_local_admin:
            if existing:
                reset_admin_password(prompt_local_admin_password())
                print("Local administrator password changed; old sessions revoked.")
            else:
                initialize_admin(prompt_local_admin_password())
                print("Local administrator created.")
            raise SystemExit(0)
        if existing:
            initialize_admin()
        else:
            print("Create your local UBS login. Username: admin")
            initialize_admin(prompt_local_admin_password())
    except (ValueError,mysql.connector.Error) as error:
        raise SystemExit("Administrator setup failed. To choose a new local administrator password run python app.py --reset-local-admin. Error: "+str(error))
    print("UBS developer application: http://127.0.0.1:8080/ or http://192.168.1.53:8080/")
    print("Database: ubs_dev. Username: admin. Use the password chosen at setup.")
    app.run(host="0.0.0.0",port=8080,debug=False)
