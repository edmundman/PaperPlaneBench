"""
PaperPlaneBench — Calibrated Dual-Wheel Paper Airplane Launcher (Rev 2: Slotted Wing-Deck Architecture)
Parametric Build123d assembly for repeatable Sim-to-Real benchmark launches (0°–75° pitch).

Key Safety & Aero Architecture:
  - A flat, slotted Top Wing-Deck sits ABOVE the two spinning foam wheels, physically shielding
    the aircraft wings from the flywheels (works for narrow darts AND 297mm wide landscape planes!).
  - ONLY the vertical paper keel drops through the 6mm central slot to be pinched by the two
    counter-rotating 55mm EVA foam wheels underneath.
  - 3 easy-to-print parts (ZERO supports needed when printed flat):
      1. Motor_Carriage.stl  — Lower structural chassis with adjustable-gap 540/775 motor slots,
                               side walls, pivot ears, and rear pitch-lock arm.
      2. Wing_Deck_Cover.stl — Removable flat top launch table with 6mm flared keel slot (4× M3 screws).
      3. Base_Stand.stl      — Wide tabletop / 1/4"-20 tripod base with twin A-frame towers and
                               0°–75° curved pitch-lock quadrant slot.
"""

import json
import math
import os
from build123d import *

# ==============================================================================
# PARAMETRIC DESIGN VARIABLES (all dimensions in mm)
# ==============================================================================
# Flywheel & Keel Gap (wheels spin INSIDE the sheltered chamber beneath the Wing Deck)
WHEEL_OD = 55.0
WHEEL_W = 12.0                  # 55 × 12 mm EVA foam wheels (engages 5..17 mm below wings)
KEEL_GAP = 2.0                  # Nominal pinch gap between foam wheels for 4–10 ply keel
WHEEL_CENTER_Y = (WHEEL_OD + KEEL_GAP) / 2.0  # 28.5 mm each side
WHEEL_BOT_CLEAR = 2.0           # Clearance above lower motor plate
WHEEL_TOP_CLEAR = 1.5           # Tight 1.5 mm clearance below top cover so shallow 12 mm keels get 7 mm grip!
CHAMBER_H = WHEEL_BOT_CLEAR + WHEEL_W + WHEEL_TOP_CLEAR  # 15.5 mm clear wheel bay

# Motor (RS-540/550 default; dual slots also accept 775 M4 @ 29mm BCD)
MOTOR_OD = 36.0
MOTOR_LEN = 50.0
MOTOR_BOSS_D = 13.5
MOTOR_SHAFT_D = 3.175
BCD_540 = 25.0
BCD_775 = 29.0
GAP_SLOT_HALF = 2.0             # ±2.0 mm lateral pinch-gap adjustment

# Carriage & Slotted Wing-Deck Geometry (deck-local frame: X = launch dir, Y = width, Z = up)
PLATE_THICK = 6.0               # Lower motor plate (Z = 0 .. 6)
COVER_THICK = 3.5               # Removable top wing-deck cover (Z = 21.5 .. 25.0)
COVER_Z0 = PLATE_THICK + CHAMBER_H  # 21.5 mm
DECK_X_MIN = -110.0             # Rear entry edge
DECK_X_MAX = 66.0               # Front exit edge
DECK_L = DECK_X_MAX - DECK_X_MIN
DECK_CX = (DECK_X_MIN + DECK_X_MAX) / 2.0
DECK_W = 136.0                  # Total width (clears both 55mm wheels + side walls)
SIDE_WALL_T = 6.0               # Left/right structural walls connecting motor plate to wing deck
WHEEL_X = 28.0                  # Forward of pivot so 540/775 cans clear base towers cleanly
KEEL_SLOT_W = 6.5               # Central slot in top wing deck (ONLY the keel drops through!)

# Pivot & 0°–75° Pitch Mechanism
PIVOT_X = -22.0
PIVOT_DROP_Z = 34.0
PIVOT_EAR_THICK = 7.0
PIVOT_INNER_SPAN = 64.0
PIVOT_EAR_Y = PIVOT_INNER_SPAN / 2.0 - PIVOT_EAR_THICK / 2.0  # 28.5 mm
PIVOT_BOLT_D = 6.2

# Angle-Lock Quadrant (curved 0°–75° slot on +Y Base Tower)
ARC_R = 52.0
ARC_ANGLE_MAX = 75.0
LOCK_ARM_THICK = 7.0
LOCK_ARM_Y = PIVOT_EAR_Y

# Base Stand Geometry (World frame: Z = 0 is tabletop)
BASE_L = 190.0
BASE_W = 152.0
BASE_THICK = 8.0
PIVOT_WORLD_Z = 112.0
TOWER_THICK = 8.0
TOWER_Y = PIVOT_INNER_SPAN / 2.0 + TOWER_THICK / 2.0  # 36.0 mm

# Assembly display pitch angle (12° = Everyday Cruiser benchmark track)
DISPLAY_PITCH_DEG = 12.0

# Control Console Pod (bolt-on enclosure on +Y operator side — same side as angle dial & wingnut!)
PWM_CUT_L = 76.5                # Panel cutout width for 79×43 mm 5135 digital PWM controller
PWM_CUT_H = 39.5                # Panel cutout height
PWM_BEZEL_L = 79.0
PWM_BEZEL_H = 43.0
PWM_DEPTH = 26.0
SWITCH_CUT_L = 19.5             # Standard KCD1 SPST rocker switch cutout
SWITCH_CUT_H = 13.0
CONSOLE_W = 128.0               # Along X (fits PWM + KCD1 switch side-by-side)
CONSOLE_D = 54.0                # Along +Y (from base edge Y=+76 to Y=+130)
CONSOLE_H = 52.0                # Low-profile so 0/6/12/38/73 engraved ticks & wingnut stay unobstructed!
CONSOLE_CX = 2.0                # Shifted slightly forward away from the rear quadrant arc
CONSOLE_WALL = 3.2
CONSOLE_TILT_DEG = 30.0         # Ergonomic upward-angled faceplate


def build_control_console() -> Solid:
    """Build Part 4: Bolt-on sloped Control Console Pod on +Y side (same side as pitch dial & wingnut)."""
    y_back = BASE_W / 2.0       # +76.0 mm (flush against +Y edge of Base_Stand)
    y_front = y_back + CONSOLE_D  # +130.0 mm
    y_mid = (y_back + y_front) / 2.0

    with BuildPart() as bp:
        # 1. Outer sloped wedge housing (sketched in YZ plane, extruded along X)
        with BuildSketch(Plane.YZ.offset(CONSOLE_CX)) as hsk:
            with BuildLine():
                p0 = (y_back, 0.0)
                p1 = (y_front, 0.0)
                p2 = (y_front, 18.0)
                p3 = (y_back + 22.0, CONSOLE_H)
                p4 = (y_back, CONSOLE_H)
                Polyline(p0, p1, p2, p3, p4, close=True)
            make_face()
        extrude(amount=CONSOLE_W / 2.0, both=True)

        # 2. Hollow interior cavity from bottom (open bottom for effortless wiring & zero supports!)
        with BuildSketch(Plane.YZ.offset(CONSOLE_CX)) as csk:
            with BuildLine():
                p0 = (y_back + CONSOLE_WALL, -1.0)
                p1 = (y_front - CONSOLE_WALL, -1.0)
                p2 = (y_front - CONSOLE_WALL, 16.2)
                p3 = (y_back + 22.0 + 1.5, CONSOLE_H - CONSOLE_WALL)
                p4 = (y_back + CONSOLE_WALL, CONSOLE_H - CONSOLE_WALL)
                Polyline(p0, p1, p2, p3, p4, close=True)
            make_face()
        extrude(amount=CONSOLE_W / 2.0 - CONSOLE_WALL, both=True, mode=Mode.SUBTRACT)

        # 3. Compute exact faceplate plane midpoint & outward normal (+Y, +Z) facing the operator
        fp_dy = (y_back + 22.0) - y_front   # -32.0 mm along Y
        fp_dz = CONSOLE_H - 18.0            # +34.0 mm along Z
        fp_len = math.hypot(fp_dy, fp_dz)
        fp_cy = (y_front + (y_back + 22.0)) / 2.0
        fp_cz = (18.0 + CONSOLE_H) / 2.0
        n_y = fp_dz / fp_len
        n_z = -fp_dy / fp_len
        face_plane = Plane(
            origin=(CONSOLE_CX, fp_cy, fp_cz),
            x_dir=(-1.0, 0.0, 0.0),
            z_dir=(0.0, n_y, n_z),
        )

        # 4. Panel cutout for QWORK 79×43 mm Digital PWM controller (right side when facing console)
        with BuildSketch(face_plane) as pwm_cut:
            with Locations((16.0, 0.0)):
                Rectangle(PWM_CUT_L, PWM_CUT_H)
        extrude(amount=-12.0, mode=Mode.SUBTRACT)

        # 5. Panel cutout for KCD1 SPST main power rocker switch (left side when facing console)
        with BuildSketch(face_plane) as sw_cut:
            with Locations((-42.0, 0.0)):
                Rectangle(SWITCH_CUT_L, SWITCH_CUT_H)
        extrude(amount=-12.0, mode=Mode.SUBTRACT)

        # 6. Rear 12×12 mm cable grommet notch for 12V 10A brick DC input (on -X side near bottom)
        with Locations((CONSOLE_CX - CONSOLE_W / 2.0, y_mid - 8.0, 6.0)):
            Box(CONSOLE_WALL * 3.0, 12.0, 12.0, mode=Mode.SUBTRACT)

        # 7. Cable pass-through notch on -Y back wall for motor wires heading straight under Base_Stand
        with Locations((CONSOLE_CX, y_back, 10.0)):
            Box(22.0, CONSOLE_WALL * 3.0, 14.0, mode=Mode.SUBTRACT)

        # 8. Two M3 mounting holes on back edge aligning with Base_Stand side edge
        for sx in (-46.0, 46.0):
            with Locations((CONSOLE_CX + sx, y_back + 3.0, 4.0)):
                Cylinder(radius=1.7, height=12.0, mode=Mode.SUBTRACT)

    solid = bp.part
    solid.label = "Control_Console"
    solid.color = Color(0.22, 0.27, 0.34)
    return solid, face_plane


def build_reference_electronics(face_plane: Plane):
    """Build visual reference models for the QWORK Digital PWM controller + red KCD1 rocker switch."""
    # QWORK 5135 Digital PWM bezel (79×43×3mm) + rear aluminum body (76×39×24mm) + rotary knob
    with BuildPart() as bp_pwm:
        with BuildSketch(face_plane) as bez:
            with Locations((16.0, 0.0)):
                Rectangle(PWM_BEZEL_L, PWM_BEZEL_H)
        extrude(amount=3.0)
        with BuildSketch(face_plane) as body:
            with Locations((16.0, 0.0)):
                Rectangle(PWM_CUT_L - 1.0, PWM_CUT_H - 1.0)
        extrude(amount=-24.0)
        # Rotary encoder knob (right side of bezel)
        with BuildSketch(face_plane.offset(3.0)) as ksk:
            with Locations((38.0, 0.0)):
                Circle(radius=7.5)
        extrude(amount=14.0)
    pwm = bp_pwm.part
    pwm.label = "PWM_QWORK_30A"
    pwm.color = Color(0.10, 0.11, 0.13)

    # Red digital LED display accent bar on PWM faceplate
    with BuildPart() as bp_led:
        with BuildSketch(face_plane.offset(3.05)) as lsk:
            with Locations((4.0, 2.0)):
                Rectangle(36.0, 16.0)
        extrude(amount=0.8)
    led = bp_led.part
    led.label = "PWM_LED_Display"
    led.color = Color(0.92, 0.12, 0.10)

    # KCD1 Red Power Rocker Switch
    with BuildPart() as bp_sw:
        with BuildSketch(face_plane) as sbez:
            with Locations((-42.0, 0.0)):
                Rectangle(21.0, 15.0)
        extrude(amount=3.0)
        with BuildSketch(face_plane.offset(3.0)) as srock:
            with Locations((-42.0, 0.0)):
                Rectangle(15.0, 10.0)
        extrude(amount=5.0)
    sw = bp_sw.part
    sw.label = "Power_Switch_KCD1"
    sw.color = Color(0.86, 0.16, 0.14)

    return pwm, led, sw


def build_motor_carriage() -> Solid:
    """Build Part 1: T-Shaped Lower Motor Carriage (full-width front motor bay + narrow rear spine that swings 0°-75° inside towers!)."""
    bay_x0 = -4.0   # Front motor bay (X = -4..+66) sits cleanly IN FRONT of base towers (max X = -6)
    bay_l = DECK_X_MAX - bay_x0
    bay_cx = (bay_x0 + DECK_X_MAX) / 2.0
    spine_l = bay_x0 - DECK_X_MIN
    spine_cx = (DECK_X_MIN + bay_x0) / 2.0
    spine_w = PIVOT_INNER_SPAN - 3.0  # 61.0 mm (1.5 mm clearance per side inside base towers!)

    with BuildPart() as bp:
        # 1. T-shaped lower plate: wide front motor bay + narrow rear spine (overlap 2mm at junction for watertight fusion)
        with Locations((bay_cx, 0.0, PLATE_THICK / 2.0)):
            Box(bay_l, DECK_W, PLATE_THICK)
        with Locations((spine_cx + 1.0, 0.0, PLATE_THICK / 2.0)):
            Box(spine_l + 2.0, spine_w, PLATE_THICK)

        # 2. Outer side walls on front motor bay + side walls on rear spine (Z = PLATE_THICK .. COVER_Z0)
        for side in (-1, 1):
            with Locations((bay_cx, side * (DECK_W / 2.0 - SIDE_WALL_T / 2.0), PLATE_THICK + CHAMBER_H / 2.0)):
                Box(bay_l, SIDE_WALL_T, CHAMBER_H)
            # Rear bulkhead closing the front bay at X = bay_x0 (between spine_w/2 and DECK_W/2)
            flange_w = (DECK_W - spine_w) / 2.0
            with Locations((bay_x0 + SIDE_WALL_T / 2.0, side * (spine_w / 2.0 + flange_w / 2.0), PLATE_THICK + CHAMBER_H / 2.0)):
                Box(SIDE_WALL_T, flange_w, CHAMBER_H)
            # M3 mounting bosses in front bay corners
            for bx in (bay_x0 + 10.0, DECK_X_MAX - 10.0):
                with Locations((bx, side * (DECK_W / 2.0 - SIDE_WALL_T - 3.5), PLATE_THICK + CHAMBER_H / 2.0)):
                    Box(12.0, 7.0, CHAMBER_H)
            # Narrow rear spine walls (also act as M3 mounting rails for the rear Wing-Deck Cover)
            with Locations((spine_cx, side * (spine_w / 2.0 - 4.0), PLATE_THICK + CHAMBER_H / 2.0)):
                Box(spine_l, 8.0, CHAMBER_H)

        # 3. Internal keel-channel guide rails on rear spine (aft of wheels)
        rail_x1 = WHEEL_X - WHEEL_OD / 2.0 - 5.0
        rail_len = rail_x1 - (DECK_X_MIN + 4.0)
        rail_cx = (DECK_X_MIN + 4.0 + rail_x1) / 2.0
        for side in (-1, 1):
            with Locations((rail_cx, side * (KEEL_SLOT_W / 2.0 + 4.0), PLATE_THICK + CHAMBER_H / 2.0)):
                Box(rail_len, 8.0, CHAMBER_H)

        # 4. Twin Pivot Clevis Ears underneath rear spine + deep lower U-arch tie-bar (53mm keel clearance!)
        ear_w = 26.0
        for side in (-1, 1):
            ey = side * (spine_w / 2.0 - PIVOT_EAR_THICK / 2.0)  # Flush with spine outer edge (27.0 mm)
            with Locations((PIVOT_X, ey, -PIVOT_DROP_Z / 2.0)):
                Box(ear_w, PIVOT_EAR_THICK, PIVOT_DROP_Z)
            with Locations((PIVOT_X, ey, -PIVOT_DROP_Z)):
                with Locations(Rot(90, 0, 0)):
                    Cylinder(radius=ear_w / 2.0, height=PIVOT_EAR_THICK)
        # Deep U-arch tie-bar below pivot bore
        with Locations((PIVOT_X, 0.0, -PIVOT_DROP_Z - 6.0)):
            Box(16.0, spine_w, 8.0)

        # Full-length 6.5mm pass-through keel slot in the lower plate (lets deep 21–45mm keels drop cleanly!)
        with Locations((DECK_CX, 0.0, PLATE_THICK / 2.0)):
            Box(DECK_L + 4.0, KEEL_SLOT_W, PLATE_THICK + 2.0, mode=Mode.SUBTRACT)

        # 5. Rear Angle-Lock Arm on +Y side (aligned with +Y pivot ear at Y = +27.0 mm)
        lock_y = spine_w / 2.0 - PIVOT_EAR_THICK / 2.0
        with Locations((PIVOT_X - ARC_R / 2.0, lock_y, -PIVOT_DROP_Z)):
            Box(ARC_R, LOCK_ARM_THICK, 16.0)
        with Locations((PIVOT_X - ARC_R, lock_y, -PIVOT_DROP_Z / 2.0)):
            Box(18.0, LOCK_ARM_THICK, PIVOT_DROP_Z)
        with Locations((PIVOT_X - ARC_R, lock_y, -PIVOT_DROP_Z)):
            with Locations(Rot(90, 0, 0)):
                Cylinder(radius=10.0, height=LOCK_ARM_THICK)
        with Locations((PIVOT_X - ARC_R, lock_y, -PIVOT_DROP_Z)):
            with Locations(Rot(90, 0, 0)):
                Cylinder(radius=PIVOT_BOLT_D / 2.0, height=LOCK_ARM_THICK + 4.0, mode=Mode.SUBTRACT)

        # Cut M6 Pivot bores AFTER fusing lock arm
        for side in (-1, 1):
            ey = side * (spine_w / 2.0 - PIVOT_EAR_THICK / 2.0)
            with Locations((PIVOT_X, ey, -PIVOT_DROP_Z)):
                with Locations(Rot(90, 0, 0)):
                    Cylinder(radius=PIVOT_BOLT_D / 2.0, height=PIVOT_EAR_THICK + 4.0, mode=Mode.SUBTRACT)

        # 6. M3 pilot holes for bolting down the Wing-Deck Cover (4 in front bay + 2 in rear spine)
        for side in (-1, 1):
            for bx in (bay_x0 + 10.0, DECK_X_MAX - 10.0):
                with Locations((bx, side * (DECK_W / 2.0 - SIDE_WALL_T - 3.5), COVER_Z0 - 6.0)):
                    Cylinder(radius=1.6, height=12.0, mode=Mode.SUBTRACT)
            with Locations((DECK_X_MIN + 10.0, side * (spine_w / 2.0 - 4.0), COVER_Z0 - 6.0)):
                Cylinder(radius=1.6, height=12.0, mode=Mode.SUBTRACT)

        # 7. Slotted Motor Shaft Bosses & Dual 540 (M3@25mm) / 775 (M4@29mm) Mounting Slots (clean native SlotOverall)
        with BuildSketch(Plane.XY) as mslot_sk:
            for side in (-1, 1):
                cy = side * WHEEL_CENTER_Y
                with Locations((WHEEL_X, cy)):
                    SlotOverall(width=MOTOR_BOSS_D + GAP_SLOT_HALF * 2.0, height=MOTOR_BOSS_D, rotation=90)
                for sx in (-BCD_540 / 2.0, BCD_540 / 2.0):
                    with Locations((WHEEL_X + sx, cy)):
                        SlotOverall(width=3.4 + GAP_SLOT_HALF * 2.0, height=3.4, rotation=90)
                for ang in (45.0, 225.0):
                    rad = math.radians(ang)
                    hx = WHEEL_X + (BCD_775 / 2.0) * math.cos(rad)
                    hy = cy + (BCD_775 / 2.0) * math.sin(rad)
                    with Locations((hx, hy)):
                        SlotOverall(width=4.4 + GAP_SLOT_HALF * 2.0, height=4.4, rotation=90)
        extrude(amount=PLATE_THICK + 2.0, both=True, mode=Mode.SUBTRACT)

    solid = bp.part
    solid.label = "Motor_Carriage"
    solid.color = Color(0.95, 0.42, 0.16)  # PaperPlaneBench Orange
    return solid


def build_wing_deck_cover() -> Solid:
    """Build Part 2: Removable T-Shaped Slotted Top Wing-Deck Covers (wings glide on top; ONLY keel drops through!)."""
    bay_x0 = -4.0
    bay_l = DECK_X_MAX - bay_x0
    bay_cx = (bay_x0 + DECK_X_MAX) / 2.0
    spine_l = bay_x0 - DECK_X_MIN
    spine_cx = (DECK_X_MIN + bay_x0) / 2.0
    spine_w = PIVOT_INNER_SPAN - 3.0

    with BuildPart() as bp:
        # 1. T-shaped flat top launch table (Z = COVER_Z0 .. COVER_Z0 + COVER_THICK)
        with Locations((bay_cx, 0.0, COVER_Z0 + COVER_THICK / 2.0)):
            Box(bay_l, DECK_W, COVER_THICK)
        with Locations((spine_cx, 0.0, COVER_Z0 + COVER_THICK / 2.0)):
            Box(spine_l, spine_w, COVER_THICK)

        # 2. Central 6.5mm Keel Slot running full length (with flared 45° rear funnel)
        with Locations((DECK_CX, 0.0, COVER_Z0 + COVER_THICK / 2.0)):
            Box(DECK_L + 4.0, KEEL_SLOT_W, COVER_THICK + 2.0, mode=Mode.SUBTRACT)
        with Locations((DECK_X_MIN, 0.0, COVER_Z0 + COVER_THICK / 2.0)):
            with Locations(Rot(0, 0, 45)):
                Box(16.0, 16.0, COVER_THICK + 2.0, mode=Mode.SUBTRACT)

        # 3. Six M3 clearance holes aligned with Motor_Carriage bosses
        for side in (-1, 1):
            for bx in (bay_x0 + 10.0, DECK_X_MAX - 10.0):
                with Locations((bx, side * (DECK_W / 2.0 - SIDE_WALL_T - 3.5), COVER_Z0 + COVER_THICK / 2.0)):
                    Cylinder(radius=1.7, height=COVER_THICK + 2.0, mode=Mode.SUBTRACT)
            with Locations((DECK_X_MIN + 10.0, side * (spine_w / 2.0 - 4.0), COVER_Z0 + COVER_THICK / 2.0)):
                Cylinder(radius=1.7, height=COVER_THICK + 2.0, mode=Mode.SUBTRACT)

    solids = bp.part.solids()
    for s in solids:
        s.label = "Wing_Deck_Left" if s.center().Y < 0 else "Wing_Deck_Right"
        s.color = Color(0.96, 0.56, 0.24)
    return Compound(label="Wing_Deck_Covers", children=solids)


def build_base_stand() -> Solid:
    """Build Part 3: Wide tabletop / 1/4"-20 tripod Base Stand with integrated 0°–75° pitch quadrant."""
    with BuildPart() as bp:
        base_cx = -25.0
        with Locations((base_cx, 0.0, BASE_THICK / 2.0)):
            Box(BASE_L, BASE_W, BASE_THICK)

        for side in (-1, 1):
            ty = side * TOWER_Y
            with BuildSketch(Plane.XZ.offset(-ty)) as tsk:
                with BuildLine():
                    if side == 1:
                        p0 = (PIVOT_X - ARC_R - 24.0, BASE_THICK)
                        p1 = (PIVOT_X + 16.0, BASE_THICK)
                        p2 = (PIVOT_X + 16.0, PIVOT_WORLD_Z)
                        p3 = (PIVOT_X - 16.0, PIVOT_WORLD_Z)
                        p4 = (PIVOT_X - ARC_R - 24.0, PIVOT_WORLD_Z + 12.0)
                        Polyline(p0, p1, p2, p3, p4, close=True)
                    else:
                        p0 = (PIVOT_X - 48.0, BASE_THICK)
                        p1 = (PIVOT_X + 16.0, BASE_THICK)
                        p2 = (PIVOT_X + 16.0, PIVOT_WORLD_Z)
                        p3 = (PIVOT_X - 16.0, PIVOT_WORLD_Z)
                        Polyline(p0, p1, p2, p3, close=True)
                make_face()
            extrude(amount=TOWER_THICK / 2.0, both=True)

            with Locations((PIVOT_X, ty, PIVOT_WORLD_Z)):
                with Locations(Rot(90, 0, 0)):
                    Cylinder(radius=16.0, height=TOWER_THICK)

            with BuildSketch(Plane.YZ.offset(PIVOT_X)) as gsk:
                with BuildLine():
                    y_in = side * (TOWER_Y + TOWER_THICK / 2.0)
                    y_out = side * (BASE_W / 2.0 - 6.0)
                    Polyline((y_in, BASE_THICK), (y_out, BASE_THICK), (y_in, BASE_THICK + 52.0), close=True)
                make_face()
            extrude(amount=4.0, both=True)

            with Locations((PIVOT_X, ty, PIVOT_WORLD_Z)):
                with Locations(Rot(90, 0, 0)):
                    Cylinder(radius=PIVOT_BOLT_D / 2.0, height=TOWER_THICK + 6.0, mode=Mode.SUBTRACT)

        # Curved 0°–75° M6 pitch-lock slot on +Y tower
        with BuildSketch(Plane.XZ.offset(-TOWER_Y)) as slot_sk:
            with BuildLine():
                sr_in = ARC_R - PIVOT_BOLT_D / 2.0
                sr_out = ARC_R + PIVOT_BOLT_D / 2.0
                sa0 = math.radians(178.0)
                sa1 = math.radians(180.0 + ARC_ANGLE_MAX + 2.0)
                sm = (sa0 + sa1) / 2.0
                sp_in0 = (PIVOT_X + sr_in * math.cos(sa0), PIVOT_WORLD_Z + sr_in * math.sin(sa0))
                sp_out0 = (PIVOT_X + sr_out * math.cos(sa0), PIVOT_WORLD_Z + sr_out * math.sin(sa0))
                sp_out1 = (PIVOT_X + sr_out * math.cos(sa1), PIVOT_WORLD_Z + sr_out * math.sin(sa1))
                sp_in1 = (PIVOT_X + sr_in * math.cos(sa1), PIVOT_WORLD_Z + sr_in * math.sin(sa1))
                sp_om = (PIVOT_X + sr_out * math.cos(sm), PIVOT_WORLD_Z + sr_out * math.sin(sm))
                sp_im = (PIVOT_X + sr_in * math.cos(sm), PIVOT_WORLD_Z + sr_in * math.sin(sm))
                Line(sp_in0, sp_out0)
                ThreePointArc(sp_out0, sp_om, sp_out1)
                Line(sp_out1, sp_in1)
                ThreePointArc(sp_in1, sp_im, sp_in0)
            make_face()
        extrude(amount=TOWER_THICK + 4.0, both=True, mode=Mode.SUBTRACT)

        # Engraved angle tick notches & readable numbers along outer face of +Y tower (0°, 6°, 12°, 38°, 73°)
        outer_y = TOWER_Y + TOWER_THICK / 2.0
        for deg in (0, 6, 12, 38, 73):
            rad = math.radians(180.0 + deg)
            tx = PIVOT_X + (ARC_R + 7.2) * math.cos(rad)
            tz = PIVOT_WORLD_Z + (ARC_R + 7.2) * math.sin(rad)
            with Locations((tx, outer_y, tz)):
                with Locations(Rot(0, -deg, 0)):
                    Box(5.0, 1.8, 1.4, mode=Mode.SUBTRACT)
            # Crisp 5.8mm engraved degree label just outside each tick mark (Plane facing +Y so text reads left-to-right!)
            lx = PIVOT_X + (ARC_R + 15.5) * math.cos(rad)
            lz = PIVOT_WORLD_Z + (ARC_R + 15.5) * math.sin(rad)
            if deg == 0:
                lz += 2.2
            elif deg == 6:
                lz -= 2.2
            outer_plane = Plane(origin=(0.0, outer_y + 0.2, 0.0), x_dir=(-1.0, 0.0, 0.0), z_dir=(0.0, 1.0, 0.0))
            with BuildSketch(outer_plane) as txt_sk:
                with Locations((-lx, lz)):
                    Text(f"{deg}", font_size=5.8, font_style=FontStyle.BOLD, align=(Align.CENTER, Align.CENTER))
            extrude(amount=-1.2, mode=Mode.SUBTRACT)

        with Locations((PIVOT_X - 38.0, 0.0, BASE_THICK + 10.0)):
            Box(12.0, PIVOT_INNER_SPAN + TOWER_THICK, 20.0)

        for sx in (-1, 1):
            for sy in (-1, 1):
                with Locations((base_cx + sx * (BASE_L / 2.0 - 12.0), sy * (BASE_W / 2.0 - 12.0), BASE_THICK / 2.0)):
                    Cylinder(radius=2.7, height=BASE_THICK + 2.0, mode=Mode.SUBTRACT)
        with Locations((base_cx, 0.0, BASE_THICK / 2.0)):
            Cylinder(radius=3.4, height=BASE_THICK + 2.0, mode=Mode.SUBTRACT)
        with BuildSketch(Plane.XY.offset(BASE_THICK)) as hex_sk:
            with Locations((base_cx, 0.0)):
                RegularPolygon(radius=11.4 / math.sqrt(3), side_count=6)
        extrude(amount=-4.5, mode=Mode.SUBTRACT)

    solid = bp.part
    solid.label = "Base_Stand"
    solid.color = Color(0.18, 0.22, 0.28)
    return solid


def build_reference_motor(label: str) -> Solid:
    """Single-solid reference RS-540 brushed DC motor (shaft stops safely below Wing Deck Cover!)."""
    with BuildPart() as bp:
        with Locations((0, 0, -MOTOR_LEN / 2.0)):
            Cylinder(radius=MOTOR_OD / 2.0, height=MOTOR_LEN)
        with Locations((0, 0, 2.0)):
            Cylinder(radius=6.2, height=4.0)
        shaft_top = PLATE_THICK + WHEEL_BOT_CLEAR + WHEEL_W  # 20.0 mm (2.0 mm clear below Wing Deck Cover!)
        with Locations((0, 0, shaft_top / 2.0)):
            Cylinder(radius=MOTOR_SHAFT_D / 2.0, height=shaft_top)
    s = bp.part
    s.label = label
    s.color = Color(0.72, 0.75, 0.78)
    return s


def build_reference_wheel(label: str) -> Solid:
    """Reference 55mm OD × 12mm EVA foam flywheel spinning inside the under-deck chamber."""
    with BuildPart() as bp:
        Cylinder(radius=WHEEL_OD / 2.0, height=WHEEL_W)
        Cylinder(radius=MOTOR_SHAFT_D / 2.0, height=WHEEL_W + 2.0, mode=Mode.SUBTRACT)
    s = bp.part
    s.label = label
    s.color = Color(0.15, 0.52, 0.92)
    return s


def build_reference_bolt(label: str, shank_len: float, head_y: float) -> Solid:
    """Reference M6 socket-head bolt along Y axis with head seated flush at y = head_y."""
    with BuildPart() as bp:
        with Locations((0, head_y - shank_len / 2.0, 0)):
            with Locations(Rot(90, 0, 0)):
                Cylinder(radius=2.95, height=shank_len)
        with Locations((0, head_y + 3.0, 0)):
            with Locations(Rot(90, 0, 0)):
                Cylinder(radius=5.2, height=6.0)
    s = bp.part
    s.label = label
    s.color = Color(0.35, 0.38, 0.42)
    return s


def build_bolt6_fitcheck(json_path: str) -> Compound:
    """Position real folded Bolt 6 with WINGS flat ON TOP of the slotted Wing Deck and ONLY KEEL in the wheels!"""
    data = json.loads(open(json_path, encoding="utf-8").read())
    # In airframe.js, +Z is down; flip Z -> -Z so keel hangs down and wings are on top.
    # Because Bolt 6 has a tapered keel (24mm tail -> 0mm nose), its wing root is tilted ~4.6 deg in body frame;
    # pitch it level so the wing undersides rest flat on the Top Wing-Deck!
    wing_pts = [(p[0], p[1], -p[2]) for f in data["faces"] for p in f if abs(p[1]) > 15.0]
    nose_pt = max([(p[0], p[1], -p[2]) for f in data["faces"] for p in f], key=lambda q: q[0])
    tail_wing_pt = min(wing_pts, key=lambda q: q[0])
    # Angle of wing chord from tail to nose
    pitch_fix_rad = math.atan2(nose_pt[2] - tail_wing_pt[2], nose_pt[0] - tail_wing_pt[0])
    c_p, s_p = math.cos(-pitch_fix_rad), math.sin(-pitch_fix_rad)

    def xform(p):
        x0, y0, z0 = p[0], p[1], -p[2]
        return (x0 * c_p - z0 * s_p, y0, x0 * s_p + z0 * c_p)

    wing_z_level = min(xform(p)[2] for f in data["faces"] for p in f if abs(p[1]) > 15.0)
    wing_deck_top = COVER_Z0 + COVER_THICK  # 26.0 mm
    dz = (wing_deck_top + 0.8) - wing_z_level
    # Position Bolt 6 so its deep mid/rear keel is squarely between the two spinning blue wheels!
    dx = WHEEL_X + 35.0
    panels = []
    for poly in data["faces"]:
        pts3 = [Vector(xform(p)[0] + dx, xform(p)[1], xform(p)[2] + dz) for p in poly]
        for k in range(1, len(pts3) - 1):
            tri = [pts3[0], pts3[k], pts3[k + 1]]
            if (tri[1] - tri[0]).cross(tri[2] - tri[0]).length < 1e-4:
                continue
            face = Face(Wire.make_polygon(tri, close=True))
            panels.append(extrude(face, amount=0.4, dir=face.normal_at()))
    plane = Compound(label="Plane_Bolt6_FitCheck", children=panels)
    plane.color = Color(0.98, 0.98, 0.99)
    return plane


# ==============================================================================
# ASSEMBLE IN WORLD FRAME (Base at Z=0, Carriage pitched UP at DISPLAY_PITCH_DEG)
# ==============================================================================
base = build_base_stand()

pitch_loc = (
    Pos(PIVOT_X, 0.0, PIVOT_WORLD_Z)
    * Rot(0.0, -DISPLAY_PITCH_DEG, 0.0)
    * Pos(-PIVOT_X, 0.0, PIVOT_DROP_Z)
)

carriage_local = build_motor_carriage()
carriage = carriage_local.moved(pitch_loc)
carriage.label = "Motor_Carriage"
carriage.color = Color(0.95, 0.42, 0.16)

cover_local = build_wing_deck_cover()
cover = cover_local.moved(pitch_loc)

motor_l = build_reference_motor("Motor_Left_540").moved(pitch_loc * Pos(WHEEL_X, -WHEEL_CENTER_Y, 0.0))
motor_r = build_reference_motor("Motor_Right_540").moved(pitch_loc * Pos(WHEEL_X, WHEEL_CENTER_Y, 0.0))

wheel_z = PLATE_THICK + WHEEL_BOT_CLEAR + WHEEL_W / 2.0  # 14.0 mm (cleanly centered inside 6..22mm bay!)
wheel_l = build_reference_wheel("Wheel_Left_55mm").moved(pitch_loc * Pos(WHEEL_X, -WHEEL_CENTER_Y, wheel_z))
wheel_r = build_reference_wheel("Wheel_Right_55mm").moved(pitch_loc * Pos(WHEEL_X, WHEEL_CENTER_Y, wheel_z))

tower_outer_y = TOWER_Y + TOWER_THICK / 2.0
pivot_bolt = build_reference_bolt("Pivot_Bolt_M6", tower_outer_y * 2.0 + 4.0, tower_outer_y).moved(
    Pos(PIVOT_X, 0.0, PIVOT_WORLD_Z)
)

lock_rad = math.radians(180.0 + DISPLAY_PITCH_DEG)
lock_x = PIVOT_X + ARC_R * math.cos(lock_rad)
lock_z = PIVOT_WORLD_Z + ARC_R * math.sin(lock_rad)
lock_bolt = build_reference_bolt("Lock_Bolt_M6", TOWER_THICK + LOCK_ARM_THICK + 4.0, tower_outer_y).moved(
    Pos(lock_x, 0.0, lock_z)
)

# Assert physical B-Rep invariants & multi-pose pitch sweep (0°..73°) collision-free!
assert carriage.is_valid, "Motor_Carriage B-Rep invalid"
assert base.is_valid, "Base_Stand B-Rep invalid"
wheel_gap_actual = wheel_r.bounding_box().min.Y - wheel_l.bounding_box().max.Y
assert abs(wheel_gap_actual - KEEL_GAP) < 0.05, f"Keel gap mismatch: {wheel_gap_actual:.3f}mm"

for test_deg in (0.0, 6.0, 12.0, 38.0, 73.0):
    t_loc = Pos(PIVOT_X, 0.0, PIVOT_WORLD_Z) * Rot(0.0, -test_deg, 0.0) * Pos(-PIVOT_X, 0.0, PIVOT_DROP_Z)
    c_pose = carriage_local.moved(t_loc)
    inter = base.intersect(c_pose)
    inter_vol = sum(s.volume for s in inter.solids()) if inter else 0.0
    assert inter_vol < 1.0, f"Base/Carriage collision at {test_deg} deg: {inter_vol:.2f} mm^3"
    assert c_pose.bounding_box().min.Z > BASE_THICK + 2.0, f"Carriage hits base plate at {test_deg} deg"

# Build bolt-on sloped Control Console + reference QWORK PWM & KCD1 switch
console, console_face_plane = build_control_console()
pwm_ref, led_ref, sw_ref = build_reference_electronics(console_face_plane)

# Export print-ready STLs seated flat at Z = 0.0!
out_dir = os.path.dirname(os.path.abspath(__file__))
# 1. Base_Stand: already flat on Z = 0.0
export_stl(base, os.path.join(out_dir, "base_stand.stl"))
# 2. Wing_Deck_Cover: drop from Z = COVER_Z0 down to Z = 0.0
cover_print = cover_local.moved(Pos(0.0, 0.0, -COVER_Z0))
export_stl(cover_print, os.path.join(out_dir, "wing_deck_cover.stl"))
# 3. Motor_Carriage: seat lowest point cleanly at Z = 0.0
carriage_print = carriage_local.moved(Pos(0.0, 0.0, -carriage_local.bounding_box().min.Z))
export_stl(carriage_print, os.path.join(out_dir, "motor_carriage.stl"))
export_stl(carriage_print, os.path.join(out_dir, "launcher_deck.stl"))
# 4. Control_Console: already flat on Z = 0.0 (hollow open bottom, ZERO supports!)
export_stl(console, os.path.join(out_dir, "control_console.stl"))

children = [base, carriage, cover, motor_l, motor_r, wheel_l, wheel_r, pivot_bolt, lock_bolt, console, pwm_ref, led_ref, sw_ref]
bolt6_json = os.path.join(out_dir, "bolt6_mesh.json")
if os.path.exists(bolt6_json):
    bolt6 = build_bolt6_fitcheck(bolt6_json).moved(pitch_loc)
    children.append(bolt6)

result = Compound(
    label="PaperPlaneBench_Launcher_Rev2",
    children=children,
)
