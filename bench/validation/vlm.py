"""Independent check of the simulator's static aerodynamics.

Reads planes.json from bench/validation/export.mjs (our rigid static CL, CD, Cm and each plane's
wing geometry), builds the same planform in AeroSandbox's vortex-lattice method, and compares:
  - lift slope and zero-angle lift (VLM potential flow),
  - neutral point / static margin (dCm/dCL about the same CG),
  - a sharp-edged flat-plate reference for lift and drag at higher angles:
      CL = Kp sin(a) cos^2(a) + Kv cos(a) sin^2(a)   (Polhamus form, Kp from VLM)
      CD = CD0 + CL tan(a)                            (no leading-edge suction on sharp plates)
    with Kv bracketed between 0 (Traub 2023 / Purvis: little steady LEV lift on unswept plates)
    and pi (slender-delta leading-edge suction analogy).
Usage: bench/validation/.venv/bin/python bench/validation/vlm.py planes.json [out.json]
"""
import json
import sys

import aerosandbox as asb
import numpy as np

SPEED = 10.0


def planform(tris, stations=24):
    """Right-half planform of the wing faces in AeroSandbox axes (x aft, y right, z up).

    Each station gets the wing's local incidence (a straight-line fit of height against x), so the
    zero-lift angle matches the folded geometry. Slivers inside the keel fold are dropped and the
    root chord is carried in to the centreline, since the fuselage carries lift between the wings.
    """
    tris = [np.array(t) for t in tris]
    ys = np.concatenate([t[:, 1] for t in tris])
    y0, y1 = max(0.0, ys.min()), ys.max()
    found = []
    for y in np.linspace(y0 + 1e-4, y1 - 1e-4, stations):
        pts = []
        for t in tris:
            for i in range(3):
                a, b = t[i], t[(i + 1) % 3]
                if (a[1] - y) * (b[1] - y) <= 0 and a[1] != b[1]:
                    pts.append(a + (y - a[1]) / (b[1] - a[1]) * (b - a))
        if len(pts) < 2:
            continue
        pts = np.array(pts)
        le, te = pts[:, 0].max(), pts[:, 0].min()
        if le - te < 1e-3:
            continue
        slope = np.polyfit(pts[:, 0], pts[:, 2], 1)[0] if np.ptp(pts[:, 0]) > 1e-3 else 0.0
        incidence = float(np.degrees(np.arctan(-slope)))  # body z is down: leading edge higher is nose-up
        z_le = float(np.polyval(np.polyfit(pts[:, 0], pts[:, 2], 1), le)) if np.ptp(pts[:, 0]) > 1e-3 else float(pts[:, 2].mean())
        found.append((y, le, le - te, z_le, incidence))
    biggest = max(c for _, _, c, _, _ in found)
    while found and found[0][2] < 0.5 * biggest and len(found) > 3:
        found.pop(0)  # keel-fold slivers at the root
    while len(found) > 3 and found[-1][2] < 0.08 * biggest:
        found.pop()  # degenerate tip panels (a pointed tip loses under 1% of the area)
    y, le, chord, z, inc = found[0]
    found.insert(0, (0.0, le, chord, z, inc))
    # AeroSandbox's section twist goes singular on these folded planforms, so the wing is built flat
    # and its area-weighted incidence is applied as an angle-of-attack offset instead.
    weights = np.array([c for _, _, c, _, _ in found]) * np.gradient([y for y, *_ in found])
    incidence = float(np.average([i for *_, i in found], weights=weights))
    spread = float(np.ptp([i for *_, i in found]))
    xsecs = [asb.WingXSec(xyz_le=[-le, y, -z], chord=chord, airfoil=asb.Airfoil("naca0001")) for y, le, chord, z, _ in found]
    return xsecs, incidence, spread


def vlm_polar(plane, alphas):
    right = [t for t in plane["geometry"]["wing"] if np.mean([p[1] for p in t]) > 0]
    xsecs, incidence, spread = planform(right)
    wing = asb.Wing(name="wing", symmetric=True, xsecs=xsecs)
    ours = plane["ours"]
    airplane = asb.Airplane(wings=[wing], xyz_ref=[0, 0, 0], s_ref=ours["area"], c_ref=ours["cbar"], b_ref=ours["span"])
    rows = []
    for a in alphas:
        r = asb.VortexLatticeMethod(airplane=airplane, op_point=asb.OperatingPoint(velocity=SPEED, alpha=a + incidence),
                                    spanwise_resolution=6, chordwise_resolution=8).run()
        rows.append({"alpha": a, "CL": float(r["CL"]), "CDi": float(r["CD"]), "Cm": float(r["Cm"])})
    return rows, wing.area() * 1.0, wing.span(), incidence, spread


def slope(rows, key, a0=0, a1=4):
    p = {r["alpha"]: r[key] for r in rows}
    return (p[a1] - p[a0]) / np.radians(a1 - a0)


def main():
    planes = json.load(open(sys.argv[1]))
    report = []
    for plane in planes:
        ours = plane["ours"]["rows"]
        alphas = [r["alpha"] for r in ours]
        vlm, wing_area, span, incidence, spread = vlm_polar(plane, alphas)
        kp = slope(vlm, "CL")
        cd0 = min(r["CD"] for r in ours)  # our friction floor, shared by the reference
        ref = []
        for a in alphas:
            t = np.radians(a + incidence)
            cl_lo = kp * np.sin(t) * np.cos(t) ** 2
            cl_hi = cl_lo + np.pi * np.cos(t) * np.sin(t) ** 2 * np.sign(t)
            ref.append({"alpha": a, "CL_lo": cl_lo, "CL_hi": cl_hi,
                        "CD_lo": cd0 + cl_lo * np.tan(t), "CD_hi": cd0 + cl_hi * np.tan(t)})
        row = {
            "id": plane["id"], "incidence": incidence, "incidence_spread": spread, "ar_ours": plane["ours"]["ar"], "ar_wing": span ** 2 / wing_area,
            "wing_area_frac": wing_area / plane["ours"]["area"],
            "CLa_ours": slope(ours, "CL"), "CLa_vlm": kp,
            "CL0_ours": next(r["CL"] for r in ours if r["alpha"] == 0), "CL0_vlm": next(r["CL"] for r in vlm if r["alpha"] == 0),
            "SM_ours": -slope(ours, "Cm") / slope(ours, "CL"), "SM_vlm": -slope(vlm, "Cm") / kp,
            "LDmax_ours": max(r["CL"] / r["CD"] for r in ours),
            "LDmax_ref": [max(r["CL_lo"] / r["CD_lo"] for r in ref), max(r["CL_hi"] / r["CD_hi"] for r in ref)],
            "ours": ours, "vlm": vlm, "ref": ref,
        }
        report.append(row)
        print(f"{row['id'][:28]:28s} incidence {incidence:+.1f} (spread {spread:.1f}) AR ours {row['ar_ours']:.2f} wing {row['ar_wing']:.2f} | CLa ours {row['CLa_ours']:.2f} vlm {kp:.2f} /rad"
              f" | CL0 ours {row['CL0_ours']:+.3f} vlm {row['CL0_vlm']:+.3f} | static margin (x cbar) ours {row['SM_ours']:+.3f} vlm {row['SM_vlm']:+.3f}")
        print(f"   max L/D ours {row['LDmax_ours']:.2f}  flat-plate reference {row['LDmax_ref'][0]:.2f}..{row['LDmax_ref'][1]:.2f}")
        for o, r in zip(ours, ref):
            if o["alpha"] in (4, 8, 12, 20, 30):
                print(f"   a={o['alpha']:>2}  CL ours {o['CL']:.3f} ref {r['CL_lo']:.3f}..{r['CL_hi']:.3f}   L/D ours {o['CL']/o['CD']:5.2f} ref {r['CL_lo']/r['CD_lo']:5.2f}..{r['CL_hi']/r['CD_hi']:5.2f}")
    if len(sys.argv) > 2:
        json.dump(report, open(sys.argv[2], "w"))


if __name__ == "__main__":
    main()
