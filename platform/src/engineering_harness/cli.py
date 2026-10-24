"""Operator entry points. Bootstrapping is local; no HTTP bootstrap is exposed."""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import shlex
from pathlib import Path
import sys
import threading

from . import __version__
from .config import Settings
from .errors import HarnessError


def _print(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def _settings(args):
    settings = Settings.from_env()
    if getattr(args, "data_dir", None):
        settings.data_dir = Path(args.data_dir).expanduser().resolve()
        # An explicit data directory also isolates SQLite unless a DB is given.
        if not getattr(args, "database_url", None):
            settings.database_url = f"sqlite:///{settings.data_dir / 'harness.db'}"
    if getattr(args, "database_url", None):
        settings.database_url = args.database_url
    if getattr(args, "environment", None):
        settings.environment = args.environment
    return settings


def _common(parser):
    parser.add_argument("--data-dir", help="对象/作业目录；同时选择该目录的 SQLite（除非显式指定 database-url）")
    parser.add_argument("--database-url", help="SQLAlchemy 数据库 URL；默认使用 HARNESS_DATABASE_URL 或 SQLite")
    parser.add_argument("--environment", choices=("demo", "pilot", "production"), help="覆盖 HARNESS_ENV")


def parser():
    root = argparse.ArgumentParser(prog="engineering-harness", description="AI 工程科 · 持久化执行与人工审核 Harness")
    root.add_argument("--version", action="version", version=__version__)
    commands = root.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init", help="在本地创建租户管理员，仅此次打印访问令牌")
    _common(init)
    init.add_argument("--tenant-name", default="AI 工程科")
    init.add_argument("--admin-name", default="管理员")
    serve = commands.add_parser("serve", help="运行 API 与内部工作台；不在 HTTP 进程执行工具")
    _common(serve)
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8765)
    worker = commands.add_parser("worker", help="运行持久化队列 Worker")
    _common(worker)
    worker.add_argument("--once", action="store_true", help="最多执行一个可领取调用后退出")
    worker.add_argument("--queue", action="append", default=[], help="只消费指定队列，可重复或用逗号分隔")
    demo = commands.add_parser("demo", help="在新目录运行 SYNTHETIC/DEMO 演示，无外部模型/银行调用")
    demo.add_argument("--output", help="必须为空的输出目录；默认新建 .harness-demo/<时间-随机值>")
    temporal = commands.add_parser("temporal-worker", help="连接已运行的 Temporal 服务并启动持久化工作流 Worker")
    _common(temporal)
    for name, help_text in (("temporal-start", "在已运行的 Temporal 服务启动指定业务工作流"),
                            ("temporal-wake", "通知 Temporal 重新检查已审核的业务工作流")):
        command = commands.add_parser(name, help=help_text)
        _common(command)
        command.add_argument("workflow_id", help="Harness 业务 workflow_id")
    return root


def main(argv=None):
    args = parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    try:
        if args.command == "demo":
            from .demo import run_demo
            result = run_demo(args.output)
            summary = result["summary"]
            _print({"execution_status": summary["execution_status"], "demo_only": True,
                    "output_dir": summary["output_dir"], "state_dir": summary["state_dir"],
                    "summary_file": str(Path(summary["output_dir"]) / "demo_summary.json"),
                    "report_file": str(Path(summary["output_dir"]) / "demo_report.md"),
                    "token": result["token"],
                    "token_notice": "只在本次终端输出；数据库仅保存哈希，报告不保存令牌。",
                    "next_step": "engineering-harness serve --data-dir " + shlex.quote(summary["state_dir"]),
                    "warning": summary["warning"]})
            return 0
        settings = _settings(args)
        if args.command == "serve":
            if not 1 <= args.port <= 65535:
                raise ValueError("端口必须在 1–65535 之间。")
            import uvicorn
            from .api import create_app
            uvicorn.run(create_app(settings), host=args.host, port=args.port, access_log=True)
            return 0
        if args.command.startswith("temporal-"):
            try:
                from . import temporal_runtime
            except ImportError as exc:
                raise HarnessError("OPTIONAL_DEPENDENCY_REQUIRED", "请先安装 Temporal 扩展：python -m pip install -e '.[temporal]'", 503) from exc
            if args.command == "temporal-worker":
                asyncio.run(temporal_runtime.run_worker(settings))
            elif args.command == "temporal-start":
                result = asyncio.run(temporal_runtime.start_workflow(settings, args.workflow_id))
                _print(result if isinstance(result, dict) else {"workflow_id": args.workflow_id, "operation": "started"})
            else:
                result = asyncio.run(temporal_runtime.signal_workflow(settings, args.workflow_id, signal="wake"))
                _print(result if isinstance(result, dict) else {"workflow_id": args.workflow_id, "operation": "wake_sent"})
            return 0
        from .service import Harness
        harness = Harness(settings)
        if args.command == "init":
            value = harness.bootstrap(args.tenant_name, args.admin_name)
            _print({**value, "environment": settings.environment, "data_dir": str(settings.data_dir),
                    "notice": "请安全保存本次访问令牌；服务端只保存哈希。不要提交到代码仓库。"})
            return 0
        if args.command == "worker":
            from .contracts import REGISTRY
            from .worker import Worker
            queues = {q.strip() for entry in args.queue for q in entry.split(",") if q.strip()}
            known = {tool["queue"] for tool in REGISTRY.values()}
            if queues - known:
                raise ValueError("未知队列：" + ", ".join(sorted(queues - known)) + "；可选：" + ", ".join(sorted(known)))
            worker = Worker(harness, queues=queues or None)
            if args.once:
                result = worker.tick()
                _print({"worked": result is not None, "result": result})
            else:
                stop = threading.Event()
                try:
                    worker.serve(stop)
                finally:
                    stop.set()
            return 0
    except KeyboardInterrupt:
        return 130
    except HarnessError as exc:
        _print({"error": {"code": exc.code, "message": exc.message, "details": exc.details or {}}})
        return 1
    except (ValueError, FileNotFoundError, ImportError) as exc:
        _print({"error": {"code": "CONFIGURATION_ERROR", "message": str(exc)}})
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
