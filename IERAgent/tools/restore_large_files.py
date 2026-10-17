#!/usr/bin/env python3
"""Restore losslessly split source manuals/CAD files after cloning the repository."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def within(root: Path, relative: str) -> Path:
    target = (root / relative).resolve()
    if not target.is_relative_to(root.resolve()):
        raise ValueError(f"Source archive path escapes project: {relative}")
    return target


def restore(manifest_path: Path, root: Path = ROOT) -> int:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("encoding") != "raw-file-parts":
        raise ValueError("Unsupported source archive encoding")
    restored = 0
    for entry in manifest["files"]:
        target = within(root, entry["path"])
        if target.exists():
            if target.stat().st_size != entry["bytes"] or checksum(target) != entry["sha256"]:
                raise ValueError(f"Existing source differs; refusing to overwrite: {target}")
            print(f"Already verified: {entry['path']}")
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
            path = Path(temporary.name)
            try:
                digest = hashlib.sha256()
                total = 0
                for part in entry["parts"]:
                    source = within(root, part["path"])
                    if source.stat().st_size != part["bytes"] or checksum(source) != part["sha256"]:
                        raise ValueError(f"Source archive part checksum mismatch: {source}")
                    with source.open("rb") as stream:
                        while chunk := stream.read(1024 * 1024):
                            temporary.write(chunk)
                            digest.update(chunk)
                            total += len(chunk)
                if total != entry["bytes"] or digest.hexdigest() != entry["sha256"]:
                    raise ValueError(f"Restored source checksum mismatch: {target}")
                temporary.close()
                path.replace(target)
            finally:
                path.unlink(missing_ok=True)
        restored += 1
        print(f"Restored: {entry['path']}")
    return restored


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=ROOT / "source-archives/manifest.json")
    args = parser.parse_args()
    restore(args.manifest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
