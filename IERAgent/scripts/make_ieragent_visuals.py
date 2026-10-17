# -*- coding: utf-8 -*-
"""生成 IERAgent 自有的产品展示图（数据驱动，不依赖建模组 PPT 图片）。

依据 Robot/建模组DOC/设备坐标参数表.xlsx 绘制工作站俯视数字化场景图。
运行：python3 scripts/make_ieragent_visuals.py
产出：docs/reference/ppt_assets/ieragent_layout_topview.png
"""
import math
import openpyxl
from PIL import Image, ImageDraw, ImageFont

FONT = "/System/Library/Fonts/PingFang.ttc"

# ---- 读取设备坐标参数表 ----
wb = openpyxl.load_workbook("Robot/建模组DOC/设备坐标参数表.xlsx", data_only=True)
ws = wb.active
rows = []
for row in ws.iter_rows(min_row=2, values_only=True):
    if row[0] is None:
        continue
    rows.append(row)

def parse_size(s):
    s = str(s).replace("φ", "").replace("Φ", "").strip()
    parts = s.split("x") if "x" in s else s.split("×")
    try:
        vals = [float(p) for p in parts]
        if len(vals) == 1:
            return vals[0], vals[0]
        return vals[0], vals[1]
    except Exception:
        return 500, 500

CATEGORY = {
    "机器人": ("#E8760C", "#FFF4E8"),        # orange
    "输送线": ("#2563EB", "#EAF2FF"),        # blue
    "托盘/库": ("#B45309", "#FEF3E7"),       # brown
    "安全": ("#DC2626", "#FEE9E9"),          # red
    "视觉/工位": ("#7C3AED", "#F3EFFF"),     # purple
    "电控/操作": ("#475569", "#EEF2F6"),     # slate
    "缠膜/叉车": ("#0F9D58", "#EAF8F0"),     # green
    "基础": ("#64748B", "#F1F5F9"),
}

def category_of(name):
    n = str(name)
    if "机器人" in n:
        return "机器人"
    if "输送" in n:
        return "输送线"
    if "托盘" in n or "库" in n:
        return "托盘/库"
    if "安全" in n or "光栅" in n or "急停" in n:
        return "安全"
    if "视觉" in n or "取料" in n or "定位" in n:
        return "视觉/工位"
    if "柜" in n or "操作" in n or "警示" in n or "HMI" in n or "PLC" in n:
        return "电控/操作"
    if "缠膜" in n or "叉车" in n:
        return "缠膜/叉车"
    return "基础"

# ---- 画布与坐标映射 ----
W, H = 2000, 1500
img = Image.new("RGB", (W, H), (0xF8, 0xFA, 0xFC))
d = ImageDraw.Draw(img)

X0, Y0 = 120, 120          # 左上留白
X1, Y1 = 1820, 1380        # 右下留白
PLOT_W = X1 - X0           # 1700
PLOT_H = Y1 - Y0           # 1260
X_MAX, Y_MAX = 10000, 8000
sx = PLOT_W / X_MAX
sy = PLOT_H / Y_MAX

def px(x_mm, y_mm):
    return X0 + x_mm * sx, Y0 + (Y_MAX - y_mm) * sy

# 网格（每 1000mm）
f_grid = ImageFont.truetype(FONT, 18)
for gx in range(0, X_MAX + 1, 1000):
    x1, y1 = px(gx, 0); x2, y2 = px(gx, Y_MAX)
    d.line([x1, y1, x2, y2], fill=(0xE5, 0xEB, 0xF2), width=1)
for gy in range(0, Y_MAX + 1, 1000):
    x1, y1 = px(0, gy); x2, y2 = px(X_MAX, gy)
    d.line([x1, y1, x2, y2], fill=(0xE5, 0xEB, 0xF2), width=1)
# 坐标轴标注
for gx in range(0, X_MAX + 1, 2000):
    x, y = px(gx, 0)
    d.text((x - 12, Y1 + 8), str(gx), font=f_grid, fill=(0x94, 0xA3, 0xB8))
for gy in range(0, Y_MAX + 1, 2000):
    x, y = px(0, gy)
    d.text((X0 - 46, y - 10), str(gy), font=f_grid, fill=(0x94, 0xA3, 0xB8))

# 世界原点
ox, oy = px(0, 0)
d.line([X0 - 20, oy, X1, oy], fill=(0x0F, 0x2B, 0x46), width=2)
d.line([ox, Y1 + 20, ox, Y0], fill=(0x0F, 0x2B, 0x46), width=2)
d.text((ox + 4, oy + 4), "世界原点 0(0,0)   X 向东 / Y 向北", font=f_grid, fill=(0x0F, 0x2B, 0x46))

f_num = ImageFont.truetype(FONT, 20)
f_name = ImageFont.truetype(FONT, 16)

# 先画机器人包络圈（最底）
rx, ry = px(4400, 3300)
R = 2000 * sx
d.ellipse([rx - R, ry - R, rx + R, ry + R], outline=(0xE8, 0x76, 0x0C, 160), width=2)
d.text((rx + 8, ry - R - 18), "R2000 作业包络", font=f_name, fill=(0xE8, 0x76, 0x0C))

# 安全围栏用虚线外框（特殊处理）
for r in rows:
    name = str(r[1])
    if "围栏" in name:
        x, y = float(r[3]), float(r[4])
        L, W = parse_size(r[5])
        cx, cy = px(x, y)
        w, h = L * sx, W * sy
        d.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], outline=(0xDC, 0x26, 0x26), width=3)

# 画设备
for r in rows:
    try:
        idx = int(r[0])
    except Exception:
        idx = 0
    name = str(r[1])
    x = float(r[3]); y = float(r[4])
    L, W = parse_size(r[5])
    cat = category_of(name)
    stroke, fill = CATEGORY[cat]
    cx, cy = px(x, y)
    w, h = L * sx, W * sy
    if cat == "安全":
        d.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], outline=stroke, width=2, fill=fill)
    else:
        d.rounded_rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], radius=6, outline=stroke, width=2, fill=fill)
    if cat == "机器人":
        d.ellipse([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], outline=stroke, width=3, fill=fill)
        d.text((cx - 10, cy - 12), str(idx), font=f_num, fill=stroke)
        d.text((cx - 40, cy + 14), "机器人", font=f_name, fill=(0x0F, 0x2B, 0x46))
    else:
        d.text((cx - 8, cy - 11), str(idx), font=f_num, fill=stroke)
    if w > 120 and h > 60 and cat != "机器人":
        nm = name.replace("(带门锁)", "").replace("(来料口)", "").replace("(满垛口)", "")
        if len(nm) <= 6:
            d.text((cx - w / 2 + 4, cy - h / 2 + 4), nm, font=f_name, fill=(0x33, 0x41, 0x55))

# 图例
legend = [
    ("机器人", "#E8760C"), ("输送线", "#2563EB"), ("托盘/库", "#B45309"),
    ("视觉/工位", "#7C3AED"), ("安全", "#DC2626"), ("电控/操作", "#475569"),
    ("缠膜/叉车", "#0F9D58"), ("设备基础", "#64748B"),
]
lx, ly = X0 + 12, 30
for name, color in legend:
    d.rectangle([lx, ly, lx + 22, ly + 22], outline=color, width=2)
    d.text((lx + 30, ly + 2), name, font=f_name, fill=(0x33, 0x41, 0x55))
    lx += 205

img.save("docs/reference/ppt_assets/ieragent_layout_topview.png")
print("saved docs/reference/ppt_assets/ieragent_layout_topview.png", img.size)

# ===================== 侧视概念示意图（非真实运行截图）=====================
W2, H2 = 1600, 950
img2 = Image.new("RGB", (W2, H2), (0xFF, 0xFF, 0xFF))
d2 = ImageDraw.Draw(img2)

NAVY = (0x0F, 0x2B, 0x46)
ORANGE = (0xE8, 0x76, 0x0C)
BLUE = (0x25, 0x63, 0xEB)
GRAY = (0x94, 0xA3, 0xB8)
DARK = (0x33, 0x41, 0x55)
GREEN = (0x0F, 0x9D, 0x58)

# 地面
GROUND = 740
d2.line([(60, GROUND), (1540, GROUND)], fill=NAVY, width=3)

# 世界坐标轴（右下）
ax, ay = 1380, 850
d2.line([(ax, ay), (ax + 90, ay)], fill=NAVY, width=2)   # X
arrow_x = [(ax + 90, ay), (ax + 76, ay - 6), (ax + 76, ay + 6)]
d2.polygon(arrow_x, fill=NAVY)
d2.text((ax + 96, ay - 8), "X", font=ImageFont.truetype(FONT, 20), fill=NAVY)
d2.line([(ax, ay), (ax, ay - 90)], fill=NAVY, width=2)   # Z
arrow_z = [(ax, ay - 90), (ax - 6, ay - 76), (ax + 6, ay - 76)]
d2.polygon(arrow_z, fill=NAVY)
d2.text((ax - 12, ay - 108), "Z↑", font=ImageFont.truetype(FONT, 20), fill=NAVY)

# 来料输送线（左）
d2.rounded_rectangle([120, 640, 460, 740], radius=8, fill=(0xEA, 0xF2, 0xFF), outline=BLUE, width=3)
d2.text((170, 750), "来料输送线", font=ImageFont.truetype(FONT, 18), fill=BLUE)
# 待抓工件
box = [240, 560, 360, 640]
d2.rounded_rectangle(box, radius=4, fill=(0xFE, 0xF3, 0xE7), outline=ORANGE, width=3)
d2.text((250, 572), "工件", font=ImageFont.truetype(FONT, 18), fill=ORANGE)

# 机器人（4 轴码垛示意）
# 底座
rbase = [690, 640, 830, 740]
d2.rounded_rectangle(rbase, radius=10, fill=(0x64, 0x74, 0x8B), outline=NAVY, width=3)
# 立柱
d2.rounded_rectangle([720, 460, 800, 640], radius=6, fill=(0x47, 0x55, 0x69), outline=NAVY, width=3)
# 关节 J2
j2 = (760, 460)
d2.ellipse([j2[0]-18, j2[1]-18, j2[0]+18, j2[1]+18], fill=ORANGE, outline=NAVY, width=3)
# 大臂（J2→J3）
j3 = (1020, 390)
d2.line([j2, j3], fill=ORANGE, width=22)
d2.ellipse([j3[0]-16, j3[1]-16, j3[0]+16, j3[1]+16], fill=ORANGE, outline=NAVY, width=3)
# 小臂（J3→法兰 J4）
j4 = (1190, 560)
d2.line([j3, j4], fill=ORANGE, width=18)
d2.ellipse([j4[0]-15, j4[1]-15, j4[0]+15, j4[1]+15], fill=(0xB4, 0x53, 0x09), outline=NAVY, width=3)
# 末端夹具
d2.rounded_rectangle([1160, 560, 1220, 620], radius=4, fill=(0x47, 0x55, 0x69), outline=NAVY, width=3)
# 机器人标签
d2.text((700, 470), "ER60-2000-PL（4 轴码垛）", font=ImageFont.truetype(FONT, 17), fill=NAVY)

# 托盘 + 码垛箱（右）
d2.rounded_rectangle([1120, 640, 1340, 740], radius=6, fill=(0xFE, 0xF3, 0xE7), outline=(0xB4, 0x53, 0x09), width=3)
d2.text((1140, 750), "托盘", font=ImageFont.truetype(FONT, 18), fill=(0xB4, 0x53, 0x09))
for ly in (520, 580):
    d2.rounded_rectangle([1140, ly, 1320, ly + 60], radius=4, fill=(0xFE, 0xF3, 0xE7), outline=ORANGE, width=2)
# 放置箱顶（目标点）
place_top = (1230, 520)

# 轨迹（抓取点→搬运→放置点）
pick_pt = (300, 560)
approach = (300, 430)
d2.line([pick_pt, approach], fill=GREEN, width=3)
# 圆弧搬运轨迹
pts = []
for t in range(0, 21):
    tt = t / 20
    x = approach[0] + (place_top[0] - approach[0]) * tt
    y = approach[1] - 260 * math.sin(math.pi * tt)
    pts.append((x, y))
d2.line(pts, fill=GREEN, width=3)
d2.line([(place_top[0], 520 - 0), place_top], fill=GREEN, width=3)

# 目标点标记
for p, lab in [(pick_pt, "抓取点"), (approach, "接近点"), (place_top, "放置点")]:
    d2.ellipse([p[0]-9, p[1]-9, p[0]+9, p[1]+9], fill=GREEN, outline=NAVY, width=2)
    d2.text((p[0]+14, p[1]-24), lab, font=ImageFont.truetype(FONT, 17), fill=GREEN)

# 图注
caption = "概念示意：固定码垛工作站侧视（机器人/输送线/托盘/轨迹，非真实运行截图）"
d2.text((W2/2 - 360, 900), caption, font=ImageFont.truetype(FONT, 17), fill=GRAY)

img2.save("docs/reference/ppt_assets/ieragent_side_schematic.png")
print("saved docs/reference/ppt_assets/ieragent_side_schematic.png", img2.size)
