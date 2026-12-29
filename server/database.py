import os
import secrets
import sqlite3
import time
from pathlib import Path

from catalog import LESSONS

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("ROBOSITE_DATA", str(ROOT.parent / "RoboSite-data"))).resolve()
DB = DATA / "portal.sqlite3"
SECRET = DATA / "secret.key"


class ClosingConnection(sqlite3.Connection):
    def __exit__(self, *args):
        try:
            return super().__exit__(*args)
        finally:
            self.close()


def connect():
    db = sqlite3.connect(DB, timeout=15, factory=ClosingConnection)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialise():
    DATA.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not SECRET.exists():
        fd = os.open(SECRET, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(secrets.token_bytes(32))
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, first TEXT NOT NULL, last TEXT NOT NULL,
          middle TEXT NOT NULL DEFAULT '', birth TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT 'robot',
          avatar_data BLOB, avatar_type TEXT, about TEXT NOT NULL DEFAULT '', code_hash TEXT NOT NULL UNIQUE,
          active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, role TEXT NOT NULL, user_id TEXT,
          created INTEGER NOT NULL, expires INTEGER NOT NULL, csrf TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts (address TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS attempts_time ON attempts(created);
        CREATE TABLE IF NOT EXISTS guide_seen (
          user_id TEXT NOT NULL REFERENCES users(id), step TEXT NOT NULL, created INTEGER NOT NULL,
          PRIMARY KEY(user_id,step));
        CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL,
          detail TEXT NOT NULL, created INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE INDEX IF NOT EXISTS activity_by_date ON activity(created);
        CREATE INDEX IF NOT EXISTS latest_activity ON activity(user_id,created DESC,id DESC);
        CREATE TABLE IF NOT EXISTS progress (user_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
          updated INTEGER NOT NULL, PRIMARY KEY(user_id, kind), FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS typing_rotation (participant TEXT NOT NULL, language TEXT NOT NULL,
          difficulty INTEGER NOT NULL, seen TEXT NOT NULL, PRIMARY KEY(participant,language,difficulty));
        CREATE TABLE IF NOT EXISTS typing_challenges (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_hash TEXT NOT NULL,
          language TEXT NOT NULL, difficulty INTEGER NOT NULL, text TEXT NOT NULL, started REAL NOT NULL, used INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS typing_results (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, language TEXT NOT NULL,
          difficulty INTEGER NOT NULL, chars INTEGER NOT NULL, elapsed REAL NOT NULL, cpm INTEGER NOT NULL, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS teacher_typing_bests (language TEXT NOT NULL, difficulty INTEGER NOT NULL,
          cpm INTEGER NOT NULL, PRIMARY KEY(language, difficulty));
        CREATE TABLE IF NOT EXISTS token_ledger (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL,
          reason TEXT NOT NULL, source TEXT NOT NULL, created INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS teacher_progress (user_id TEXT NOT NULL, item TEXT NOT NULL, checked INTEGER NOT NULL,
          updated INTEGER NOT NULL, PRIMARY KEY(user_id,item), FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE INDEX IF NOT EXISTS ledger_source ON token_ledger(user_id,source);
        CREATE TABLE IF NOT EXISTS scratch_projects (
          id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), lesson TEXT, title TEXT NOT NULL,
          state TEXT DEFAULT 'draft', note TEXT DEFAULT '', archived INTEGER DEFAULT 0,
          revision INTEGER DEFAULT 0, updated INTEGER NOT NULL, preview TEXT DEFAULT '');
        CREATE UNIQUE INDEX IF NOT EXISTS scratch_main ON scratch_projects(owner,lesson) WHERE archived=0;
        CREATE TABLE IF NOT EXISTS scratch_versions (
          project TEXT REFERENCES scratch_projects(id), version INTEGER, created INTEGER NOT NULL,
          checkpoint INTEGER NOT NULL, body BLOB NOT NULL, PRIMARY KEY(project,version));
        CREATE UNIQUE INDEX IF NOT EXISTS one_python_award ON token_ledger(user_id,source) WHERE source LIKE 'python:%';
        """)
        # Keep the latest active free-form game. Older entries remain downloadable.
        if not db.execute("SELECT 1 FROM settings WHERE key='scratch_single_game'").fetchone():
            db.execute("""
                UPDATE scratch_projects SET lesson='own' WHERE id IN (
                    SELECT id FROM (
                        SELECT id, row_number() OVER (PARTITION BY owner ORDER BY updated DESC, rowid DESC) AS pos
                        FROM scratch_projects WHERE lesson IS NULL AND archived=0
                    ) WHERE pos=1
                )""")
            db.execute("UPDATE scratch_projects SET archived=1 WHERE lesson IS NULL")
            db.execute("INSERT INTO settings VALUES('scratch_single_game','1')")
        columns = {row["name"] for row in db.execute("PRAGMA table_info(users)")}
        if "effect" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN effect TEXT NOT NULL DEFAULT 'none'")
        if "code_cipher" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN code_cipher TEXT")
        if "course" not in {row["name"] for row in db.execute("PRAGMA table_info(activity)")}:
            db.execute("ALTER TABLE activity ADD COLUMN course TEXT")
        result_columns = {row["name"] for row in db.execute("PRAGMA table_info(typing_results)")}
        if "visible" not in result_columns:
            db.execute("ALTER TABLE typing_results ADD COLUMN visible INTEGER NOT NULL DEFAULT 1")
        if "accuracy" not in result_columns:
            db.execute("ALTER TABLE typing_results ADD COLUMN accuracy INTEGER")
        if not db.execute("SELECT 1 FROM settings WHERE key='teacher_progress_migrated_v1'").fetchone():
            manifest = LESSONS
            groups = {
                "python:" + lesson["id"]: [
                    "py:" + lesson["id"] + ":" + item for item in lesson["exercises"]
                ]
                for lesson in manifest
            }
            for row in db.execute(
                "SELECT user_id,source FROM token_ledger WHERE source LIKE 'python:%' AND amount>0"
            ).fetchall():
                group = groups.get(row["source"])
                if group:
                    db.executemany(
                        "INSERT OR IGNORE INTO teacher_progress(user_id,item,checked,updated) VALUES(?,?,1,?)",
                        [(row["user_id"], item, int(time.time())) for item in group],
                    )
            db.execute("INSERT INTO settings VALUES('teacher_progress_migrated_v1','1')")
        if not db.execute("SELECT 1 FROM settings WHERE key='scratch_rewards_v2'").fetchone():
            for row in db.execute(
                "SELECT DISTINCT user_id,source FROM token_ledger WHERE source IN ('adjust:scratch:own','adjust:scratch:slides','adjust:scratch:talk')"
            ).fetchall():
                total = db.execute(
                    "SELECT COALESCE(SUM(amount),0) FROM token_ledger WHERE user_id=? AND source=?",
                    (row["user_id"], row["source"]),
                ).fetchone()[0]
                desired = min(max(total, 0), 1) if row["source"] == "adjust:scratch:own" else 0
                if total != desired:
                    db.execute(
                        "INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)",
                        (
                            row["user_id"],
                            desired - total,
                            "Изменение правил награды Scratch",
                            row["source"],
                            int(time.time()),
                        ),
                    )
            db.execute("INSERT INTO settings VALUES('scratch_rewards_v2','1')")
