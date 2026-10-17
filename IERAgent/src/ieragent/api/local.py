"""Serve the built viewer and API together for the local installation."""
from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .app import app

from pathlib import Path

WEB_DIST = Path(__file__).resolve().parents[1] / "web" / "dist"
if not (WEB_DIST / "index.html").is_file():
    raise RuntimeError("Build the viewer first: npm run build --prefix src/ieragent/web")

app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.middleware("http")
async def check_local_origin(request: Request, call_next):
    """Prevent other websites from writing to the local scene API."""
    origin = request.headers.get("origin")
    if request.method not in {"GET", "HEAD", "OPTIONS"} and origin is not None:
        if origin not in {"http://127.0.0.1:5173", "http://localhost:5173"}:
            return JSONResponse({"detail": "Origin is not allowed"}, status_code=403)
    return await call_next(request)


# Register last so /api and /health retain their existing handlers.
app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="viewer")
