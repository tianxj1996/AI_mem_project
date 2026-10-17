"""IERAgent Phase 1 REST API.

Serves the Scene Builder output to the Three.js viewer.

Run:
    python -m uvicorn ieragent.api.app:app --port 8000
"""
from __future__ import annotations

import json
import math
import os
import pathlib
import tempfile

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

PROJECT_ROOT = pathlib.Path(__file__).resolve().parents[3]
OUTPUT_DIR = PROJECT_ROOT / "output"

app = FastAPI(title="IERAgent API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _read_json(name: str):
    p = OUTPUT_DIR / name
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


@app.get("/health")
def health():
    return {"status": "ok", "app": "ieragent", "version": "0.1.0"}


@app.get("/api/scene")
def get_scene():
    data = _read_json("scene.json")
    if data is None:
        return JSONResponse(
            {"detail": "scene.json not built — run: python -m ieragent.scene_builder.cli"},
            status_code=404,
        )
    return data


@app.get("/api/scene/report")
def get_scene_report():
    data = _read_json("scene_report.json")
    if data is None:
        return JSONResponse(
            {"detail": "scene_report.json not built — run: python -m ieragent.scene_builder.cli"},
            status_code=404,
        )
    return data


@app.get("/api/scene/objects")
def get_scene_objects():
    scene = _read_json("scene.json")
    if scene is None:
        return JSONResponse({"detail": "scene.json not built"}, status_code=404)
    return scene.get("objects", [])


@app.post("/api/save-positions")
def save_positions(payload: dict):
    """Persist user-dragged device transforms to output/scene_positions.json."""
    scene = _read_json("scene.json")
    if scene is None:
        raise HTTPException(status_code=409, detail="当前没有可编辑场景")
    expected_source = scene.get("constraints", {}).get("source_sha256")
    if payload.get("scene") != scene.get("name") or (
        expected_source and payload.get("source_sha256") != expected_source
    ):
        raise HTTPException(status_code=409, detail="场景资料已更新，请刷新页面后再保存")
    objects = payload.get("objects")
    if not isinstance(objects, dict):
        raise HTTPException(status_code=422, detail="objects 必须为设备位置字典")
    known_ids = {obj["id"] for obj in scene.get("objects", [])}
    for object_id, transform in objects.items():
        if object_id not in known_ids or not isinstance(transform, dict):
            raise HTTPException(status_code=422, detail=f"未知设备或无效变换：{object_id}")
        for key in ("position", "rotation_euler_zyx_deg"):
            vector = transform.get(key)
            if not isinstance(vector, list) or len(vector) != 3 or not all(
                isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
                for value in vector
            ):
                raise HTTPException(status_code=422, detail=f"{object_id}.{key} 必须为三个有限数值")
    payload = {**payload, "count": len(objects)}
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    p = OUTPUT_DIR / "scene_positions.json"
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=OUTPUT_DIR, delete=False) as temp:
        try:
            json.dump(payload, temp, ensure_ascii=False, indent=2, allow_nan=False)
            temp.close()
            os.replace(temp.name, p)
        finally:
            pathlib.Path(temp.name).unlink(missing_ok=True)
    return {"ok": True, "file": str(p), "count": payload.get("count", 0)}
