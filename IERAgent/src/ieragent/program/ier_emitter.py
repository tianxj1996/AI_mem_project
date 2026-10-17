"""iER source emitter (Phase 2) — renders IR to iER text using MANUAL-CONFIRMED syntax.

Confirmed from 《iER系列指令系统使用手册 iEPM01V30402-01》:
    MovJ p [v] [b] [c] [payload] [hand] [singular_pass] [DO] [r]
    MovL p [v] [b] [c] [payload] [o] [hand] [singular_pass] [DO] [r]
    b: FINE / RELATIVE / ABSOLUTE / DEFAULT     c: Zone (default C100)

NOT yet confirmed (kept as placeholders, do NOT treat as final):
    Speed/Zone 变量命名细节、I/O 指令独立写法、注释语法、程序头/模块声明语法。
"""
from __future__ import annotations

from typing import Dict


def _zone(zone_mm: float) -> str:
    return f"S.C{int(zone_mm)}"


def _emit_instruction(ins: Dict) -> str:
    op = ins.get("op")
    if op == "move_j":
        speed = ins.get("speed_pct", 50)
        return f'MovJ({ins.get("target")}, v=S.V{int(speed)}, b="RELATIVE", c={_zone(ins.get("zone_mm", 20))})'
    if op == "move_l":
        speed = ins.get("speed_mm_s", 400)
        return f'MovL({ins.get("target")}, v=S.V{int(speed)}, b="RELATIVE", c={_zone(ins.get("zone_mm", 20))})'
    if op == "set_do":
        return f'do S.{ins.get("signal")}=1 end'  # I/O 写法待 iER 手册最终确认
    if op == "wait_di":
        return f'WaitIO(S.{ins.get("signal")}=1)'  # 待确认
    if op == "wait_time":
        return f'Wait({ins.get("seconds", 0)}s)'  # 待确认
    if op == "call":
        return f'CALL {ins.get("module")}'
    if op == "comment":
        return f"' {ins.get('text', '')}"
    return f"' {op} (未映射到 iER 指令)"


def emit_ier_program(program: Dict) -> str:
    """Render a program IR dict to iER source text (structure template)."""
    lines: list = []
    lines.append(f"' ===== {program.get('program_name')} v{program.get('version')} =====")
    lines.append(f"' tool={program.get('tool_ref')} tcp/工件坐标系={program.get('frame_ref')} 机器人={program.get('robot_ref')}")
    lines.append("' 语法状态：mock_template（指令参数需 iER 手册最终确认）")
    for module in program.get("modules", []):
        lines.append("")
        lines.append(f"{module.get('name')}:")
        for ins in module.get("instructions", []):
            lines.append(f"    {_emit_instruction(ins)}")
    return "\n".join(lines)
