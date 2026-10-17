"""Start/stop the user's macOS IERAgent service without a terminal staying open."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import plistlib
import socket
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
LABEL = "com.ieragent.local"
DOMAIN = f"gui/{os.getuid()}"
SERVICE = f"{DOMAIN}/{LABEL}"
PLIST = Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"
LOGS = ROOT / ".local" / "logs"
URL = "http://127.0.0.1:5173"


def launchctl(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["/bin/launchctl", *args], text=True, capture_output=True, check=False
    )


def loaded() -> bool:
    return launchctl("print", SERVICE).returncode == 0


def healthy() -> bool:
    try:
        with urlopen(f"{URL}/health", timeout=1) as response:
            data = json.load(response)
            return data.get("app") == "ieragent" and data.get("status") == "ok"
    except (OSError, ValueError, URLError):
        return False


def port_in_use() -> bool:
    with socket.socket() as sock:
        sock.settimeout(1)
        return sock.connect_ex(("127.0.0.1", 5173)) == 0


def check_existing_plist() -> None:
    if PLIST.exists():
        existing = plistlib.loads(PLIST.read_bytes())
        if existing.get("WorkingDirectory") != str(ROOT):
            raise RuntimeError(f"另一个 IERAgent 安装正在使用 {PLIST}")


def start() -> None:
    check_existing_plist()
    if loaded():
        if healthy():
            print(f"IERAgent 已运行：{URL}")
            return
        raise RuntimeError("服务已注册但未就绪，请查看 .local/logs/server.log 后运行 restart")

    python = ROOT / ".venv" / "bin" / "python"
    if not python.exists() or not (ROOT / "src/ieragent/web/dist/index.html").is_file():
        raise RuntimeError("缺少 .venv 或前端构建，请先按 README 完成依赖安装和构建")
    if port_in_use():
        raise RuntimeError("5173 端口被其他进程占用；请先释放该端口")

    LOGS.mkdir(parents=True, exist_ok=True)
    PLIST.parent.mkdir(parents=True, exist_ok=True)
    config = {
        "Label": LABEL,
        "ProgramArguments": [
            str(python), "-m", "uvicorn", "ieragent.api.local:app",
            "--host", "127.0.0.1", "--port", "5173",
        ],
        "WorkingDirectory": str(ROOT),
        "RunAtLoad": True,
        "KeepAlive": {"SuccessfulExit": False},
        "ThrottleInterval": 10,
        "EnvironmentVariables": {"PYTHONUNBUFFERED": "1", "PYTHONDONTWRITEBYTECODE": "1"},
        "StandardOutPath": str(LOGS / "server.log"),
        "StandardErrorPath": str(LOGS / "server.log"),
    }
    PLIST.write_bytes(plistlib.dumps(config))
    PLIST.chmod(0o600)
    launchctl("enable", SERVICE)
    result = launchctl("bootstrap", DOMAIN, str(PLIST))
    if result.returncode:
        PLIST.unlink(missing_ok=True)
        raise RuntimeError(f"无法注册本地服务：{result.stderr.strip()}")
    for _ in range(60):
        if healthy():
            print(f"IERAgent 已启动：{URL}（登录后自动启动）")
            print(f"日志：{LOGS / 'server.log'}")
            return
        time.sleep(0.25)
    launchctl("bootout", SERVICE)
    # A failed installation must not keep retrying on future logins.
    PLIST.unlink(missing_ok=True)
    raise RuntimeError(f"服务启动失败，已取消注册。请查看 {LOGS / 'server.log'}")


def stop() -> None:
    check_existing_plist()
    if loaded():
        result = launchctl("bootout", SERVICE)
        if result.returncode:
            raise RuntimeError(result.stderr.strip())
        # bootout returns before uvicorn has necessarily released its socket.
        for _ in range(60):
            if not loaded() and not port_in_use():
                break
            time.sleep(0.25)
        else:
            raise RuntimeError("服务仍在退出，请稍后重试")
    PLIST.unlink(missing_ok=True)
    print("IERAgent 已停止，并取消登录自动启动")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["start", "stop", "restart", "status"])
    action = parser.parse_args().action
    if sys.platform != "darwin":
        parser.error("此服务管理器用于 macOS；其他系统可直接运行 uvicorn")
    try:
        if action == "status":
            if loaded() and healthy():
                print(f"IERAgent 运行正常：{URL}")
                return 0
            print("IERAgent 未运行或未就绪")
            return 1
        if action in {"stop", "restart"}:
            stop()
        if action in {"start", "restart"}:
            start()
        return 0
    except (RuntimeError, OSError, ValueError) as error:
        print(f"错误：{error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
