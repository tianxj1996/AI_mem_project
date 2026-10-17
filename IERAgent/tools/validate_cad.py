#!/usr/bin/env python3
"""CAD 与工程数据自动比对：CAD 包围盒 vs dimensions.json。

Run:  tools/cad/.venv/bin/python tools/validate_cad.py
规则（自动提示，不修改工程数据）：
  尺寸误差 <2% PASS；2%~10% WARNING；>10% 对 REAL_CAD=CONFLICT、对 REFERENCE_CAD=REFERENCE_MODEL_DIMENSION_MISMATCH
"""
from __future__ import annotations

import json
import pathlib

import numpy as np
import trimesh

ROOT = pathlib.Path(__file__).resolve().parents[1]
STATION = ROOT / "data/stations/er60_palletizing"


def load_glb_bbox_mm(asset: str) -> list[float] | None:
    if not asset:
        return None
    p = ROOT / asset.lstrip("/")
    if not p.exists():
        return None
    m = trimesh.load(p, file_type="glb", force="scene")
    allv = np.vstack([g.vertices for g in m.geometry.values()])
    return list((allv.max(axis=0) - allv.min(axis=0)) * 1000.0)  # m -> mm


def main() -> int:
    dims = {d["device_id"]: d["dimensions_mm"] for d in json.loads((STATION / "dimensions.json").read_text(encoding="utf-8"))}
    models = json.loads((STATION / "device_models.json").read_text(encoding="utf-8"))
    report = []
    for m in models:
        did = m["device_id"]
        if did not in dims:
            continue
        bbox = load_glb_bbox_mm(m.get("converted_asset"))
        if bbox is None:
            continue
        eng = dims[did]
        geo_status = m.get("geometry_status", "SIMPLIFIED_REAL")
        # 比较最长边（GLB 可能朝向不同，取 max 尺寸比对）
        e = max(eng)
        b = max(bbox)
        err = abs(b - e) / max(e, 1e-6)
        if err < 0.02:
            st = "PASS"
        elif err < 0.10:
            st = "WARNING"
        else:
            st = "CONFLICT" if geo_status == "REAL_CAD" else "REFERENCE_MODEL_DIMENSION_MISMATCH"
        report.append({
            "device_id": did, "geometry_status": geo_status,
            "engineering_dim_mm": eng, "cad_bbox_mm": [round(v, 1) for v in bbox],
            "max_dim_error_pct": round(err * 100, 1), "status": st,
        })
    out = ROOT / "output/cad_validation.json"
    out.write_text(json.dumps({"schema_version": "0.1.0", "results": report}, ensure_ascii=False, indent=2), encoding="utf-8")
    for r in report:
        print(f"{r['status']:<32} {r['device_id']:<18} eng={r['engineering_dim_mm']} cad={r['cad_bbox_mm']} err={r['max_dim_error_pct']}%")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
