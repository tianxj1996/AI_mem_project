# -*- coding: utf-8 -*-
"""生成 IERAgent 阶段性技术汇报 PPT（参照建模组 PPT 风格）。

运行：python3 scripts/make_ieragent_ppt.py
产出：docs/reports/IERAgent阶段性技术汇报.pptx
风格：16:9 · 微软雅黑 · 深蓝 #0F2B46 + 橙 #E8760C · 白/浅灰卡片
"""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

# ---- palette（与建模组 PPT 一致）----
NAVY = RGBColor(0x0F, 0x2B, 0x46)
NAVY2 = RGBColor(0x1E, 0x3A, 0x5F)
ORANGE = RGBColor(0xE8, 0x76, 0x0C)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
PAGE_BG = RGBColor(0xF8, 0xFA, 0xFC)
CARD = RGBColor(0xFF, 0xFF, 0xFF)
LIGHT = RGBColor(0xF1, 0xF5, 0xF9)
SLATE = RGBColor(0x47, 0x55, 0x69)
DARK = RGBColor(0x0F, 0x2B, 0x46)
BORDER = RGBColor(0xE2, 0xE8, 0xF0)
GREEN = RGBColor(0x2E, 0x7D, 0x32)
GREEN_BG = RGBColor(0xE8, 0xF5, 0xE9)
AMBER = RGBColor(0xB4, 0x53, 0x09)
AMBER_BG = RGBColor(0xFF, 0xF8, 0xE1)
GRAY = RGBColor(0x94, 0xA3, 0xB8)
GRAY_BG = RGBColor(0xF1, 0xF5, 0xF9)

FONT = "微软雅黑"
FONT_LATIN = "Microsoft YaHei"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]

TOTAL = 10


def _style_run(r, size=12, bold=False, color=DARK, font=FONT):
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r.font.name = FONT_LATIN
    rPr = r._r.get_or_add_rPr()
    for tag in ("a:ea", "a:cs"):
        e = rPr.find(qn(tag))
        if e is None:
            e = rPr.makeelement(qn(tag), {})
            rPr.append(e)
        e.set("typeface", font)


def add_slide():
    s = prs.slides.add_slide(BLANK)
    bg = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
    bg.fill.solid()
    bg.fill.fore_color.rgb = PAGE_BG
    bg.line.fill.background()
    bg.shadow.inherit = False
    return s


def header(slide, kicker, title, subtitle=None):
    # 顶部深蓝带
    band = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, Inches(1.02))
    band.fill.solid()
    band.fill.fore_color.rgb = NAVY
    band.line.fill.background()
    band.shadow.inherit = False
    # 橙色细条
    strip = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, Inches(1.02), prs.slide_width, Inches(0.05))
    strip.fill.solid()
    strip.fill.fore_color.rgb = ORANGE
    strip.line.fill.background()
    strip.shadow.inherit = False
    # kicker
    k = slide.shapes.add_textbox(Inches(0.55), Inches(0.10), Inches(12.2), Inches(0.30))
    ktf = k.text_frame
    ktf.word_wrap = True
    _style_run(ktf.paragraphs[0].add_run(), 10, True, ORANGE)
    ktf.paragraphs[0].runs[0].text = kicker
    # 标题
    t = slide.shapes.add_textbox(Inches(0.55), Inches(0.34), Inches(12.2), Inches(0.60))
    ttf = t.text_frame
    ttf.word_wrap = True
    _style_run(ttf.paragraphs[0].add_run(), 23, True, WHITE)
    ttf.paragraphs[0].runs[0].text = title
    # 副标题
    if subtitle:
        sb = slide.shapes.add_textbox(Inches(0.55), Inches(1.18), Inches(12.2), Inches(0.34))
        stf = sb.text_frame
        stf.word_wrap = True
        _style_run(stf.paragraphs[0].add_run(), 11.5, False, SLATE)
        stf.paragraphs[0].runs[0].text = subtitle


def footer(slide, page):
    line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.55), Inches(7.08), Inches(12.23), Pt(1))
    line.fill.solid()
    line.fill.fore_color.rgb = BORDER
    line.line.fill.background()
    line.shadow.inherit = False
    l = slide.shapes.add_textbox(Inches(0.55), Inches(7.12), Inches(9.0), Inches(0.3))
    _style_run(l.text_frame.paragraphs[0].add_run(), 9, False, SLATE)
    l.text_frame.paragraphs[0].runs[0].text = "IERAgent · 工业机器人智能部署与仿真编程技术阶段汇报"
    r = slide.shapes.add_textbox(Inches(11.3), Inches(7.12), Inches(1.5), Inches(0.3))
    r.text_frame.paragraphs[0].alignment = PP_ALIGN.RIGHT
    _style_run(r.text_frame.paragraphs[0].add_run(), 9, True, SLATE)
    r.text_frame.paragraphs[0].runs[0].text = f"{page:02d} / {TOTAL:02d}"


def textbox(slide, x, y, w, h, lines, align=PP_ALIGN.LEFT):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    for i, item in enumerate(lines):
        if isinstance(item, str):
            item = (item, {})
        text, st = item
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = st.get("align", align)
        p.space_after = Pt(st.get("space_after", 5))
        p.space_before = Pt(st.get("space_before", 0))
        r = p.add_run()
        r.text = text
        _style_run(r, st.get("size", 12), st.get("bold", False),
                   st.get("color", DARK), st.get("font", FONT))
    return box


def card(slide, x, y, w, h, title=None, body=None, fill=CARD, line=BORDER,
         title_color=NAVY, accent=None):
    sp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid()
    sp.fill.fore_color.rgb = fill
    sp.line.color.rgb = line
    sp.line.width = Pt(1)
    sp.shadow.inherit = False
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.16)
    tf.margin_right = Inches(0.16)
    tf.margin_top = Inches(0.10)
    tf.margin_bottom = Inches(0.08)
    tf.vertical_anchor = MSO_ANCHOR.TOP
    first = True
    if accent:
        bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y + 0.08), Inches(0.06), Inches(0.34))
        bar.fill.solid()
        bar.fill.fore_color.rgb = accent
        bar.line.fill.background()
        bar.shadow.inherit = False
    if title:
        p = tf.paragraphs[0]
        p.space_after = Pt(3)
        r = p.add_run()
        r.text = title
        _style_run(r, 14, True, title_color)
        first = False
    if body:
        for line in body:
            if isinstance(line, str):
                line = (line, {})
            text, st = line
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.space_after = Pt(st.get("space_after", 3))
            p.alignment = st.get("align", PP_ALIGN.LEFT)
            r = p.add_run()
            r.text = text
            _style_run(r, st.get("size", 11.5), st.get("bold", False), st.get("color", DARK))
    return sp


def status_tag(slide, x, y, text, kind):
    color = {"impl": GREEN, "doing": AMBER, "plan": GRAY, "gap": ORANGE}[kind]
    bg = {"impl": GREEN_BG, "doing": AMBER_BG, "plan": GRAY_BG, "gap": ORANGE}[kind]
    sp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(1.5), Inches(0.32))
    sp.fill.solid()
    sp.fill.fore_color.rgb = bg
    sp.line.fill.background()
    sp.shadow.inherit = False
    tf = sp.text_frame
    tf.margin_top = Inches(0.01)
    tf.margin_bottom = Inches(0.01)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    _style_run(p.add_run(), 10.5, True, color)
    p.runs[0].text = text
    return sp


def pic(slide, path, x, y, w=None, h=None):
    return slide.shapes.add_picture(path, Inches(x), Inches(y), Inches(w), Inches(h))


def arrow(slide, x, y, w, h, direction="down", fill=SLATE):
    st = {"right": MSO_SHAPE.RIGHT_ARROW, "down": MSO_SHAPE.DOWN_ARROW,
          "left": MSO_SHAPE.LEFT_ARROW, "up": MSO_SHAPE.UP_ARROW}[direction]
    sp = slide.shapes.add_shape(st, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid()
    sp.fill.fore_color.rgb = fill
    sp.line.fill.background()
    sp.shadow.inherit = False
    return sp


# =============================== 1. 封面 =================================
s = add_slide()
bg = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
bg.fill.solid(); bg.fill.fore_color.rgb = NAVY; bg.line.fill.background(); bg.shadow.inherit = False
strip = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, Inches(4.72), prs.slide_width, Inches(0.06))
strip.fill.solid(); strip.fill.fore_color.rgb = ORANGE; strip.line.fill.background(); strip.shadow.inherit = False

textbox(s, 0.7, 0.85, 7.6, 0.4, [("IERAgent · 工业机器人智能部署与仿真编程", {"size": 15, "bold": True, "color": ORANGE})])
textbox(s, 0.7, 1.3, 7.6, 2.1, [
    ("IERAgent 工业机器人", {"size": 36, "bold": True, "color": WHITE}),
    ("智能部署与仿真编程", {"size": 36, "bold": True, "color": WHITE}),
    ("技术阶段汇报", {"size": 36, "bold": True, "color": WHITE}),
])
textbox(s, 0.7, 3.55, 7.6, 0.6, [("基于 ER60-2000-PL 真实模型的工作站数字化与机器人程序生成", {"size": 15, "color": RGBColor(0xCB, 0xD5, 0xE1)})])
textbox(s, 0.7, 4.95, 7.6, 1.6, [
    ("阶段：Phase 1–2（场景数字化 · 程序生成基础）", {"size": 12, "color": RGBColor(0xCB, 0xD5, 0xE1), "space_after": 5}),
    ("汇报部门：机器人软件组（占位，待填写）", {"size": 12, "color": RGBColor(0xCB, 0xD5, 0xE1), "space_after": 5}),
    ("2026 年 10 月", {"size": 12, "color": RGBColor(0xCB, 0xD5, 0xE1)}),
])
pic(s, "docs/reference/ppt_assets/station_axonometric.png", 8.15, 0.75, 4.55, 3.4)
textbox(s, 8.15, 4.25, 4.6, 2.4, [
    ("建模组工作站整体布局效果图", {"size": 11, "bold": True, "color": WHITE, "space_after": 3}),
    ("来源：建模组《码垛机器人工作站技术输出汇报》", {"size": 9.5, "color": RGBColor(0xCB, 0xD5, 0xE1)}),
])

# ========================= 2. 项目背景与阶段目标 =========================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "01 · 项目背景与阶段目标",
       "为什么开展 · 当前阶段要达成什么 —— 围绕真实码垛机器人工作站的数字化与程序生成，建立可复用的技术链路")
card(s, 0.55, 1.75, 3.95, 2.55, "部署环节多、依赖人工", [
    ("机器人工作站部署涉及机器人模型、设备布局、坐标系、工艺任务与机器人程序等多个环节。", {}),
    ("传统方式依赖人工整理模型、配置参数、编写程序，翻译与调试工作量大。", {}),
], accent=ORANGE)
card(s, 4.7, 1.75, 3.95, 2.55, "IERAgent 的建设方向", [
    ("逐步建立从「工作站数据、任务描述」到「机器人程序生成及仿真验证」的技术链路。", {}),
    ("把建模组的三维成果，接续到机器人程序生成环节。", {}),
], accent=ORANGE)
card(s, 8.85, 1.75, 3.95, 2.55, "本阶段实际目标", [
    ("基于真实 ER60-2000-PL 机器人资料和工作站模型，逐步建立可复用的数字化场景、机器人数据接口及程序生成基础。", {"bold": True, "color": NAVY}),
], accent=ORANGE)
# 已实现 vs 规划
card(s, 0.55, 4.55, 6.1, 2.0, "当前已具备（有代码 + 测试）", [
    ("■  工作站三维场景数字化（scene.json 世界坐标树 + Viewer）", {"color": GREEN, "bold": True}),
    ("■  机器人 DH 正运动学框架、程序 IR 生成、iER 指令 emitter（MovJ/MovL 真实语法）", {"color": GREEN, "bold": True}),
    ("■  55 个 pytest 测试通过；参数需求总表与数据契约文档", {"color": GREEN, "bold": True}),
], fill=GREEN_BG, line=GREEN)
card(s, 6.85, 4.55, 5.95, 2.0, "尚未实现（不冒充已完成）", [
    ("◇  端到端可执行 iER 程序（完整语法待手册确认）", {"color": GRAY, "bold": True}),
    ("◇  真实运动学参数（DH 待提取）、真实 TCP、I/O 地址", {"color": GRAY, "bold": True}),
    ("◇  仿真模块（RoboDK）闭环验证", {"color": GRAY, "bold": True}),
], fill=GRAY_BG, line=GRAY)
footer(s, 2)

# ========================= 3. 总体技术方案 =========================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "02 · 总体技术方案", "模块划分与现状标注（绿=已实现 · 黄=进行中 · 灰=方案设计）")
# 数据层
card(s, 0.55, 1.7, 5.9, 1.15, "工作站模型与设备布局", [("建模组 STEP/STL/GLB + 20 项设备坐标参数表", {"size": 10.5})], fill=GREEN_BG, line=GREEN)
status_tag(s, 0.7, 1.82, "已实现", "impl")
card(s, 6.85, 1.7, 5.95, 1.15, "机器人模型与运动学数据", [("ER60-2000-PL 规格已确认；DH 正运动学框架已实现，真实参数待提取", {"size": 10.5})], fill=AMBER_BG, line=AMBER)
status_tag(s, 7.0, 1.82, "进行中", "doing")
arrow(s, 6.25, 2.95, 0.85, 0.55, "down", SLATE)
# 机器人软件组
card(s, 0.55, 3.6, 5.9, 1.5, "工艺 Agent（机器人软件组）", [
    ("输出工艺任务 process-task：步骤 / 抓取点 / 放置点 / 姿态 / 约束", {"size": 10.5}),
    ("职责：回答「做什么」，不涉及 iER 程序语法", {"size": 10.5}),
], fill=GRAY_BG, line=GRAY)
status_tag(s, 0.7, 3.72, "方案设计", "plan")
arrow(s, 6.5, 4.0, 0.4, 0.6, "right", SLATE)
card(s, 6.85, 3.6, 5.95, 1.5, "IERAgent（机器人软件组）", [
    ("输入校验 → 任务解析 → 程序生成 → 指令/参数检查 → 仿真交互", {"size": 10.5}),
    ("输出 ieragent-result：iER 程序 + 依赖参数 + 校验 + 待确认项", {"size": 10.5}),
], fill=AMBER_BG, line=AMBER)
status_tag(s, 7.0, 3.72, "进行中", "doing")
arrow(s, 6.25, 5.2, 0.85, 0.55, "down", SLATE)
# 验证层
card(s, 0.55, 5.85, 5.9, 1.1, "仿真模块", [("SimulatorAdapter 接口 + Mock 仿真器已就绪；RoboDK 未接入", {"size": 10.5})], fill=GRAY_BG, line=GRAY)
status_tag(s, 0.7, 5.97, "方案设计", "plan")
arrow(s, 6.5, 6.15, 0.4, 0.6, "right", SLATE)
card(s, 6.85, 5.85, 5.95, 1.1, "机器人程序 + 验证结果", [("程序 IR 与 iER emitter 已实现；仿真反馈闭环待建", {"size": 10.5})], fill=AMBER_BG, line=AMBER)
status_tag(s, 7.0, 5.97, "进行中", "doing")
footer(s, 3)

# ===================== 4. 真实机器人及工作站数据基础 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "03 · 真实机器人及工作站数据基础",
       "优先采用可追溯的真实工程数据；明确区分：模型几何信息 / 工程坐标信息 / 机器人运动学参数")
# 左：机器人参数
card(s, 0.55, 1.7, 5.6, 3.3, "ER60-2000-PL 已确认规格（官网 + 本体说明书）", [
    ("型号：iER60-2000-PL，4 轴码垛专用（J1~J4）", {}),
    ("负载 60kg · 臂展 2000mm · 重复定位 ±0.03mm · 本体 500kg · IP54", {}),
    ("J1 ±180°/170°/s · J2 -35~90°/148°/s · J3 -10~110°/185°/s · J4 ±360°/285°/s", {}),
    ("控制器：RCS3 控制系统（V3.04）+ ERC3-S2 控制柜", {}),
    ("编程：Estun 自有指令系统（MovJ/MovL/MovC · PalletToGet · WaitIO 等）", {}),
    ("DH 参数：官方未公开，需经 Editor / 3D 数模 / 厂家获取", {"color": ORANGE, "bold": True}),
], accent=ORANGE)
# 右：工作站资料
card(s, 6.35, 1.7, 6.45, 3.3, "工作站与手册资料（均已到位）", [
    ("工作站：STEP 总装（108.66MB）+ 19 个部件 STL + SLDPRT/SLDASM", {}),
    ("设备坐标参数表.xlsx：20 项设备中心坐标 (X,Y)、尺寸、标高", {}),
    ("平面布置图（DWG/PDF/MD）+ 建模组效果图 ×2", {}),
    ("iER 手册 ×7：操作/指令/传送带/通讯/附加轴/控制柜/本体说明书", {}),
    ("运动空间包络图（R2010mm）· 机器人 STEP 数模", {}),
    ("来源待核实项：部分设备朝向、STL 非标准格式（待确认）", {"color": ORANGE, "bold": True}),
], accent=ORANGE)
# 底部原则
card(s, 0.55, 5.25, 12.25, 1.35, "数据使用原则", [
    ("■  模型几何（STEP/STL）只能提供外形尺寸，不能直接等价于运动学参数、TCP、坐标系或关节限位", {"bold": True}),
    ("■  工程坐标以建模组《设备坐标参数表》为准；DH/TCP/I-O 以手册、标定与机器人软件组配置为准", {"bold": True}),
    ("■  来源不明、位置冲突或未确认的模型，不描述为真实准确工程数据", {"bold": True}),
], fill=WHITE, line=ORANGE, accent=ORANGE)
footer(s, 4)

# ===================== 5. 工作站三维场景及模型处理成果 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "04 · 工作站三维场景及模型处理成果", "场景数字化：模型接入 · 位置统一 · 坐标系明确")
# 左：成果列表
card(s, 0.55, 1.7, 6.2, 4.9, "已完成的场景数字化成果", [
    ("■  机器人真实 CAD（GLB）已接入 Viewer（REAL_CAD）", {"color": GREEN, "bold": True, "space_after": 6}),
    ("■  控制柜真实 CAD（STEP→GLB）已接入", {"color": GREEN, "bold": True, "space_after": 6}),
    ("■  20 项设备已建立为 scene objects（REAL_LAYOUT：位置/尺寸/标高）", {"color": GREEN, "bold": True, "space_after": 6}),
    ("■  WORLD 工程坐标系明确：原点=车间西南角，X 向东 / Y 向北；机器人中心 (4400, 3300)", {"color": GREEN, "bold": True, "space_after": 6}),
    ("■  工作空间包络已标注（R2010mm / 高度 1730mm）", {"color": GREEN, "bold": True, "space_after": 6}),
    ("■  CAD→世界变换已声明（scale=1000、z_offset=372mm）", {"color": GREEN, "bold": True, "space_after": 6}),
    ("▲  各设备朝向 orientation 尚未解析（标注 UNRESOLVED），待建模组补充", {"color": ORANGE, "bold": True, "space_after": 6}),
    ("▲  夹爪/工件仍为 MOCK 占位，非真实模型", {"color": ORANGE, "bold": True}),
], accent=ORANGE)
# 右：三维模型图
pic(s, "docs/reference/ppt_assets/station_3d.png", 7.0, 1.75, 5.75, 3.45)
card(s, 7.0, 5.35, 5.75, 1.25, "成果载体", [
    ("output/scene.json（世界坐标树）· src/ieragent/web（Three.js Viewer）", {"size": 10.5}),
    ("模型与建模组效果图一一对应；设备朝向偏差待人工复核", {"size": 10.5}),
])
footer(s, 5)

# ===================== 6. 机器人参数与数据接口建设 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "05 · 机器人参数与数据接口建设", "哪些已明确 · 哪些待补充 · 谁负责")
rows = [
    ("类别", "关键参数", "状态", "责任来源"),
    ("机器人型号/控制器", "ER60-2000-PL · RCS3(V3.04) · ERC3-S2", "已确认", "手册"),
    ("关节限位/速度", "J1~J4 限位与最大速度", "已确认", "手册"),
    ("安装位姿", "中心(4400,3300) · 朝向", "位置已有 / 朝向待补", "建模组"),
    ("运动学 DH", "a/α/d 与关节零位", "待提取", "机器人软件组（图纸/STEP/Editor）"),
    ("TCP / 工具", "TCP 偏移 · 工具结构", "待标定", "现场标定 + 机器人软件组"),
    ("I/O 映射", "6DI/7DO + 14DI/13DO · 地址", "部分", "手册 + 机器人软件组配置"),
    ("工件/抓放点", "尺寸 · 位姿（3D 视觉引导）", "部分/MOCK", "建模组 + 工艺 Agent"),
    ("指令/运动参数", "MovJ/MovL v/b/c · Speed/Zone", "语法已确认 / 默认值待定", "手册 + IERAgent"),
]
tbl = s.shapes.add_table(len(rows), 4, Inches(0.55), Inches(1.7), Inches(12.25), Inches(4.4)).table
tbl.columns[0].width = Inches(2.3)
tbl.columns[1].width = Inches(5.4)
tbl.columns[2].width = Inches(2.0)
tbl.columns[3].width = Inches(2.55)
for i, row in enumerate(rows):
    for j, txt in enumerate(row):
        c = tbl.cell(i, j)
        c.text = txt
        c.margin_left = Inches(0.08)
        c.margin_top = Inches(0.02)
        c.margin_bottom = Inches(0.02)
        para = c.text_frame.paragraphs[0]
        _style_run(para.add_run(), 11 if i else 11.5, i == 0 or j == 0,
                   WHITE if i == 0 else (ORANGE if (i > 0 and j == 2 and txt in ("待提取", "待标定", "朝向待补")) else DARK))
        c.fill.solid()
        if i == 0:
            c.fill.fore_color.rgb = NAVY
        elif i % 2 == 0:
            c.fill.fore_color.rgb = WHITE
        else:
            c.fill.fore_color.rgb = LIGHT
card(s, 0.55, 6.25, 12.25, 0.6, None, [
    ("数据来源分工：建模组=模型/位姿/朝向 · 机器人软件组=DH/控制器/工具/I-O/指令知识 · 现场标定=TCP · Agent 计算=接近/退离点、程序 IR、iER 文本、节拍估算", {"size": 10.5, "bold": True}),
])
footer(s, 6)

# ===================== 7. IERAgent 功能设计与输入输出 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "06 · IERAgent 功能设计与输入输出", "面向 iER 机器人体系的程序生成及相关数据处理")
# 三列
cols = [
    ("输入", GREEN, GREEN_BG, [
        "机器人型号与能力信息（RobotCapability）",
        "工作站模型与设备布局数据（scene）",
        "坐标系、工具与 TCP 配置",
        "工艺 Agent 提供的任务描述（process-task）",
        "iER 指令及程序约束（知识库）",
    ]),
    ("处理", AMBER, AMBER_BG, [
        "输入数据检查（Schema + 引用 + 完整性）",
        "任务信息解析（步骤/点位/姿态）",
        "机器人程序生成（IR → iER emitter）",
        "指令与参数检查（语法/范围/缺失引用）",
        "与仿真模块数据交互（接口已定义）",
    ]),
    ("输出", NAVY, LIGHT, [
        "机器人程序（结构模板 → 可执行）",
        "程序依赖参数（tool/tcp/frame/io_map）",
        "校验结果（errors/warnings/待确认）",
        "仿真所需数据（program_ref/scene_ref）",
        "未解决问题及人工确认事项",
    ]),
]
x = 0.55
for name, line, fill, items in cols:
    sp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(1.7), Inches(3.95), Inches(0.5))
    sp.fill.solid(); sp.fill.fore_color.rgb = fill; sp.line.color.rgb = line; sp.line.width = Pt(1); sp.shadow.inherit = False
    sp.text_frame.margin_top = Inches(0.05); sp.text_frame.margin_bottom = Inches(0.05)
    _style_run(sp.text_frame.paragraphs[0].add_run(), 15, True, line)
    sp.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    sp.text_frame.paragraphs[0].runs[0].text = name
    card(s, x, 2.3, 3.95, 4.05, None, [(("· " + it), {"size": 11, "space_after": 6}) for it in items])
    if x < 8.8:
        arrow(s, x + 3.95, 4.0, 0.22, 0.6, "right", SLATE)
    x += 4.17
card(s, 0.55, 6.5, 12.25, 0.42, None, [
    ("已实现：输入校验 · 程序 IR · iER emitter（MovJ/MovL 语法）｜进行中：完整程序生成 · 指令参数检查｜方案：仿真交互闭环", {"size": 10, "bold": True, "color": SLATE}),
])
footer(s, 7)

# ===================== 8. 阶段性案例 Demo =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "07 · 阶段性案例 Demo", "码垛工作站：来料线 → 取料 → 机器人 → 托盘线")
# 左：布局图
pic(s, "docs/reference/ppt_assets/layout_plan.png", 0.55, 1.75, 5.6, 4.15)
card(s, 0.55, 6.0, 5.6, 0.9, None, [
    ("场景坐标：机器人中心 (4400,3300) · 取料位 (4400,2200) · 码垛托盘 (4400,4600)", {"size": 9.5}),
    ("布局图来源：建模组平面布置图（全局坐标系，单位 mm）", {"size": 9.5}),
])
# 右：任务与程序
card(s, 6.35, 1.75, 6.45, 2.5, "IERAgent 输入（ieragent-request）", [
    ("robot：ER60-2000-PL 能力（4 轴/60kg/2000mm/限位/速度）", {"size": 10.5}),
    ("process_task：home → pick(传送带A) → place(传送带B)，含 I/O 动作", {"size": 10.5}),
    ("scene：机器人 + 传送带 A/B + 工件 + 夹爪（真实布局 + MOCK 工件）", {"size": 10.5}),
], accent=ORANGE)
card(s, 6.35, 4.4, 6.45, 2.5, "已实现：iER 程序片段（真实语法）", [
    ("MovJ(home, v=S.V50, b=\"RELATIVE\", c=S.C20)", {"size": 10.5, "color": NAVY, "bold": True}),
    ("MovL(pick, v=S.V400, b=\"RELATIVE\", c=S.C20)", {"size": 10.5, "color": NAVY, "bold": True}),
    ("do S.DO_GRIPPER_CLOSE=1 end   ·   WaitIO(S.DI_GRIPPER_CLOSED=1)", {"size": 10.5, "color": NAVY, "bold": True}),
    ("指令语法依据 iEPM01V30402-01；变量命名/程序头待最终确认", {"size": 9.5, "color": ORANGE}),
], accent=ORANGE)
footer(s, 8)

# ===================== 9. 当前问题与风险 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "08 · 当前问题与风险", "只列出有证据支持的问题；潜在风险单独标注")
card(s, 0.55, 1.7, 6.1, 4.6, "已确认的问题（有证据）", [
    ("■  部分设备朝向 orientation 缺失（scene.json 标 UNRESOLVED）", {"bold": True, "space_after": 7}),
    ("■  DH 连杆参数未公开，真实 FK 无法落地（当前 MOCK 占位）", {"bold": True, "space_after": 7}),
    ("■  真实 TCP、工具结构、I/O 地址尚未提供，程序点位与动作无法定稿", {"bold": True, "space_after": 7}),
    ("■  19 个部件 STL 为非标准格式，需建模组重导出", {"bold": True, "space_after": 7}),
    ("■  程序头/模块声明/注释语法尚未确认，程序仅到结构模板层", {"bold": True}),
], fill=WHITE, line=ORANGE, accent=ORANGE)
card(s, 6.85, 1.7, 5.95, 4.6, "潜在风险 / 待确认事项", [
    ("◇  工艺 Agent 与 IERAgent 数据接口需进一步细化（已定义 Schema，未联调）", {"bold": True, "space_after": 7}),
    ("◇  生成程序与仿真结果之间尚无可靠校验闭环（仿真未接入）", {"bold": True, "space_after": 7}),
    ("◇  RoboDK 授权/模型库缺失（标注 BLOCKED BY ENVIRONMENT）", {"bold": True, "space_after": 7}),
    ("◇  码垛 PALLET 原生参数与节拍验收口径待工艺组确认", {"bold": True, "space_after": 7}),
    ("◇  存在 3 处 Schema 漂移（data_class 等实际使用但未入 Schema）", {"bold": True}),
], fill=WHITE, line=GRAY)
footer(s, 9)

# ===================== 10. 下一阶段计划 =====================
s = add_slide()
header(s, "IERAgent · 阶段性技术成果汇报", "09 · 下一阶段计划", "区分近期必须完成与后续扩展（不含具体日期/里程碑承诺）")
card(s, 0.55, 1.7, 6.1, 4.8, "近期必须完成", [
    ("①  补齐 DH 参数、真实 TCP、I/O 表与设备朝向", {"bold": True, "space_after": 7}),
    ("②  固化建模组与机器人软件组的数据交付模板", {"bold": True, "space_after": 7}),
    ("③  固化 IERAgent 输入输出 Schema 与示例数据（消除 Schema 漂移）", {"bold": True, "space_after": 7}),
    ("④  完善工艺 Agent ↔ IERAgent 接口联调", {"bold": True, "space_after": 7}),
    ("⑤  建立固定场景下的程序生成案例 + 程序检查", {"bold": True}),
], fill=GREEN_BG, line=GREEN)
card(s, 6.85, 1.7, 5.95, 4.8, "后续扩展", [
    ("◇  建立程序检查与仿真反馈机制（对接仿真模块）", {"bold": True, "space_after": 7}),
    ("◇  传送带跟踪 / 附加轴 / 通讯功能（对应手册已到位）", {"bold": True, "space_after": 7}),
    ("◇  码垛 PALLET 原生垛型参数化与顺序规划", {"bold": True, "space_after": 7}),
    ("◇  根据实际测试结果逐步扩大功能范围", {"bold": True}),
], fill=GRAY_BG, line=GRAY)
card(s, 0.55, 6.55, 12.25, 0.4, None, [
    ("本期不承诺具体里程碑与完成日期；以当前代码/测试/文档证据为准逐步推进。", {"size": 10, "bold": True, "color": SLATE}),
])
footer(s, 10)

out = "docs/reports/IERAgent阶段性技术汇报.pptx"
prs.save(out)
print(f"saved {out} with {len(prs.slides._sldIdLst)} slides")
