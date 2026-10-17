"""Command line entry point for the Scene Builder.

Usage:
    python -m ieragent.scene_builder.cli [--mock-dir ...] [--out ...] [--report ...] [--copy-to-web ...]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

from .builder import SceneBuilder

PROJECT_ROOT = pathlib.Path(__file__).resolve().parents[3]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="IERAgent Scene Builder (Phase 1)")
    parser.add_argument("--mock-dir", type=pathlib.Path, default=PROJECT_ROOT / "examples" / "mock")
    parser.add_argument("--schemas-dir", type=pathlib.Path, default=PROJECT_ROOT / "schemas")
    parser.add_argument("--out", type=pathlib.Path, default=PROJECT_ROOT / "output" / "scene.json")
    parser.add_argument("--report", type=pathlib.Path, default=PROJECT_ROOT / "output" / "scene_report.json")
    parser.add_argument(
        "--copy-to-web",
        type=pathlib.Path,
        default=None,
        help="optionally copy scene.json + report into a web public dir (frontend fallback)",
    )
    args = parser.parse_args(argv)

    builder = SceneBuilder(mock_dir=args.mock_dir, schemas_dir=args.schemas_dir)
    scene, report = builder.build()

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.copy_to_web:
        args.copy_to_web.mkdir(parents=True, exist_ok=True)
        (args.copy_to_web / "scene.json").write_text(
            json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        (args.copy_to_web / "scene_report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    # human-readable summary
    stats = report["stats"]
    print(f"[scene] {args.out}")
    print(f"[report] {args.report}")
    print(f"[stats] objects={stats['object_count']} frames={stats['frame_count']} "
          f"resolved={stats['resolved_count']} unresolved={stats['unresolved_count']}")
    print(f"[validation] errors={len(report['errors'])} warnings={len(report['warnings'])}")
    for w in report["warnings"]:
        print(f"  WARN [{w.get('code')}] {w.get('message')}")
    for e in report["errors"]:
        print(f"  ERROR [{e.get('code')}] {e.get('message')}")
    if args.copy_to_web:
        print(f"[copy-to-web] {args.copy_to_web}")
    return 0 if not report["errors"] else 1


if __name__ == "__main__":
    sys.exit(main())
