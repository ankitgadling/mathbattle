from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from datetime import datetime, timezone
import os
import random
import string
import time
import uuid

from prometheus_client import Counter, Histogram, generate_latest,Gauge
from fastapi import Response
import logging
import sys
import structlog

logging.basicConfig(
    format="%(message)s",
    stream=sys.stdout,
    level=logging.INFO,
)

structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer()
    ],
    wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
)

logger = structlog.get_logger()

REQUESTS = Counter("http_requests_total", "Total requests")
LATENCY = Histogram("http_request_latency_seconds", "Latency")
DB_STATUS = Gauge('database_up', 'Status of the database connection')


DATABASE_URL = os.getenv("DATABASE_URL")

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)

app = FastAPI()


@app.on_event("startup")
def startup():
    with engine.connect() as conn:
        conn.execute(text("""
        CREATE TABLE IF NOT EXISTS games (
            id SERIAL PRIMARY KEY,
            code VARCHAR(10) UNIQUE,
            status VARCHAR(20),
            started_at TIMESTAMP,
            duration_seconds INTEGER DEFAULT 120
        )
        """))

        conn.execute(text("""
        CREATE TABLE IF NOT EXISTS players (
            id SERIAL PRIMARY KEY,
            game_code VARCHAR(10),
            name VARCHAR(100),
            score INTEGER DEFAULT 0
        )
        """))

        conn.commit()


class CreatePlayer(BaseModel):
    name: str


class AnswerRequest(BaseModel):
    name: str
    answer: int
    correct_answer: int





@app.middleware("http")
async def metrics_and_logging_middleware(request, call_next):
    request_id = str(uuid.uuid4())
    start = time.time()

    logger.info(
        "request_started",
        method=request.method,
        path=request.url.path,
        request_id=request_id,
    )

    try:
        response = await call_next(request)

        duration = time.time() - start

        logger.info(
            "request_completed",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            latency_ms=round(duration * 1000, 2),
            request_id=request_id,
        )

        REQUESTS.inc()
        LATENCY.observe(duration)

        response.headers["X-Request-ID"] = request_id
        return response

    except Exception as e:
        duration = time.time() - start

        logger.exception(
            "request_failed",
            method=request.method,
            path=request.url.path,
            error=str(e),
            latency_ms=round(duration * 1000, 2),
            request_id=request_id,
        )
        raise

@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        DB_STATUS.set(1)
        return {"status": "ready"}
    except Exception as e:
        logger.error("Database connection failed", error=str(e))
        DB_STATUS.set(0)
        raise HTTPException(status_code=503, detail="db_unavailable")


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type="text/plain")    

def update_game_status(db, code):
    game = db.execute(
        text("""
        SELECT status, started_at, duration_seconds
        FROM games
        WHERE code=:code
        """),
        {"code": code}
    ).fetchone()

    if not game:
        return None

    game_data = dict(game._mapping)

    if (
        game_data["started_at"]
        and game_data["status"] == "started"
    ):
        started_at = game_data["started_at"]

        if started_at.tzinfo is None:
            started_at = started_at.replace(
                tzinfo=timezone.utc
            )

        elapsed = (
            datetime.now(timezone.utc) - started_at
        ).total_seconds()

        if elapsed >= game_data["duration_seconds"]:
            db.execute(
                text("""
                UPDATE games
                SET status='finished'
                WHERE code=:code
                """),
                {"code": code}
            )

            db.commit()

            game = db.execute(
                text("""
                SELECT status, started_at, duration_seconds
                FROM games
                WHERE code=:code
                """),
                {"code": code}
            ).fetchone()

            game_data = dict(game._mapping)

    return game_data


@app.post("/games/create")
def create_game(player: CreatePlayer):
    code = ''.join(
        random.choices(
            string.ascii_uppercase + string.digits,
            k=6
        )
    )

    db = SessionLocal()

    db.execute(
        text("""
        INSERT INTO games(code, status)
        VALUES (:code, :status)
        """),
        {
            "code": code,
            "status": "waiting"
        }
    )

    db.execute(
        text("""
        INSERT INTO players(game_code, name)
        VALUES (:code, :name)
        """),
        {
            "code": code,
            "name": player.name
        }
    )

    db.commit()
    db.close()

    return {"game_code": code}


@app.post("/games/{code}/join")
def join_game(code: str, player: CreatePlayer):
    db = SessionLocal()

    game = db.execute(
        text("""
        SELECT status
        FROM games
        WHERE code=:code
        """),
        {"code": code}
    ).fetchone()

    if not game:
        db.close()

        raise HTTPException(
            status_code=404,
            detail="Game not found"
        )

    game_data = dict(game._mapping)

    if game_data["status"] != "waiting":
        db.close()

        raise HTTPException(
            status_code=400,
            detail="Game already started"
        )

    db.execute(
        text("""
        INSERT INTO players(game_code, name)
        VALUES (:code, :name)
        """),
        {
            "code": code,
            "name": player.name
        }
    )

    db.commit()
    db.close()

    return {"message": "joined"}


@app.post("/games/{code}/start")
def start_game(code: str):
    db = SessionLocal()

    game = db.execute(
        text("""
        SELECT *
        FROM games
        WHERE code=:code
        """),
        {"code": code}
    ).fetchone()

    if not game:
        db.close()

        raise HTTPException(
            status_code=404,
            detail="Game not found"
        )

    db.execute(
        text("""
        UPDATE games
        SET status='started',
            started_at=:started_at
        WHERE code=:code
        """),
        {
            "code": code,
            "started_at": datetime.now(timezone.utc)
        }
    )

    db.commit()
    db.close()

    return {"message": "started"}


@app.get("/games/{code}")
def game_state(code: str):
    db = SessionLocal()

    game = update_game_status(db, code)

    if not game:
        db.close()

        raise HTTPException(
            status_code=404,
            detail="Game not found"
        )

    players = db.execute(
        text("""
        SELECT name, score
        FROM players
        WHERE game_code=:code
        ORDER BY score DESC
        """),
        {"code": code}
    ).fetchall()

    db.close()

    return {
        "status": game["status"],
        "started_at": game["started_at"],
        "duration_seconds": game["duration_seconds"],
        "players": [
            dict(p._mapping)
            for p in players
        ]
    }


@app.get("/games/{code}/question")
def get_question(code: str):
    db = SessionLocal()

    game = update_game_status(db, code)

    if not game:
        db.close()

        raise HTTPException(
            status_code=404,
            detail="Game not found"
        )

    if game["status"] != "started":
        db.close()

        return {
            "message": "Game not active"
        }

    operations = ["+", "-", "*", "/"]

    a = random.randint(1, 20)
    b = random.randint(1, 20)

    op = random.choice(operations)

    if op == "+":
        correct_answer = a + b

    elif op == "-":
        correct_answer = a - b

    elif op == "*":
        correct_answer = a * b

    else:
        b = random.randint(1, 10)
        a = a * b
        correct_answer = int(a / b)

    db.close()

    return {
        "question": f"{a} {op} {b}",
        "answer": correct_answer
    }


@app.post("/games/{code}/answer")
def submit_answer(code: str, payload: AnswerRequest):
    db = SessionLocal()

    game = update_game_status(db, code)

    if not game:
        db.close()

        raise HTTPException(
            status_code=404,
            detail="Game not found"
        )

    if game["status"] != "started":
        db.close()

        return {"message": "Game over"}

    if payload.answer == payload.correct_answer:
        db.execute(
            text("""
            UPDATE players
            SET score = score + 1
            WHERE game_code=:code
            AND name=:name
            """),
            {
                "code": code,
                "name": payload.name
            }
        )

        db.commit()

    db.close()

    return {"message": "submitted"}