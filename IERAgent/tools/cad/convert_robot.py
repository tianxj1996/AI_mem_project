#!/usr/bin/env python3
"""Convert iER60-2000-PL STEP assembly to GLB for the Three.js Viewer.

Uses cascadio (OpenCascade STEP reader) + trimesh (GLB stats).
Run inside tools/cad/.venv (Python 3.11):  .venv/bin/python convert_robot.py
"""
from __future__ import annotations

import argparse
import pathlib
import sys

import cascadio
import trimesh


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--step", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--tol", type=float, default=1.0, help="linear tolerance mm (display)")
    args = ap.parse_args()

    step = pathlib.Path(args.step)
    out = pathlib.Path(args.out)
    print(f"[convert] reading STEP: {step} ({step.stat().st_size/1e6:.1f} MB)")
    sys.stdout.flush()

    glb_bytes = cascadio.load(step.read_bytes(), file_type="step",
                              tol_linear=args.tol, tol_angular=1.0, use_parallel=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(glb_bytes)
    print(f"[convert] wrote GLB: {out} ({out.stat().st_size/1e6:.2f} MB)")
    sys.stdout.flush()

    mesh = trimesh.load(out, file_type="glb", force="scene")
    geoms = list(mesh.geometry.values()) if hasattr(mesh, "geometry") else [mesh]
    nv = sum(g.vertices.shape[0] for g in geoms)
    nf = sum(g.faces.shape[0] for g in geoms)
    print(f"[convert] GLB: {len(geoms)} node(s), {nv} vertices, {nf} faces")
    for g in geoms:
        b = g.bounds
        print(f"  bbox min={b[0].round(1)} max={b[1].round(1)} extent={(b[1]-b[0]).round(1)} mm")
    return 0


if __name__ == "__main__":
    sys.exit(main())
