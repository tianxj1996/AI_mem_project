"""Transactional aggregate store and durable event/outbox ledger.

SQLite is a local, single-writer deployment. PostgreSQL uses an advisory lock
for the same serialization boundary; remote work never holds this transaction.
The deliberately coarse lock makes budget/lease/idempotency invariants explicit.
"""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import copy
from pathlib import Path
from uuid import uuid4

from sqlalchemy import (create_engine, MetaData, Table, Column, String, Integer,
                        JSON, Text, Index, select, insert, update, text)
from sqlalchemy.pool import StaticPool


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def uid(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex}"


metadata = MetaData()
records = Table("aggregates", metadata,
    Column("id", String(80), primary_key=True), Column("kind", String(40), nullable=False),
    Column("tenant_id", String(80), nullable=False), Column("project_id", String(80), nullable=False),
    Column("revision", Integer, nullable=False), Column("payload", JSON, nullable=False),
    Column("created_at", String(40), nullable=False), Column("updated_at", String(40), nullable=False))
Index("ix_aggregates_scope", records.c.tenant_id, records.c.project_id, records.c.kind)
events = Table("events", metadata,
    Column("sequence", Integer, primary_key=True, autoincrement=True),
    Column("event_id", String(80), unique=True, nullable=False),
    Column("tenant_id", String(80), nullable=False), Column("project_id", String(80), nullable=False),
    Column("event_type", String(80), nullable=False), Column("aggregate_id", String(80), nullable=False),
    Column("actor_id", String(80), nullable=False), Column("payload", JSON, nullable=False),
    Column("created_at", String(40), nullable=False))
Index("ix_events_scope", events.c.tenant_id, events.c.project_id, events.c.sequence)
outbox = Table("outbox", metadata,
    Column("event_id", String(80), primary_key=True), Column("payload", JSON, nullable=False),
    Column("delivered_at", String(40)), Column("attempts", Integer, nullable=False, default=0))
inbox = Table("inbox", metadata,
    Column("consumer", String(120), primary_key=True), Column("event_id", String(80), primary_key=True),
    Column("received_at", String(40), nullable=False))
idempotency = Table("idempotency", metadata,
    Column("scope", String(240), primary_key=True), Column("key", String(160), primary_key=True),
    Column("fingerprint", String(64), nullable=False), Column("result", JSON, nullable=False),
    Column("created_at", String(40), nullable=False))


class UnitOfWork:
    def __init__(self, connection):
        self.c = connection

    @staticmethod
    def unpack(row):
        if row is None:
            return None
        d = dict(row)
        payload = copy.deepcopy(d.pop("payload"))
        return {**payload, **d}

    def get(self, ident: str, kind: str | None = None):
        q = select(records).where(records.c.id == ident)
        if kind:
            q = q.where(records.c.kind == kind)
        return self.unpack(self.c.execute(q).mappings().first())

    def find(self, kind, tenant_id=None, project_id=None):
        q = select(records).where(records.c.kind == kind)
        if tenant_id is not None:
            q = q.where(records.c.tenant_id == tenant_id)
        if project_id is not None:
            q = q.where(records.c.project_id == project_id)
        return [self.unpack(r) for r in self.c.execute(q.order_by(records.c.created_at, records.c.id)).mappings()]

    def add(self, kind, tenant_id, project_id, payload, ident=None):
        ident = ident or uid(kind)
        stamp = now()
        self.c.execute(insert(records).values(id=ident, kind=kind, tenant_id=tenant_id,
            project_id=project_id, revision=1, payload=copy.deepcopy(payload), created_at=stamp, updated_at=stamp))
        return self.get(ident)

    def save(self, value):
        old = self.get(value["id"])
        if not old or old["revision"] != value["revision"]:
            raise RuntimeError("Concurrent aggregate update")
        system = {"id", "kind", "tenant_id", "project_id", "revision", "created_at", "updated_at"}
        payload = {k: v for k, v in value.items() if k not in system}
        self.c.execute(update(records).where(records.c.id == value["id"], records.c.revision == value["revision"])
            .values(payload=copy.deepcopy(payload), revision=value["revision"] + 1, updated_at=now()))
        return self.get(value["id"])

    def emit(self, tenant_id, project_id, event_type, aggregate_id, actor_id, payload=None):
        event = dict(event_id=uid("evt"), tenant_id=tenant_id, project_id=project_id,
                     event_type=event_type, aggregate_id=aggregate_id, actor_id=actor_id,
                     payload=payload or {}, created_at=now())
        self.c.execute(insert(events).values(**event))
        self.c.execute(insert(outbox).values(event_id=event["event_id"], payload=event, attempts=0))
        return event


class Database:
    def __init__(self, url):
        self.sqlite = url.startswith("sqlite")
        if self.sqlite and ":memory:" not in url:
            path = url.split("///", 1)[1]
            Path(path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        options = {"future": True}
        if self.sqlite:
            options["connect_args"] = {"check_same_thread": False, "timeout": 30}
            if ":memory:" in url:
                options["poolclass"] = StaticPool
        self.engine = create_engine(url, **options)
        if self.sqlite:
            with self.engine.connect() as c:
                c.exec_driver_sql("PRAGMA journal_mode=WAL")
                c.exec_driver_sql("PRAGMA foreign_keys=ON")
                c.commit()
        metadata.create_all(self.engine)

    @contextmanager
    def transaction(self, write=True):
        with self.engine.connect() as c:
            try:
                if self.sqlite and write:
                    c.exec_driver_sql("BEGIN IMMEDIATE")
                else:
                    c.begin()
                    if write:
                        c.execute(text("SELECT pg_advisory_xact_lock(746419021)"))
                yield UnitOfWork(c)
                c.commit()
            except BaseException:
                c.rollback()
                raise

    def close(self):
        self.engine.dispose()
