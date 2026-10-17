# -*- coding: utf-8 -*-
"""
码垛工作站 STEP 模型生成
装配坐标系: 原点 = 机器人底座中心与地面交点, Z 向上, X 沿来料输送线方向, Y 沿托盘出库/码垛方向
单位: mm
"""
import cadquery as cq
import os

OUT = os.path.dirname(os.path.abspath(__file__))

# ============================================================
# 通用构件
# ============================================================

def box(w, h, d, x=0, y=0, z=0):
    """以中心为基准的长方体, 放置到 (x,y,z)"""
    return cq.Workplane("XY").box(w, h, d).translate((x, y, z))

def leg(x, y, z_top, w=60, d=60):
    """方管支腿, 从地面(z=0)到 z_top, 中心在 (x,y)"""
    return box(w, d, z_top, x, y, z_top/2)

# ============================================================
# 1. 托盘 (1200 x 1000 x 150 标准木托盘/塑料托盘)
# ============================================================
def build_pallet():
    L, W, H = 1200, 1000, 150
    parts = []
    # 面板 (3 块纵梁方向)
    deck_t = 22
    parts.append(box(L, W*0.9, deck_t, 0, 0, H - deck_t/2))
    # 3 根底梁
    for yy in [-W/2+100, 0, W/2-100]:
        parts.append(box(L*0.9, 140, 90, 0, yy, 45))
    # 进叉口垫块
    for xx in [-L/2+150, 0, L/2-150]:
        for yy in [-W/2+100, W/2-100]:
            parts.append(box(130, 130, 60, xx, yy, 30))
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 2. 输送线 A — 来料皮带输送线 (灰色, 图中下方斜向皮带线)
#    沿 X 方向, 皮带面高 850, 皮带宽 600
# ============================================================
def build_conveyor_A():
    length = 2800.0      # 输送线长度 (沿 X)
    width  = 800.0       # 总宽
    belt_w = 600.0
    top_h  = 850.0       # 皮带面高度
    parts = []
    # 机架侧板 (两侧)
    side_t = 3.0
    for yy in [-(width/2 - side_t/2), (width/2 - side_t/2)]:
        parts.append(box(length, side_t, 120, 0, yy, top_h - 60))
    # 皮带面
    parts.append(box(length-100, belt_w, 6, 0, 0, top_h - 3))
    # 两端滚筒
    for xx in [-length/2+60, length/2-60]:
        roller = (cq.Workplane("YZ").circle(40).extrude(side_t*2+60)
                  .translate((xx - (side_t*2+60)/2, 0, top_h - 40)))
        parts.append(roller)
    # 支腿 (4 根)
    leg_h = top_h - 60
    for xx in [-length/2+200, length/2-200]:
        for yy in [-(width/2-80), (width/2-80)]:
            parts.append(leg(xx, yy, leg_h))
    # 横向连接杆
    parts.append(box(60, width-100, 40, -length/2+200, 0, 20))
    parts.append(box(60, width-100, 40,  length/2-200, 0, 20))
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 3. 输送线 B — 滚筒输送线 (蓝色, 图中斜向去缠绕机)
#    沿 Y 方向, 滚筒面高 900, 辊宽 800
# ============================================================
def build_conveyor_B():
    length = 3200.0      # 沿 Y 方向
    width  = 950.0       # 总宽 (沿 X)
    roller_w = 800.0
    top_h  = 900.0
    parts = []
    # 两侧机架
    side_t = 3.0
    for xx in [-(width/2 - side_t/2), (width/2 - side_t/2)]:
        parts.append(box(side_t, length, 120, xx, 0, top_h - 60))
    # 滚筒阵列
    n = 18
    pitch = (length - 200) / (n - 1)
    for i in range(n):
        yy = -length/2 + 100 + i*pitch
        roller = (cq.Workplane("XZ").circle(35).extrude(roller_w)
                  .translate((-roller_w/2, yy, top_h - 35)))
        parts.append(roller)
    # 支腿
    leg_h = top_h - 60
    for yy in [-length/2+200, 0, length/2-200]:
        for xx in [-(width/2-80), (width/2-80)]:
            parts.append(leg(xx, yy, leg_h))
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 4. 安全围栏 (铝型材框架 + 网格, 高 1800, 带门)
# ============================================================
def build_safety_fence():
    # 围栏围成矩形区域
    xmin, xmax = -3400.0, 4000.0
    ymin, ymax = -1800.0, 3600.0
    H = 1800.0
    parts = []
    profile = 40.0  # 40x40 型材
    # 四根立柱角
    corners = [(xmin,ymin),(xmax,ymin),(xmax,ymax),(xmin,ymax)]
    for (cx,cy) in corners:
        parts.append(box(profile, profile, H, cx, cy, H/2))
    # 顶部横梁
    parts.append(box(xmax-xmin, profile, profile, (xmin+xmax)/2, ymin, H-profile/2))
    parts.append(box(xmax-xmin, profile, profile, (xmin+xmax)/2, ymax, H-profile/2))
    parts.append(box(profile, ymax-ymin, profile, xmin, (ymin+ymax)/2, H-profile/2))
    parts.append(box(profile, ymax-ymin, profile, xmax, (ymin+ymax)/2, H-profile/2))
    # 底部横梁
    parts.append(box(xmax-xmin, profile, profile, (xmin+xmax)/2, ymin, profile/2))
    parts.append(box(xmax-xmin, profile, profile, (xmin+xmax)/2, ymax, profile/2))
    parts.append(box(profile, ymax-ymin, profile, xmin, (ymin+ymax)/2, profile/2))
    parts.append(box(profile, ymax-ymin, profile, xmax, (ymin+ymax)/2, profile/2))
    # 网格板 (中间高度 200~1600)
    # 前面 (ymin) 留一个门洞: x 从 1500 到 2500
    mesh_h = 1400.0
    mesh_z = 900.0
    # 前墙 (除门洞)
    seg1_x = (1500 - xmin)/2
    seg1_w = 1500 - xmin
    parts.append(box(seg1_w, 5, mesh_h, seg1_x, ymin, mesh_z))
    seg2_x = (xmax + 2500)/2
    seg2_w = xmax - 2500
    parts.append(box(seg2_w, 5, mesh_h, seg2_x, ymin, mesh_z))
    # 后墙 (ymax)
    parts.append(box(xmax-xmin, 5, mesh_h, (xmin+xmax)/2, ymax, mesh_z))
    # 左墙 (xmin)
    parts.append(box(5, ymax-ymin, mesh_h, xmin, (ymin+ymax)/2, mesh_z))
    # 右墙 (xmax)
    parts.append(box(5, ymax-ymin, mesh_h, xmax, (ymin+ymax)/2, mesh_z))
    # 门 (双开门, 放在门洞)
    door_w = 1000
    door_x = 2000
    for sx in [-1, 1]:
        door = box(door_w/2, 5, 1600, door_x + sx*door_w/4, ymin, 800)
        parts.append(door)
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 5. 控制柜 (800 W x 600 D x 2000 H)
# ============================================================
def build_control_cabinet():
    W, D, H = 800.0, 600.0, 2000.0
    parts = []
    # 柜体
    parts.append(box(W, D, H, 0, 0, H/2))
    # 顶板/顶盖微挑出
    parts.append(box(W+20, D+20, 30, 0, 0, H+15))
    # 底座
    parts.append(box(W-100, D-100, 100, 0, 0, 50))
    # 柜门把手 (正面 -Y)
    parts.append(box(30, 30, 400, 200, -D/2-15, 1100))
    # 散热格栅 (背面 +Y)
    for i in range(6):
        parts.append(box(W-100, 5, 15, 0, D/2+3, 300+i*40))
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 6. 机器人底座参考件 (仅作装配基准, 非用户要求但用于定位)
# ============================================================
def build_robot_base():
    parts = []
    parts.append(cq.Workplane("XY").circle(300).extrude(30).translate((0,0,0)))
    parts.append(cq.Workplane("XY").circle(220).extrude(200).translate((0,0,30)))
    a = parts[0]
    for p in parts[1:]:
        a = a.union(p)
    return a

# ============================================================
# 导出
# ============================================================
def export(model, name):
    path = os.path.join(OUT, name)
    cq.exporters.export(model, path)
    print("exported:", path)

if __name__ == "__main__":
    # 各零件单独导出 (局部坐标, 原点在各自设备的安装基准中心/地面)
    export(build_pallet(),            "01_托盘_Pallet.step")
    export(build_conveyor_A(),         "02_输送线A_来料皮带线.step")
    export(build_conveyor_B(),         "03_输送线B_滚筒线.step")
    export(build_safety_fence(),       "04_安全围栏.step")
    export(build_control_cabinet(),    "05_控制柜.step")
    export(build_robot_base(),          "00_机器人底座基准.step")

    # ---------- 装配体 (全局坐标系) ----------
    # 安装基准点 (X, Y, Z) 单位 mm, Z 为地面安装面
    T = {
        "robot_base":   (0,    0,    0),   # 机器人底座中心
        "convA":        (1800, -1000, 0), # 皮带线中心 (沿 X)
        "convB":        (1000, 1600, 0),  # 滚筒线中心 (沿 Y)
        "pallet_1":     (-1100, 200, 0),  # 码垛位1 中心
        "pallet_2":     (-1100, 1200, 0), # 码垛位2 中心
        "pallet_mag":   (-2600, 700, 0),  # 空托盘库
        "cabinet":      (2200, -2200, 0), # 控制柜 (围栏外)
    }

    asm = cq.Assembly(name="码垛工作站总装")
    asm.add(build_robot_base(),  name="RobotBase",     loc=cq.Location(cq.Vector(*T["robot_base"])))
    asm.add(build_conveyor_A(),  name="ConvA_Infeed", loc=cq.Location(cq.Vector(*T["convA"])))
    asm.add(build_conveyor_B(),  name="ConvB_Roller", loc=cq.Location(cq.Vector(*T["convB"])))
    asm.add(build_pallet(),      name="Pallet_1",     loc=cq.Location(cq.Vector(*T["pallet_1"])))
    asm.add(build_pallet(),      name="Pallet_2",     loc=cq.Location(cq.Vector(*T["pallet_2"])))
    asm.add(build_control_cabinet(), name="ControlCab", loc=cq.Location(cq.Vector(*T["cabinet"])))
    asm.add(build_safety_fence(), name="SafetyFence",  loc=cq.Location(cq.Vector(0,0,0)))

    asm.save(os.path.join(OUT, "码垛工作站总装_Assembly.step"))
    print("exported assembly")
