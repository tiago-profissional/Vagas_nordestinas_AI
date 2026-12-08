from app.db.database import _pool


def get_db():
    conn = _pool().get_connection()
    try:
        yield conn
    finally:
        conn.close()