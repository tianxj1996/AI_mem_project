# -*- coding: utf-8 -*-
"""Generate docs/IERAgent-项目介绍与数据对接.pptx (native editable shapes).

Run:  python3 scripts/make_ppt.py
"""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# ---- palette -------------------------------------------------------------
GREEN = RGBColor(0x2E, 0x7D, 0x32)
GREEN_BG = RGBColor(0xE8, 0xF5, 0xE9)
GRAY = RGBColor(0x75, 0x75, 0x75)
GRAY_BG = RGBColor(0xF5, 0xF5, 0xF5)
BLUE = RGBColor(0x15, 0x65, 0xC0)
BLUE_BG = RGBColor(0xE3, 0xF2, 0xFD)
ORANGE = RGBColor(0xE6, 0x51, 0x00)
ORANGE_BG = RGBColor(0xFF, 0xF3, 0xE0)
DARK = RGBColor(0x21, 0x25, 0x29)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xC5, 0xCB, 0xD4)

FONT = "Microsoft YaHei"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def add_slide():
    return prs.slides.add_slide(BLANK)


def title(slide, text, sub=None):
    box = slide.shapes.add_textbox(Inches(0.5), Inches(0.28), Inches(12.3), Inches(0.7))
    tf = box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    r = p.add_run()
    r.text = text
    r.font.size = Pt(28)
    r.font.bold = True
    r.font.color.rgb = DARK
    r.font.name = FONT
    if sub:
        box2 = slide.shapes.add_textbox(Inches(0.5), Inches(0.92), Inches(12.3), Inches(0.4))
        tf2 = box2.text_frame
        tf2.word_wrap = True
        r2 = tf2.paragraphs[0].add_run()
        r2.text = sub
        r2.font.size = Pt(13)
        r2.font.color.rgb = GRAY
        r2.font.name = FONT


def textbox(slide, x, y, w, h, lines, size=14, color=DARK, bold_first=False, align=PP_ALIGN.LEFT):
    """lines: list of (text, dict) or str."""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    for i, item in enumerate(lines):
        if isinstance(item, str):
            item = (item, {})
        text, style = item
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = style.get("align", align)
        p.space_after = Pt(style.get("space_after", 6))
        r = p.add_run()
        r.text = text
        r.font.size = Pt(style.get("size", size))
        r.font.bold = style.get("bold", bold_first and i == 0)
        r.font.color.rgb = style.get("color", color)
        r.font.name = FONT
    return box


def shape(slide, x, y, w, h, text, fill, line=BORDER, size=12, bold=False,
          color=DARK, align=PP_ALIGN.CENTER, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE):
    sp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid()
    sp.fill.fore_color.rgb = fill
    sp.line.color.rgb = line
    sp.line.width = Pt(1)
    sp.shadow.inherit = False
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.05)
    tf.margin_top = Inches(0.03)
    tf.margin_bottom = Inches(0.03)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r.font.name = FONT
    return sp


def arrow(slide, x, y, w, h, direction="right", fill=GRAY):
    st = {"right": MSO_SHAPE.RIGHT_ARROW, "down": MSO_SHAPE.DOWN_ARROW,
          "left": MSO_SHAPE.LEFT_ARROW, "up": MSO_SHAPE.UP_ARROW}[direction]
    sp = slide.shapes.add_shape(st, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid()
    sp.fill.fore_color.rgb = fill
    sp.line.fill.background()
    sp.shadow.inherit = False
    return sp


def bullets(slide, x, y, w, h, items, size=14):
    lines = []
    for it in items:
        tag, txt = it[0], it[1]
        if tag == "impl":
            lines.append(("■ " + txt, {"size": size, "color": GREEN, "space_after": 7}))
        elif tag == "plan":
            lines.append(("◇ " + txt, {"size": size, "color": GRAY, "space_after": 7}))
        elif tag == "warn":
            lines.append(("▲ " + txt, {"size": size, "color": ORANGE, "space_after": 7}))
        else:
            lines.append(("· " + txt, {"size": size, "space_after": 7}))
    textbox(slide, x, y, w, h, lines)


# ============================== SLIDES =====================================
# 1. cover
s = prs.slides.add_slide(prs.slide_layouts[0])
s.shapes.title.text = "IERAgent"
s.shapes.title.text_frame.paragraphs[0].runs[0].font.size = Pt(54)
s.shapes.title.text_frame.paragraphs[0].runs[0].font.bold = True
s.shapes.title.text_frame.paragraphs[0].runs[0].font.name = FONT
sub = s.placeholders[1]
sub.text = "AI 机器人码垛数字孪生与自动编程 Agent\n项目介绍与数据对接规范（Phase 0–1 现状）"
for p in sub.text_frame.paragraphs:
    for r in p.runs:
        r.font.size = Pt(20)
        r.font.name = FONT
        r.font.color.rgb = GRAY

# 2. 背景与目标
s = add_slide()
title(s, "项目背景与建设目标")
bullets(s, 0.6, 1.6, 12.2, 5.4, [
    ("", "痛点：码垛项目从图纸、设备参数、工艺到可部署程序，依赖大量人工翻译、现场示教与反复调试"),
    ("", "目标：在「与真实仓库坐标、设备位置、机器人参数一致」的数字孪生环境中，由 Agent 辅助完成闭环"),
    ("", "闭环：场景组织 → 任务规划 → 程序生成 → 仿真验证 → 分析调整 → 输出程序与报告"),
    ("impl", "已实现（Phase 1）：场景标准化 + 世界坐标树 + 三维查看器"),
    ("plan", "规划中：任务规划、程序生成、RoboDK 仿真、优化迭代、RAG 知识库"),
    ("warn", "当前数据均为 MOCK，禁止用于真实机器人；能力表述以代码/测试为准"),
])

# 3. 整体定位
s = add_slide()
title(s, "IERAgent 整体定位")
bullets(s, 0.6, 1.6, 12.2, 5.4, [
    ("", "定位：辅助设计 / 生成 / 验证的工程工具，不是在线控制器，不直接控制现场机器人"),
    ("", "Agent 负责：理解、规划、生成、分析、优化"),
    ("", "确定性程序负责：坐标变换、运动学、仿真调用、结果解析、约束检查（不让 LLM 算坐标）"),
    ("warn", "Three.js 仅做可视化展示，不是运动学/碰撞/物理仿真"),
    ("impl", "已落地：Scene Builder + Scene Validator + REST API + 只读 Viewer"),
    ("plan", "计划接入：RoboDK（仿真）、Post Processor（程序）、RAG（知识检索）"),
])

# 4. 典型场景
s = add_slide()
title(s, "典型物流码垛应用场景", "固定布局示意（MOCK）：传送带 A → 机器人 → 托盘 → 传送带 B")
shape(s, 0.6, 2.3, 2.9, 1.7, "传送带 A（进料）\n顶面 Z=800mm\n沿 +X 输送", GREEN_BG, GREEN, 13, True)
arrow(s, 3.55, 2.75, 0.7, 0.8, "right", GREEN)
shape(s, 4.3, 2.2, 3.2, 1.9, "机器人\n6 轴码垛型（MOCK 占位）\n基座 [3500,2000,0]", BLUE_BG, BLUE, 13, True)
arrow(s, 7.55, 2.75, 0.7, 0.8, "right", GREEN)
shape(s, 8.3, 2.2, 2.9, 1.9, "托盘 1200x1000x150\n中心 [5100,1500,75]\n3×3×5 层 = 45 箱", ORANGE_BG, ORANGE, 13, True)
arrow(s, 9.2, 4.2, 0.8, 0.8, "down", GRAY)
shape(s, 8.3, 5.0, 2.9, 1.4, "传送带 B（出料）\n成品托盘（后续）", GRAY_BG, GRAY, 12)
textbox(s, 0.6, 6.5, 12.0, 0.5, [("图示坐标均为 MOCK 示例，单位 mm，世界坐标右手系 Z 向上。", {"size": 11, "color": GRAY})])

# 5. 系统架构（分层）
s = add_slide()
title(s, "系统整体功能架构", "绿色=已实现 · 灰色=规划中")
layers = [
    ("输入层（各部门）", "结构化 JSON · 模型文件 · 手册/指令 · 图纸", GREEN_BG, GREEN),
    ("标准化数据层（9 个 JSON Schema）", "Scene / Robot / Task / Program IR / Simulation / Optimization", GREEN_BG, GREEN),
    ("确定性计算层（Phase 1）", "Schema 校验 · 坐标变换 · Scene Builder · Scene Validator", GREEN_BG, GREEN),
    ("Agent 层（Phase 3+）", "Scene / Robot / Palletizing / Program / Simulation / Optimization", GRAY_BG, GRAY),
    ("执行与服务层", "Three.js Viewer（已实现） · REST API（已实现） · Simulator Adapter（规划） · RAG（规划）", BLUE_BG, BLUE),
]
y = 1.6
for name, desc, fill, line in layers:
    shape(s, 1.0, y, 4.0, 0.85, name, fill, line, 14, True)
    textbox(s, 5.1, y + 0.12, 7.6, 0.65, [(desc, {"size": 12, "color": DARK})])
    if y < 1.6 + 4 * 1.02:
        arrow(s, 1.45, y + 0.85, 0.3, 0.2, "down", GRAY)
    y += 1.02

# 6. Agent 分工
s = add_slide()
title(s, "Agent 分工与协作关系")
agents = [
    ("Scene Agent", "场景数据 → Scene Spec\n坐标系/位姿/关系", "plan"),
    ("Robot Agent", "型号/参数/TCP/指令\n知识检索", "plan"),
    ("Palletizing Planner", "产品/托盘/模式 →\n抓取与放置目标", "plan"),
    ("Program Agent", "任务+目标+知识 →\nProgram IR", "plan"),
    ("Simulation Agent", "程序+场景 → 仿真\n统一结果 JSON", "plan"),
    ("Optimization Agent", "结果诊断 → 修改\n程序/参数", "plan"),
]
pos = [(0.6, 1.7), (4.7, 1.7), (8.8, 1.7), (0.6, 4.3), (4.7, 4.3), (8.8, 4.3)]
for (name, desc, status), (x, y) in zip(agents, pos):
    fill = GRAY_BG if status == "plan" else GREEN_BG
    line = GRAY if status == "plan" else GREEN
    shape(s, x, y, 3.9, 2.3, name + "\n\n" + desc, fill, line, 13, True)
textbox(s, 0.6, 6.6, 12.0, 0.5, [("注：Agent 层为规划（Phase 3+）；当前确定性计算层与 Viewer 已实现。", {"size": 11, "color": GRAY})])

# 7. 完整流程
s = add_slide()
title(s, "从数据输入到程序输出的完整流程")
steps = [
    ("1 数据接收", "各部门 JSON / 模型 / 手册", "impl"),
    ("2 解析与校验", "Schema 校验 · 缺失项检查", "impl"),
    ("3 场景构建", "世界坐标树 · scene.json", "impl"),
    ("4 任务形成", "码垛目标与顺序", "plan"),
    ("5 程序生成", "Program IR → 控制器程序", "plan"),
    ("6 仿真验证", "碰撞/可达/节拍", "plan"),
    ("7 优化迭代", "调整程序与参数", "plan"),
    ("8 输出与人工审核", "程序 + 报告 → 现场部署", "plan"),
]
x = 0.5
for name, desc, status in steps:
    fill = GREEN_BG if status == "impl" else GRAY_BG
    line = GREEN if status == "impl" else GRAY
    shape(s, x, 1.9, 1.45, 2.1, name + "\n\n" + desc, fill, line, 11, True)
    if x < 0.5 + 7 * 1.55:
        arrow(s, x + 1.45, 2.7, 0.12, 0.4, "right", GRAY)
    x += 1.55
textbox(s, 0.5, 4.5, 12.3, 2.0, [
    ("人工确认节点：TCP、安装位姿、节拍口径等关键参数需人工确认后进入后续环节。", {"size": 12, "color": ORANGE}),
    ("安全边界：Agent 是辅助工具，不直接控制现场机器人；部署需走授权与验证流程。", {"size": 12, "color": ORANGE}),
])

# 8. 建模组数据
s = add_slide()
title(s, "建模组需要提供的数据")
bullets(s, 0.6, 1.55, 12.2, 5.4, [
    ("impl", "厂房尺寸与原点、机器人安装位姿、传送带/托盘/工件/夹具/安全区（均有 JSON Schema）"),
    ("", "模型文件：STEP / STL / GLB（当前前端用 MOCK 占位，真实模型为后续接入）"),
    ("warn", "模型必须附带：单位、原点、局部坐标系、安装位姿、轴向约定、版本、来源、责任人"),
    ("warn", "只有 CAD 模型文件通常不够 —— 缺少单位/原点/位姿会导致场景错位"),
    ("warn", "图片/平面图推断的尺寸 = assumed（推断数据），不得当作精确工程数据（measured/cad/confirmed）"),
    ("plan", "建议新增「模型文件清单」Schema（单位/原点/轴向/版本/责任人），见 models_manifest.example.json"),
])

# 9. 机器人软件组数据
s = add_slide()
title(s, "机器人软件组需要提供的数据")
bullets(s, 0.6, 1.55, 12.2, 5.4, [
    ("impl", "型号/版本、关节数与限位、负载/臂展、TCP、I/O（robot.schema.json 已支持）"),
    ("warn", "运动学参数（DH/连杆等）：当前 Schema 未定义 —— 待扩展，否则法兰/TCP 位姿无法求解"),
    ("plan", "指令语言与语法、控制器版本、后处理器：程序生成（Phase 3）必需，当前未接入"),
    ("plan", "手册/通信/外部轴/传送带资料：供 RAG 检索（Phase 5），目录已预留"),
    ("", "四类数据用途不同：①手册(检索) ②结构化参数(计算) ③仿真模型 ④控制器指令/版本约束"),
])

# 10. 工艺组数据
s = add_slide()
title(s, "工艺组需要提供的数据")
bullets(s, 0.6, 1.55, 12.2, 5.4, [
    ("impl", "工艺流程、抓取/放置点、箱体/托盘尺寸、码垛模式与间距、节拍（task.schema.json 已支持）"),
    ("impl", "抓取姿态、接近方向（top/side）、码垛层规则（Phase 1 仅固定 grid 模式）"),
    ("plan", "码垛顺序、防倾倒/承重等额外约束：当前靠 constraints 扩展，建议补充定义"),
    ("warn", "节拍验收口径需明确（目标节拍 vs 硬性上限）"),
    ("", "示例见 task.example.json；字段映射见《部门数据对接清单》工艺组部分"),
])

# 11. 数据结构与坐标系
s = add_slide()
title(s, "统一数据结构与坐标系规范")
rows = [
    ("项目", "规范"),
    ("单位", "长度 mm · 角度 deg · 质量 kg · 时间 s"),
    ("世界坐标", "右手系，Z 轴向上（convention=right_handed_z_up）"),
    ("位置", "position=[x,y,z]（相对 parent）；盒状对象=包围盒中心，点位对象=该点坐标"),
    ("旋转", "rotation_euler_zyx_deg=[rx,ry,rz]（内旋 ZYX，R=Rz·Ry·Rx）或 rotation_quaternion=[x,y,z,w]"),
    ("变换", "M_world = T(position)·R·S；世界矩阵=父矩阵×局部矩阵（列向量约定）"),
    ("来源标记", "source 枚举：mock/measured/cad/manual/assumed/confirmed（禁止 mock 当真实数据）"),
    ("Schema", "9 个 JSON Schema（draft 2020-12），见 schemas/"),
]
tbl = s.shapes.add_table(len(rows), 2, Inches(0.6), Inches(1.55), Inches(12.1), Inches(5.2)).table
tbl.columns[0].width = Inches(2.2)
tbl.columns[1].width = Inches(9.9)
for i, (a, b) in enumerate(rows):
    for j, txt in enumerate((a, b)):
        c = tbl.cell(i, j)
        c.text = txt
        para = c.text_frame.paragraphs[0]
        para.runs[0].font.size = Pt(13 if i else 14)
        para.runs[0].font.bold = (i == 0)
        para.runs[0].font.name = FONT
        c.fill.solid()
        if i == 0:
            c.fill.fore_color.rgb = BLUE
            para.runs[0].font.color.rgb = WHITE
        else:
            c.fill.fore_color.rgb = WHITE if i % 2 else RGBColor(0xF4, 0xF6, 0xFA)
            para.runs[0].font.color.rgb = DARK

# 12. 输入输出
s = add_slide()
title(s, "IERAgent 输入与输出")
shape(s, 0.6, 1.7, 5.9, 0.6, "输入", BLUE, WHITE, 16, True)
shape(s, 6.9, 1.7, 5.9, 0.6, "输出", GREEN, WHITE, 16, True)
bullets(s, 0.6, 2.5, 5.9, 4.4, [
    ("impl", "结构化 JSON（厂房/机器人/传送带/托盘/工件/夹具/安全区/任务）"),
    ("plan", "模型文件（STEP/STL/GLB，后续）"),
    ("plan", "机器人手册/指令/通信（RAG，后续）"),
    ("plan", "厂房图纸/图片（场景重建，后续）"),
], size=13)
bullets(s, 6.9, 2.5, 5.9, 4.4, [
    ("impl", "统一场景 scene.json + 校验报告（已实现）"),
    ("impl", "只读三维 Viewer（已实现）"),
    ("plan", "任务规划 / 机器人程序（近期）"),
    ("plan", "仿真结果 / 优化记录 / 技术报告（长期）"),
], size=13)

# 13. 仿真闭环
s = add_slide()
title(s, "仿真验证与迭代优化闭环", "规划中（Phase 4）；最大迭代 20 次，目标最小化节拍")
shape(s, 2.4, 1.9, 3.0, 1.3, "生成程序", GRAY_BG, GRAY, 14, True)
arrow(s, 5.45, 2.3, 0.7, 0.5, "right", GRAY)
shape(s, 6.2, 1.9, 3.0, 1.3, "仿真验证", GRAY_BG, GRAY, 14, True)
arrow(s, 9.25, 2.3, 0.7, 0.5, "right", GRAY)
shape(s, 6.2, 4.1, 3.0, 1.3, "评估结果", GRAY_BG, GRAY, 14, True)
arrow(s, 8.9, 3.3, 0.5, 0.8, "down", GRAY)
shape(s, 2.4, 4.1, 3.0, 1.3, "诊断 + 修改", GRAY_BG, GRAY, 14, True)
arrow(s, 3.9, 3.3, 0.5, 0.8, "up", GRAY)
arrow(s, 5.45, 4.75, 0.7, 0.5, "left", GRAY)
shape(s, 10.1, 4.1, 2.6, 1.3, "满足约束 → 完成", GREEN_BG, GREEN, 13, True)
textbox(s, 0.6, 6.4, 12.1, 0.6, [("约束：碰撞=0 · 可达=100% · 抓取/放置=100% · 关节/安全无违规。", {"size": 12, "color": DARK})])

# 14. 阶段规划
s = add_slide()
title(s, "当前进展与后续规划")
rows = [
    ("阶段", "已实现", "未实现/计划"),
    ("Phase 0", "架构文档、9 个 Schema、Mock 数据、目录骨架", "—"),
    ("Phase 1", "Scene Builder、坐标变换、校验器、Viewer、REST API、32 测试", "运动学/法兰求解、真实模型加载"),
    ("Phase 2", "—", "RoboDK Adapter（场景→仿真→Cycle Time）"),
    ("Phase 3", "—", "Program Agent + Post Processor"),
    ("Phase 4", "—", "仿真 + 优化闭环"),
    ("Phase 5", "—", "RAG 手册知识库"),
    ("Phase 6", "—", "真实场景重建 + 人工确认流程"),
]
tbl = s.shapes.add_table(len(rows), 3, Inches(0.6), Inches(1.55), Inches(12.1), Inches(5.2)).table
tbl.columns[0].width = Inches(1.6)
tbl.columns[1].width = Inches(5.4)
tbl.columns[2].width = Inches(5.1)
for i, row in enumerate(rows):
    for j, txt in enumerate(row):
        c = tbl.cell(i, j)
        c.text = txt
        para = c.text_frame.paragraphs[0]
        para.runs[0].font.size = Pt(13 if i else 14)
        para.runs[0].font.bold = (i == 0)
        para.runs[0].font.name = FONT
        c.fill.solid()
        if i == 0:
            c.fill.fore_color.rgb = BLUE
            para.runs[0].font.color.rgb = WHITE
        elif i in (1, 2):
            c.fill.fore_color.rgb = GREEN_BG if j == 1 else GRAY_BG
            para.runs[0].font.color.rgb = DARK
        else:
            c.fill.fore_color.rgb = RGBColor(0xF4, 0xF6, 0xFA)
            para.runs[0].font.color.rgb = DARK
textbox(s, 0.6, 6.8, 12.0, 0.5, [("注：不承诺开发时间；技术选型（RoboDK/机器人语言/后处理器）待确认。", {"size": 11, "color": GRAY})])

# 15. 待确认与配合
s = add_slide()
title(s, "需要各部门配合的事项与待确认问题")
bullets(s, 0.6, 1.55, 12.2, 5.6, [
    ("warn", "机器人软件组：目标机器人型号/控制器/程序语言/后处理器；运动学参数（DH）；真实 TCP"),
    ("warn", "建模组：确认「position=包围盒中心」语义；模型元数据（单位/原点/轴向/版本）随文件交付"),
    ("warn", "工艺组：码垛模式/顺序/间距、抓取姿态、节拍验收口径"),
    ("", "项目组：RoboDK 授权与机器人模型库；仿真结果与真实部署的授权/验证流程"),
    ("", "下一步：Phase 2 接入 RoboDK，跑通「场景 → 简单程序 → 仿真 → Cycle Time」最小闭环"),
])

prs.save("docs/IERAgent-项目介绍与数据对接.pptx")
print("saved docs/IERAgent-项目介绍与数据对接.pptx with", len(prs.slides.__iter__.__self__._sldIdLst), "slides")
