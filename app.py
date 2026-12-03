import os
import sqlite3
import uuid
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_BOOKS_DIR = BASE_DIR / "uploads" / "books"
UPLOAD_COVERS_DIR = BASE_DIR / "uploads" / "covers"
STATIC_DIR = BASE_DIR / "static"
DB_PATH = BASE_DIR / "books.db"

UPLOAD_BOOKS_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_COVERS_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")

app = FastAPI(title="BookShare - Free Book Library")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/covers", StaticFiles(directory=str(UPLOAD_COVERS_DIR)), name="covers")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS bookshare_books (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                author TEXT NOT NULL,
                category TEXT NOT NULL,
                description TEXT,
                filename TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                cover_filename TEXT,
                file_size INTEGER NOT NULL,
                downloads INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


init_db()


@app.get("/", response_class=HTMLResponse)
def read_root():
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        raise HTTPException(status_code=404, detail="Frontend not found")
    return index_file.read_text(encoding="utf-8")


@app.get("/api/books")
def list_books(
    q: Optional[str] = Query(None, description="Search by title, author, or description"),
    category: Optional[str] = Query(None, description="Filter by category"),
):
    query = "SELECT * FROM bookshare_books WHERE 1=1"
    params = []

    if q:
        query += " AND (LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(description) LIKE ?)"
        like_q = f"%{q.lower()}%"
        params.extend([like_q, like_q, like_q])

    if category and category != "All":
        query += " AND category = ?"
        params.append(category)

    query += " ORDER BY created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        categories_rows = conn.execute("SELECT DISTINCT category FROM bookshare_books ORDER BY category").fetchall()

    return {
        "books": [dict(row) for row in rows],
        "categories": [r["category"] for r in categories_rows],
    }


@app.post("/api/books")
async def upload_book(
    password: str = Form(...),
    title: str = Form(...),
    author: str = Form(...),
    category: str = Form(...),
    description: str = Form(""),
    book_file: UploadFile = File(...),
    cover_file: Optional[UploadFile] = File(None),
):
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid admin password")

    if not book_file.filename:
        raise HTTPException(status_code=400, detail="Book file is required")

    book_id = str(uuid.uuid4())
    book_ext = Path(book_file.filename).suffix.lower()
    saved_book_name = f"{book_id}{book_ext}"
    book_dest = UPLOAD_BOOKS_DIR / saved_book_name

    content = await book_file.read()
    book_dest.write_bytes(content)
    file_size = len(content)

    saved_cover_name = None
    if cover_file and cover_file.filename:
        cover_ext = Path(cover_file.filename).suffix.lower()
        saved_cover_name = f"{book_id}{cover_ext}"
        cover_dest = UPLOAD_COVERS_DIR / saved_cover_name
        cover_dest.write_bytes(await cover_file.read())

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO bookshare_books (id, title, author, category, description, filename, original_filename, cover_filename, file_size)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                book_id,
                title.strip(),
                author.strip(),
                category.strip(),
                description.strip(),
                saved_book_name,
                book_file.filename,
                saved_cover_name,
                file_size,
            ),
        )
        conn.commit()

    return {"message": "Book uploaded successfully", "id": book_id}


@app.get("/api/books/{book_id}/download")
def download_book(book_id: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM bookshare_books WHERE id = ?", (book_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Book not found")
        conn.execute("UPDATE bookshare_books SET downloads = downloads + 1 WHERE id = ?", (book_id,))
        conn.commit()

    file_path = UPLOAD_BOOKS_DIR / row["filename"]
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Book file missing on server")

    return FileResponse(
        path=file_path,
        filename=row["original_filename"],
        media_type="application/octet-stream",
    )


@app.get("/api/books/{book_id}/preview")
def preview_book(book_id: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM bookshare_books WHERE id = ?", (book_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Book not found")

    file_path = UPLOAD_BOOKS_DIR / row["filename"]
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Book file missing on server")

    ext = Path(row["filename"]).suffix.lower()
    media_type = "application/pdf" if ext == ".pdf" else "application/octet-stream"

    return FileResponse(
        path=file_path,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{row["original_filename"]}"'},
    )
