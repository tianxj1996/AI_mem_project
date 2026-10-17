#!/usr/bin/env python3
"""Restore the modeling group's source STEP from its lossless Git archive."""
from __future__ import annotations

import gzip
import hashlib
import os
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "Robot/建模组DOC/码垛机器人工作站 .STEP"
SOURCE_SHA256 = "d5d46eacabc65c8f8f0de859fb49d0a97ed1282b067f38b748d05a95cb8a9d80"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def restore_source(source: Path = SOURCE, archive: Path | None = None) -> Path:
    """Verify an existing source, or restore verified bytes without overwriting."""
    source = Path(source)
    if source.exists():
        if sha256(source) != SOURCE_SHA256:
            raise ValueError(f"Existing STEP differs from the committed source; refusing to overwrite: {source}")
        return source

    archive = Path(archive) if archive is not None else source.with_suffix(source.suffix + ".gz")
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=source.parent, prefix=".restore-step-", delete=False) as target:
            temporary = Path(target.name)
            with gzip.open(archive, "rb") as stream:
                shutil.copyfileobj(stream, target)
        if sha256(temporary) != SOURCE_SHA256:
            raise ValueError(f"Restored STEP checksum does not match; source was not created: {archive}")
        # Creating a hard link is atomic and refuses to replace an existing file.
        os.link(temporary, source)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return source


if __name__ == "__main__":
    print(f"Verified source STEP: {restore_source()}")
