# -*- coding: utf-8 -*-
"""生成 IERAgent 产品介绍 PPT（面向外部/产品交流/方案展示）。

运行：python3 scripts/make_ieragent_product_ppt.py
产出：docs/reports/IERAgent产品介绍.pptx（16:9，14 页）
素材：docs/reference/ppt_assets/ieragent_layout_topview.png / ieragent_side_schematic.png
      docs/reports/效果图.png（用户提供的数字仿真效果图）
"""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from PIL import Image as PILImage

# ---- palette ----
NAVY = RGBColor(0x0F, 0x2B, 0x46)
NAVY2 = RGBColor(0x1E, 0x3A, 0x5F)
BLUE = RGBColor(0x25, 0x63, 0xEB)
BLUE_BG = RGBColor(0xEA, 0xF2, 0xFF)
ORANGE = RGBColor(0xE8, 0x76, 0x0C)
ORANGE_BG = RGBColor(0xFF, 0xF4, 0xE8)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
LIGHT = RGBColor(0xF1, 0xF5, 0xF9)
SLATE = RGBColor(0x47, 0x55, 0x69)
GRAY = RGBColor(0x94, 0xA3, 0xB8)
BORDER = RGBColor(0xE2, 0xE8, 0xF0)
GREEN = RGBColor(0x0F, 0x9D, 0x58)
GREEN_BG = RGBColor(0xEA, 0xF8, 0xF0)
RED = RGBColor(0xDC, 0x26, 0x26)
RED_BG = RGBColor(0xFE, 0xE9, 0xE9)
DARK = RGBColor(0x1F, 0x29, 0x37)

FONT = "微软雅黑"
FONT_LATIN = "Microsoft YaHei"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]
TOTAL = 14

LTOP = "docs/reference/ppt_assets/ieragent_layout_topview.png"
LSIDE = "docs/reference/ppt_assets/ieragent_side_schematic.png"
EFFECT = "docs/reports/效果图.png"


def aspect(path):
    with PILImage.open(path) as im:
        return im.width / im.height


def _run(r, text, size=12, bold=False, color=DARK, font=FONT):
    r.text = text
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


def add_slide(bg=WHITE):
    s = prs.slides.add_slide(BLANK)
    r = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
    r.fill.solid(); r.fill.fore_color.rgb = bg; r.line.fill.background(); r.shadow.inherit = False
    return s


def header(slide, title, subtitle=None, page=None):
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, Inches(0.94))
    bar.fill.solid(); bar.fill.fore_color.rgb = NAVY; bar.line.fill.background(); bar.shadow.inherit = False
    mark = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.55), Inches(0.20), Inches(0.55), Inches(0.55))
    mark.fill.solid(); mark.fill.fore_color.rgb = ORANGE; mark.line.fill.background(); mark.shadow.inherit = False
    mtf = mark.text_frame; mtf.margin_top = Inches(0.04); mtf.margin_bottom = Inches(0.02)
    _run(mtf.paragraphs[0].add_run(), "IER", 13, True, WHITE)
    mtf.paragraphs[0].alignment = PP_ALIGN.CENTER
    nm = slide.shapes.add_textbox(Inches(1.25), Inches(0.22), Inches(9.0), Inches(0.55))
    _run(nm.text_frame.paragraphs[0].add_run(), "IERAgent · 工业机器人智能部署与仿真优化平台", 14, True, WHITE)
    if page:
        pg = slide.shapes.add_textbox(Inches(11.6), Inches(0.32), Inches(1.2), Inches(0.4))
        pg.text_frame.paragraphs[0].alignment = PP_ALIGN.RIGHT
        _run(pg.text_frame.paragraphs[0].add_run(), f"{page:02d} / {TOTAL:02d}", 11, False, RGBColor(0xCB, 0xD5, 0xE1))
    t = slide.shapes.add_textbox(Inches(0.55), Inches(1.12), Inches(12.2), Inches(0.60))
    _run(t.text_frame.paragraphs[0].add_run(), title, 25, True, NAVY)
    ln = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.57), Inches(1.72), Inches(0.9), Inches(0.05))
    ln.fill.solid(); ln.fill.fore_color.rgb = ORANGE; ln.line.fill.background(); ln.shadow.inherit = False
    if subtitle:
        sb = slide.shapes.add_textbox(Inches(0.55), Inches(1.84), Inches(12.2), Inches(0.4))
        _run(sb.text_frame.paragraphs[0].add_run(), subtitle, 12, False, SLATE)


def textbox(slide, x, y, w, h, lines, align=PP_ALIGN.LEFT):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame; tf.word_wrap = True
    for i, item in enumerate(lines):
        if isinstance(item, str):
            item = (item, {})
        text, st = item
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = st.get("align", align)
        p.space_after = Pt(st.get("space_after", 4))
        p.space_before = Pt(st.get("space_before", 0))
        r = p.add_run()
        _run(r, text, st.get("size", 12), st.get("bold", False), st.get("color", DARK), st.get("font", FONT))
    return box


def card(slide, x, y, w, h, title=None, body=None, fill=WHITE, line=BORDER, title_color=NAVY,
         accent=None, title_size=14):
    sp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid(); sp.fill.fore_color.rgb = fill; sp.line.color.rgb = line; sp.line.width = Pt(1)
    sp.shadow.inherit = False
    tf = sp.text_frame; tf.word_wrap = True
    tf.margin_left = Inches(0.16); tf.margin_right = Inches(0.14)
    tf.margin_top = Inches(0.10); tf.margin_bottom = Inches(0.08)
    tf.vertical_anchor = MSO_ANCHOR.TOP
    first = True
    if accent:
        b = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y + 0.10), Inches(0.06), Inches(0.34))
        b.fill.solid(); b.fill.fore_color.rgb = accent; b.line.fill.background(); b.shadow.inherit = False
    if title:
        p = tf.paragraphs[0]; p.space_after = Pt(3)
        _run(p.add_run(), title, title_size, True, title_color)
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
            _run(p.add_run(), text, st.get("size", 11), st.get("bold", False), st.get("color", DARK))
    return sp


def pill(slide, x, y, w, text, fill=ORANGE_BG, color=ORANGE, size=11, bold=True):
    sp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(0.36))
    sp.fill.solid(); sp.fill.fore_color.rgb = fill; sp.line.fill.background(); sp.shadow.inherit = False
    sp.text_frame.margin_top = Inches(0.02); sp.text_frame.margin_bottom = Inches(0.02)
    sp.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    _run(sp.text_frame.paragraphs[0].add_run(), text, size, bold, color)
    return sp


def pic(slide, path, x, y, w):
    h = w / aspect(path)
    return slide.shapes.add_picture(path, Inches(x), Inches(y), Inches(w), Inches(h))


def arrow(slide, x, y, w, h, direction="right", fill=SLATE):
    st = {"right": MSO_SHAPE.RIGHT_ARROW, "down": MSO_SHAPE.DOWN_ARROW,
          "left": MSO_SHAPE.LEFT_ARROW, "up": MSO_SHAPE.UP_ARROW}[direction]
    sp = slide.shapes.add_shape(st, Inches(x), Inches(y), Inches(w), Inches(h))
    sp.fill.solid(); sp.fill.fore_color.rgb = fill; sp.line.fill.background(); sp.shadow.inherit = False
    return sp


# ========================= 1. 封面 =========================
s = add_slide(NAVY)
strip = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, Inches(5.30), prs.slide_width, Inches(0.05))
strip.fill.solid(); strip.fill.fore_color.rgb = ORANGE; strip.line.fill.background(); strip.shadow.inherit = False
textbox(s, 0.7, 0.9, 7.3, 2.2, [
    ("IERAgent", {"size": 54, "bold": True, "color": WHITE}),
    ("工业机器人智能部署与仿真优化平台", {"size": 24, "bold": True, "color": ORANGE}),
])
textbox(s, 0.7, 3.25, 7.3, 1.6, [
    ("从工作站数字化到机器人程序交付", {"size": 17, "color": RGBColor(0xCB, 0xD5, 0xE1), "space_after": 3}),
    ("让机器人部署更高效、更标准化、更易复用。", {"size": 17, "color": RGBColor(0xCB, 0xD5, 0xE1), "space_after": 8}),
    ("核心闭环：数字化建模 → 参数与标定 → 任务规划 → 程序生成 → 仿真优化 → 部署交付", {"size": 12, "color": RGBColor(0x9A, 0xA9, 0xBC)}),
])
textbox(s, 0.7, 5.55, 7.3, 1.4, [
    ("面向：机器人本体厂商 · 机器人应用工程师 · 系统集成商 · 工作站设计与调试团队", {"size": 11.5, "color": RGBColor(0x9A, 0xA9, 0xBC)}),
    ("产品介绍 · 整体能力与最终应用效果", {"size": 11.5, "color": RGBColor(0x9A, 0xA9, 0xBC)}),
])
pic(s, LTOP, 7.95, 1.0, 4.5)
textbox(s, 7.95, 4.55, 4.5, 2.2, [
    ("数字化工作站俯视图", {"size": 11, "bold": True, "color": WHITE, "space_after": 3}),
    ("依据真实设备坐标数据绘制（示意）", {"size": 9.5, "color": RGBColor(0x9A, 0xA9, 0xBC)}),
])

# ===================== 2. 传统部署为什么复杂 =====================
s = add_slide()
header(s, "传统机器人部署为什么复杂", "多环节、多角色、反复往返的人工工程过程", 2)
textbox(s, 0.55, 2.25, 12.2, 0.4, [("传统流程：一条依赖人工传递信息的长链，问题多在现场才暴露", {"size": 12, "bold": True, "color": RED})])
steps = ["工作站\n设计", "确认设备\n参数", "建立\n坐标系", "配置工具\n与工件", "编写\n程序", "现场反复\n调试", "发现问题\n再修改", "再次\n调试"]
x = 0.55
for i, st in enumerate(steps):
    card(s, x, 2.72, 1.40, 1.18, None, [(st, {"size": 11, "bold": True, "align": PP_ALIGN.CENTER})], fill=RED_BG, line=RED, title_color=RED)
    if i < len(steps) - 1:
        arrow(s, x + 1.42, 3.08, 0.14, 0.5, "right", RED)
    x += 1.56
textbox(s, 0.55, 4.08, 12.2, 0.4, [("“设计—调试—修改—再调试”循环贯穿始终，返工成本高、经验难复用", {"size": 12, "bold": True, "color": RED})])
pains = [
    ("信息断层", "工艺、机械设计、机器人程序与现场调试之间缺少统一数据链"),
    ("资料分散", "三维模型、设备参数、坐标系、程序各自存放，难以关联"),
    ("依赖经验", "坐标配置、轨迹规划、程序编写高度依赖资深工程师"),
    ("修改成本高", "现场发现碰撞或运动问题后，返工代价大"),
    ("难以复用", "相似工作站仍需重复开展大量部署工作"),
    ("经验难沉淀", "程序、模型、参数缺少完整关联，成功经验难以复用"),
]
pos = [(0.55, 4.6), (4.7, 4.6), (8.85, 4.6), (0.55, 6.05), (4.7, 6.05), (8.85, 6.05)]
for (t, d), (px, py) in zip(pains, pos):
    card(s, px, py, 3.95, 1.3, t, [(d, {"size": 10.5})], fill=WHITE, line=BORDER, accent=RED, title_size=12.5)

# ===================== 3. IERAgent 带来的改变 =====================
s = add_slide()
header(s, "IERAgent 带来的改变", "从分散的人工工程活动，到以数字化场景和智能编排驱动的闭环", 3)
card(s, 0.55, 2.35, 5.9, 3.5, "传统方式", [
    ("×  多个工具割裂：CAD / 表格 / 编程器 / 示教器", {"size": 11.5, "space_after": 7}),
    ("×  多人协作：工艺、机械、电气、机器人软件、调试", {"size": 11.5, "space_after": 7}),
    ("×  手工传递参数、人工编写程序", {"size": 11.5, "space_after": 7}),
    ("×  现场才发现问题、反复调试", {"size": 11.5, "space_after": 7}),
    ("×  经验留在个人，难以复制", {"size": 11.5}),
], fill=RED_BG, line=RED, title_color=RED)
card(s, 6.85, 2.35, 5.95, 3.5, "IERAgent 方式", [
    ("✓  统一任务入口与部署项目管理", {"size": 11.5, "space_after": 7}),
    ("✓  数字化工作站，模型/设备/参数统一关联", {"size": 11.5, "space_after": 7}),
    ("✓  参数自动处理与标定辅助", {"size": 11.5, "space_after": 7}),
    ("✓  机器人动作规划 + 程序自动生成", {"size": 11.5, "space_after": 7}),
    ("✓  仿真验证与迭代，标准化结果交付", {"size": 11.5}),
], fill=GREEN_BG, line=GREEN, title_color=GREEN)
arrow(s, 6.55, 3.85, 0.3, 0.6, "right", ORANGE)
bar = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.55), Inches(6.05), Inches(12.25), Inches(0.95))
bar.fill.solid(); bar.fill.fore_color.rgb = NAVY; bar.line.fill.background(); bar.shadow.inherit = False
bar.text_frame.word_wrap = True; bar.text_frame.margin_top = Inches(0.13)
_run(bar.text_frame.paragraphs[0].add_run(), "IERAgent 将机器人部署从分散的人工工程活动，转变为以数字化场景为基础、以智能任务编排为驱动、以程序和仿真验证为闭环的部署流程。", 14, True, WHITE)

# ===================== 4. 最终工作效果（核心页）=====================
s = add_slide()
header(s, "IERAgent 的最终工作效果", "一个完整的数字化工作站 + 可交付的部署成果", 4)
pic(s, LTOP, 3.15, 2.35, 5.4)
textbox(s, 3.15, 6.55, 5.4, 0.4, [("数字化工作站（数据驱动示意）", {"size": 10, "align": PP_ALIGN.CENTER, "color": GRAY})])
outs = [
    ("数字化工作站", "模型、设备、工件、工具与坐标系统一关联"),
    ("机器人动作过程", "抓取、搬运、放置等动作明确可查"),
    ("运动程序", "按目标控制器规范自动生成"),
    ("仿真过程", "可播放、可检查的虚拟运动"),
    ("校验结果", "程序检查 + 运动与约束验证"),
    ("部署资料", "程序、配置、参数、报告与说明"),
]
pos = [(0.55, 2.35), (8.75, 2.35), (0.55, 3.55), (8.75, 3.55), (0.55, 4.75), (8.75, 4.75)]
for (t, d), (px, py) in zip(outs, pos):
    card(s, px, py, 2.45, 1.05, t, [(d, {"size": 9.5})], fill=WHITE, line=BLUE, title_color=BLUE, title_size=12)
card(s, 0.55, 5.95, 12.25, 0.85, None, [
    ("最终交付：一个可追溯、可复用、可直接支撑现场部署的完整成果包（非仅一段代码）。", {"size": 11.5, "bold": True, "color": NAVY}),
], fill=LIGHT, line=BORDER, accent=ORANGE)

# ===================== 5. 整体功能架构 =====================
s = add_slide()
header(s, "IERAgent 整体功能架构", "以任务为入口、以交付为出口，基础能力贯穿全程", 5)
card(s, 0.55, 2.25, 6.0, 0.85, "任务入口与部署项目管理", [("导入工作站资料 · 组织部署项目 · 跟踪交付状态", {"size": 10.5})], fill=NAVY, line=NAVY, title_color=WHITE)
card(s, 6.85, 2.25, 5.95, 0.85, "标准化结果交付", [("程序 · 配置 · 场景 · 验证报告 · 部署说明", {"size": 10.5})], fill=NAVY, line=NAVY, title_color=WHITE)
flow = [
    ("工艺需求理解\n与任务分解", "01"), ("场景构建\n模型组织", "02"), ("设备参数识别\n与坐标系管理", "03"),
    ("自动标定与\n参数计算", "04"), ("机器人动作\n规划", "05"), ("机器人程序\n生成", "06"),
    ("程序检查与\n运动约束验证", "07"), ("三维仿真与\n问题诊断", "08"), ("仿真反馈与\n迭代优化", "09"),
]
pos = [(0.55, 3.3), (1.95, 3.3), (3.35, 3.3), (4.75, 3.3), (6.15, 3.3), (7.55, 3.3), (8.95, 3.3), (10.35, 3.3), (11.7, 3.3)]
for (txt, num), (px, py) in zip(flow, pos):
    card(s, px, py, 1.32, 1.4, None, [(num, {"size": 12, "bold": True, "color": ORANGE, "align": PP_ALIGN.CENTER, "space_after": 2}),
                                        (txt, {"size": 9, "align": PP_ALIGN.CENTER})], fill=WHITE, line=BLUE)
    if px > 0.6:
        arrow(s, px - 0.09, 3.78, 0.09, 0.45, "right", BLUE)
card(s, 0.55, 5.0, 12.25, 1.7, "基础能力库（支撑全部流程）", [
    ("机器人模型库 · 设备库 · 工艺模板库 · 指令知识库 · 坐标系与参数规范 · 程序模板", {"size": 11.5, "bold": True, "space_after": 4}),
    ("多 Agent 协同 + 确定性算法校验 + 仿真引擎 + 人工确认，共同支撑上述 9 项流程", {"size": 11, "color": SLATE}),
], fill=LIGHT, line=BORDER, accent=ORANGE)

# ===================== 6. 从工作站资料到数字化场景 =====================
s = add_slide()
header(s, "从工作站资料到数字化场景", "把原始工程资料，组织为可用于规划与仿真的结构化场景", 6)
card(s, 0.55, 2.35, 3.55, 4.35, "用户输入的资料", [
    ("·  STEP / STP / STL 三维模型", {"space_after": 6}),
    ("·  工作站布局图与设备尺寸", {"space_after": 6}),
    ("·  机器人型号及相关资料", {"space_after": 6}),
    ("·  设备安装关系与机械基准", {"space_after": 6}),
    ("·  工具、夹具、工件、托盘、输送设备", {"space_after": 6}),
    ("·  工艺要求与目标工作区域", {}),
], accent=BLUE)
card(s, 4.3, 2.35, 4.5, 4.35, "IERAgent 处理过程", [
    ("①  导入并组织模型", {"space_after": 6}),
    ("②  识别模型与设备对象", {"space_after": 6}),
    ("③  解析尺寸、位置与几何关系", {"space_after": 6}),
    ("④  建立统一场景与坐标关系", {"space_after": 6}),
    ("⑤  关联机器人、设备、工件与工具", {"space_after": 6}),
    ("⑥  标记缺失参数与待确认关系", {"space_after": 6}),
    ("⑦  形成可规划、可仿真的工作站场景", {"bold": True}),
], accent=ORANGE)
pic(s, LTOP, 9.0, 2.35, 3.8)
textbox(s, 9.0, 5.35, 3.8, 1.3, [
    ("结构化数字化工作站", {"size": 11, "bold": True}),
    ("对象、坐标、关联关系统一管理，可直接进入规划与仿真", {"size": 10, "color": SLATE}),
])

# ===================== 7. 参数识别、坐标系构建与标定 =====================
s = add_slide()
header(s, "自动参数识别、坐标系构建与标定", "尽可能自动，无法自动的部分通过明确流程减少人工", 7)
flow7 = ["原始几何\n资料", "基准\n识别", "坐标关系\n构建", "参数计算 /\n标定辅助", "结果\n验证"]
x = 0.55
for i, t in enumerate(flow7):
    card(s, x, 2.35, 2.12, 1.15, None, [(t, {"size": 11.5, "bold": True, "align": PP_ALIGN.CENTER})], fill=BLUE_BG, line=BLUE)
    if i < 4:
        arrow(s, x + 2.14, 2.7, 0.24, 0.5, "right", BLUE)
    x += 2.38
card(s, 0.55, 3.75, 3.95, 2.9, "① 可直接读取 / 推导", [
    ("从可信资料直接获得：", {"bold": True, "space_after": 2}),
    ("型号、关节限位、最大速度、外形尺寸、设备中心坐标等", {"size": 10.5}),
], fill=GREEN_BG, line=GREEN, title_color=GREEN)
card(s, 4.7, 3.75, 3.95, 2.9, "② 可计算（需条件充分）", [
    ("几何关系、机械基准与约束充分时可计算：", {"bold": True, "space_after": 2}),
    ("基座/工件/托盘坐标系、抓取/放置目标位姿、部分坐标变换", {"size": 10.5}),
], fill=BLUE_BG, line=BLUE, title_color=BLUE)
card(s, 8.85, 3.75, 3.95, 2.9, "③ 需现场 / 人工确认", [
    ("依赖测量、标定工具、传感器或人工操作：", {"bold": True, "space_after": 2}),
    ("真实 TCP、部分 DH 参数、现场安装基准等", {"size": 10.5}),
], fill=ORANGE_BG, line=ORANGE, title_color=ORANGE)
textbox(s, 0.55, 6.78, 12.2, 0.45, [
    ("目标：最大化自动处理，通过明确标定流程减少人工；不无依据地猜测 TCP / DH / 现场坐标。", {"size": 11.5, "bold": True, "color": SLATE}),
])

# ===================== 8. 从工艺需求到动作规划 =====================
s = add_slide()
header(s, "从工艺需求到机器人动作规划", "把工艺意图转化为结构化、可生成程序的机器人动作", 8)
pic(s, LSIDE, 0.55, 2.35, 6.9)
card(s, 7.7, 2.35, 5.1, 4.4, "固定码垛案例 · 动作序列", [
    ("1  移动到待机位置", {"space_after": 6}),
    ("2  接近待抓取工件", {"space_after": 6}),
    ("3  执行抓取动作（夹持 I/O）", {"space_after": 6}),
    ("4  提升并搬运工件", {"space_after": 6}),
    ("5  移动到目标托盘位置", {"space_after": 6}),
    ("6  放置工件（释放 I/O）", {"space_after": 6}),
    ("7  退出放置区，进入下一循环", {"space_after": 8}),
    ("每个动作关联：目标点 · 工具 · 坐标系 · 运动参数 · I/O 动作", {"bold": True, "color": ORANGE}),
], accent=ORANGE)

# ===================== 9. 机器人程序自动生成 =====================
s = add_slide()
header(s, "机器人程序自动生成", "把结构化动作，转换为目标控制系统可执行的程序", 9)
flow9 = ["选择机器人\n型号与控制器", "动作 →\n机器人指令", "生成运动 + I/O\n与程序结构", "检查语法\n参数与依赖", "关联场景\n中的动作", "输出程序\n与配置"]
x = 0.55
for i, t in enumerate(flow9):
    card(s, x, 2.35, 1.86, 1.22, None, [(t, {"size": 10, "bold": True, "align": PP_ALIGN.CENTER})], fill=BLUE_BG, line=BLUE)
    if i < 5:
        arrow(s, x + 1.88, 2.74, 0.16, 0.45, "right", BLUE)
    x += 2.04
card(s, 0.55, 3.95, 6.6, 2.75, "生成的运动程序（iER 指令片段）", [
    ("MovJ(home,  v=S.V50,  b=\"RELATIVE\", c=S.C20)", {"size": 11, "bold": True, "color": NAVY, "space_after": 4}),
    ("MovL(pick,  v=S.V400, b=\"RELATIVE\", c=S.C20)", {"size": 11, "bold": True, "color": NAVY, "space_after": 4}),
    ("do S.DO_GRIPPER_CLOSE=1 end", {"size": 11, "bold": True, "color": NAVY, "space_after": 4}),
    ("WaitIO(S.DI_GRIPPER_CLOSED=1)", {"size": 11, "bold": True, "color": NAVY, "space_after": 4}),
    ("指令语法取自 iER 指令系统手册；程序结构与变量命名随控制器规范生成", {"size": 9.5, "color": GRAY}),
], accent=ORANGE)
card(s, 7.35, 3.95, 5.45, 2.75, "面向目标控制器的适配", [
    ("·  目标型号与控制器规范识别", {"space_after": 5}),
    ("·  指令映射与程序结构组织", {"space_after": 5}),
    ("·  运动、I/O、流程控制综合生成", {"space_after": 5}),
    ("·  程序步骤与三维场景动作双向关联", {"space_after": 5}),
    ("·  程序 + 配置 + 校验结果一并交付", {}),
], accent=BLUE)

# ===================== 10. 仿真验证与自动迭代优化 =====================
s = add_slide()
header(s, "仿真验证与自动迭代优化", "生成—仿真—诊断—调整—再验证的闭环", 10)
loop = [
    ("机器人程序 + 数字化工作站", BLUE),
    ("执行仿真", BLUE),
    ("检查轨迹 · 可达性 · 潜在碰撞", ORANGE),
    ("识别异常步骤，分析问题原因", ORANGE),
    ("调整目标点 · 路径 · 运动参数", ORANGE),
    ("再次仿真 → 满足约束的程序版本", GREEN),
]
y = 2.3
for i, (txt, c) in enumerate(loop):
    card(s, 0.55, y, 5.6, 0.62, None, [(txt, {"size": 11, "bold": True, "align": PP_ALIGN.CENTER})], fill=WHITE, line=c, title_color=c)
    if i < len(loop) - 1:
        arrow(s, 3.1, y + 0.64, 0.24, 0.14, "down", c)
    y += 0.78
textbox(s, 0.55, 6.95, 5.6, 0.4, [("◄ 形成新版本后回到仿真，循环迭代直至满足约束", {"size": 10, "bold": True, "color": GREEN})])
# 右侧：数字仿真效果图
pic(s, EFFECT, 6.55, 2.3, 4.4)
textbox(s, 6.55, 5.30, 4.4, 0.3, [("数字仿真效果图（用户提供）", {"size": 9.5, "align": PP_ALIGN.CENTER, "color": GRAY})])
card(s, 6.55, 5.68, 6.25, 1.22, "仿真的价值", [
    ("·  提前发现碰撞与不可达目标", {"space_after": 3}),
    ("·  校验机器人与设备、工件的空间关系", {"space_after": 3}),
    ("·  为程序交付提供验证依据", {}),
], accent=BLUE)
card(s, 6.55, 6.95, 6.25, 0.5, None, [
    ("三维播放不是控制器真实验证；仿真可提前发现问题，但不能消除全部现场风险。", {"size": 9.5, "bold": True, "color": ORANGE}),
], accent=ORANGE)

# ===================== 11. 从数字化工作站到现场投产 =====================
s = add_slide()
header(s, "从数字化工作站到现场投产", "尽可能提前完成部署准备与虚拟验证，让现场更轻", 11)
steps11 = ["数字化\n工作站", "参数与坐标\n确认", "动作规划", "程序\n生成", "仿真与\n检查", "部署资料\n交付", "现场安装\n与必要标定", "联机\n调试", "小范围\n验证运行", "正式投入\n生产"]
x = 0.45
for i, t in enumerate(steps11):
    c = GREEN if i <= 5 else ORANGE
    card(s, x, 2.35, 1.16, 1.5, None, [(t, {"size": 10, "bold": True, "align": PP_ALIGN.CENTER})], fill=(GREEN_BG if i <= 5 else ORANGE_BG), line=c)
    if i < 9:
        arrow(s, x + 1.18, 2.9, 0.11, 0.4, "right", SLATE)
    x += 1.29
textbox(s, 0.45, 4.05, 12.3, 0.4, [("绿=IERAgent 侧 · 橙=现场/联调侧（仍需人工参与）", {"size": 10.5, "color": GRAY})])
card(s, 0.55, 4.65, 12.25, 1.25, "最终交付包", [
    ("机器人运动程序 · 机器人与设备配置 · 工具/TCP/坐标系参数 · 工作站场景数据 · 程序检查与仿真验证报告 · 部署说明与待确认事项", {"size": 11.5, "bold": True}),
], accent=BLUE)
bar = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.55), Inches(6.1), Inches(12.25), Inches(0.85))
bar.fill.solid(); bar.fill.fore_color.rgb = NAVY; bar.line.fill.background(); bar.shadow.inherit = False
bar.text_frame.word_wrap = True; bar.text_frame.margin_top = Inches(0.12)
_run(bar.text_frame.paragraphs[0].add_run(), "IERAgent 的目标不是只生成一段代码，而是提前完成部署准备与虚拟验证，让机器人厂商与系统集成商以更少的重复性工作完成现场部署与调试。", 13, True, WHITE)

# ===================== 12. 产品价值与应用场景 =====================
s = add_slide()
header(s, "产品价值与应用场景", "面向机器人厂商与系统集成商的价值", 12)
vals = [
    ("部署效率", "减少重复性建模、参数整理、程序编写与问题排查"),
    ("工程标准化", "统一输入格式、数据模型、程序生成与校验流程"),
    ("经验复用", "成熟工作站沉淀为模板与可复用资产"),
    ("质量提升", "程序检查与仿真尽早发现问题"),
    ("人员协同", "减少工艺/机械/电气/软件/调试之间的信息断层"),
    ("产品化交付", "可复用、可追溯的部署成果"),
]
pos = [(0.55, 2.35), (4.7, 2.35), (8.85, 2.35), (0.55, 3.9), (4.7, 3.9), (8.85, 3.9)]
for (t, d), (px, py) in zip(vals, pos):
    card(s, px, py, 3.95, 1.4, t, [(d, {"size": 10.5})], accent=ORANGE, title_size=13)
textbox(s, 0.55, 5.5, 12.2, 0.4, [("适用方向（作为产品适用场景展示，非均已验证）", {"size": 11, "bold": True, "color": SLATE})])
scenes = [
    ("固定码垛", "托盘码垛 / 垛型规划"),
    ("上下料", "机床 / 加工单元上下料"),
    ("搬运与装配", "工件转运 / 部件装配"),
    ("输送线协同", "多输送线取放与联动"),
    ("多设备工作站", "多机器人 / 多设备协同部署"),
]
x = 0.55
for t, d in scenes:
    card(s, x, 6.0, 2.3, 0.95, t, [(d, {"size": 9.5})], fill=BLUE_BG, line=BLUE, title_color=BLUE, title_size=11.5)
    x += 2.45

# ===================== 13. 智能协作机制 =====================
s = add_slide()
header(s, "IERAgent 的智能协作机制", "大模型、确定性算法、仿真引擎与人工确认各司其职", 13)
roles = [
    ("需求理解", "理解用户希望机器人完成什么任务"),
    ("场景理解", "组织机器人、设备与工件的数字化关系"),
    ("参数处理", "识别已知参数、推导可计算参数、提出标定需求"),
    ("动作规划", "形成结构化的机器人动作"),
    ("程序生成", "按目标控制器规范生成程序"),
    ("工程校验", "确定性算法与规则检查程序、坐标与运动约束"),
    ("仿真反馈", "把异常步骤与检查结果反馈到相关模块"),
    ("交付整理", "组织程序、配置、场景与验证结果"),
]
pos = [(0.55, 2.35), (3.7, 2.35), (6.85, 2.35), (10.0, 2.35), (0.55, 4.05), (3.7, 4.05), (6.85, 4.05), (10.0, 4.05)]
for (t, d), (px, py) in zip(roles, pos):
    card(s, px, py, 2.95, 1.5, t, [(d, {"size": 10})], accent=BLUE, title_size=12.5)
card(s, 0.55, 5.8, 12.25, 1.05, None, [
    ("职责边界：大模型负责理解与编排 · 确定性算法负责计算与校验 · 仿真引擎负责运动验证 · 人工负责关键确认与现场标定。", {"size": 11.5, "bold": True}),
], fill=LIGHT, line=BORDER, accent=ORANGE)

# ===================== 14. 产品愿景 =====================
s = add_slide(NAVY)
textbox(s, 0.7, 1.05, 12.0, 1.6, [
    ("让机器人部署", {"size": 30, "bold": True, "color": WHITE}),
    ("从高度依赖个人经验的工程过程，逐步转变为标准化、可复用、可验证的智能部署流程。", {"size": 20, "bold": True, "color": ORANGE}),
])
chain = ["工作站资料", "数字化建模", "参数与标定", "任务规划", "程序生成", "仿真优化", "部署交付", "快速投产"]
x = 0.6
for i, t in enumerate(chain):
    sp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(3.0), Inches(1.44), Inches(0.85))
    sp.fill.solid(); sp.fill.fore_color.rgb = (NAVY2 if i % 2 == 0 else RGBColor(0x25, 0x3A, 0x5A)); sp.line.color.rgb = RGBColor(0x3A, 0x52, 0x74)
    sp.line.width = Pt(1); sp.shadow.inherit = False
    sp.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    _run(sp.text_frame.paragraphs[0].add_run(), t, 11, True, WHITE)
    if i < len(chain) - 1:
        arrow(s, x + 1.46, 3.22, 0.13, 0.4, "right", ORANGE)
    x += 1.59
textbox(s, 0.7, 4.4, 12.0, 0.6, [("IERAgent · 工业机器人智能部署与仿真优化平台", {"size": 14, "color": RGBColor(0x9A, 0xA9, 0xBC)})])
textbox(s, 0.7, 6.7, 12.0, 0.5, [("产品介绍 · 整体能力与最终应用效果（产品概念示意，非当前研发进度汇报）", {"size": 10, "color": RGBColor(0x9A, 0xA9, 0xBC)})])

out = "docs/reports/IERAgent产品介绍.pptx"
prs.save(out)
print(f"saved {out} with {len(prs.slides._sldIdLst)} slides")
