#!/bin/zsh
cd -- "${0:A:h}" || exit 1
./.venv/bin/python scripts/local_service.py start || exit 1
open http://127.0.0.1:5173
