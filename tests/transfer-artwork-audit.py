"""Offline Model Y Classic -> Model 3 Classic artwork regression check.

Run python tests/transfer-artwork-audit.py source.jpg target.png [--json].
Requires Pillow, numpy and opencv-python >= 4.5 with SIFT. No network access.
Exit 0 means the four doors have supporting matches and no gross error was
detected, 1 means a regression, 2 means insufficient evidence or invalid input.
This is not a check of spelling, seam continuity, or final export format.
"""
import argparse
from collections import Counter
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


TEMPLATES = Path(__file__).resolve().parents[1] / "public" / "templates"
# Interior (x, y) landmarks on the two nose-up UV sheets. Look up connected
# components independently; their scan order differs even on the front doors.
PANELS = {
    "front_bumper": ((439, 71), (527, 95)),
    "left_fender": ((176, 226), (186, 326)),
    "right_fender": ((844, 225), (840, 324)),
    "left_rail": ((340, 156), (373, 658)),
    "right_rail": ((683, 156), (648, 664)),
    "hood": ((502, 258), (505, 270)),
    "left_front_door": ((115, 431), (143, 513)),
    "right_front_door": ((910, 391), (886, 522)),
    "left_mirror": ((262, 426), (278, 449)),
    "right_mirror": ((760, 426), (738, 447)),
    "left_rear_door": ((120, 623), (138, 681)),
    "right_rear_door": ((904, 624), (890, 679)),
    "left_quarter": ((185, 866), (171, 899)),
    "right_quarter": ((842, 865), (857, 897)),
    "rear_lid": ((512, 857), (511, 821)),
    "rear_bumper": ((356, 951), (378, 941)),
}


def template(model, column):
    with Image.open(TEMPLATES / f"{model}.png") as image:
        alpha = np.asarray(image.convert("RGBA"))[:, :, 3]
    if alpha.shape != (1024, 1024):
        raise ValueError(f"{model} template size changed")
    # Match the 4-neighbour and minimum area rules in src/parts.ts, but
    # exclude transparent gaps rather than extending labels into those gaps.
    n, islands, stats, _ = cv2.connectedComponentsWithStats(
        np.uint8(alpha >= 128), connectivity=4
    )
    valid = {i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 220}
    ids = [islands[y, x] for x, y in (p[column] for p in PANELS.values())]
    if len(valid) != len(ids) or set(ids) != valid:
        raise ValueError(f"{model} panel landmarks need recalibration")
    table = np.zeros(n, dtype=np.uint8)
    table[ids] = np.arange(1, len(ids) + 1)
    return table[islands]


def features(path, labels):
    with Image.open(path) as image:
        if image.width != image.height:
            raise ValueError("Expected a square UV sheet")
        rgba = np.asarray(image.convert("RGBA").resize((1024, 1024)))
    visible = (labels > 0) & (rgba[:, :, 3] >= 128)
    coverage = np.bincount(labels[visible], minlength=len(PANELS) + 1)[1:]
    coverage = coverage / np.bincount(labels.ravel())[1:]
    # Ignore high-contrast template contours and transparent RGB payloads.
    distance = cv2.distanceTransform(np.uint8(visible), cv2.DIST_L2, 5)
    gray = cv2.cvtColor(rgba, cv2.COLOR_RGBA2GRAY)
    gray[~visible] = 128
    points, descriptors = cv2.SIFT_create(contrastThreshold=0.025).detectAndCompute(
        gray, np.uint8(distance >= 4)
    )
    keep = [i for i, p in enumerate(points)
            if distance[int(p.pt[1]), int(p.pt[0])] > 0.9 * p.size]
    return ([points[i] for i in keep], descriptors[keep] if keep else None,
            dict(zip(PANELS, coverage.tolist())))


def matches(source, target):
    points, descriptors, _ = source
    others, candidates, _ = target
    if not points or len(others) < 2:
        return
    matcher = cv2.BFMatcher()
    reverse = matcher.match(candidates, descriptors)
    seen = set()
    for best, second in matcher.knnMatch(descriptors, candidates, k=2):
        # Reject ambiguous matches, one-way matches and rotated lookalikes.
        if (best.distance >= 0.8 * second.distance
                or reverse[best.trainIdx].trainIdx != best.queryIdx):
            continue
        a, b = points[best.queryIdx], others[best.trainIdx]
        if abs((a.angle - b.angle + 180) % 360 - 180) > 30:
            continue
        x, y = map(round, a.pt)
        cell = (x // 5, y // 5)
        if cell not in seen:
            seen.add(cell)
            yield x, y, *map(round, b.pt)


def audit(source_path, target_path):
    src, dst = template("modely", 0), template("model3", 1)
    source, target = features(source_path, src), features(target_path, dst)
    names = ["gap", *PANELS]
    votes = {name: Counter() for name in PANELS}
    stationary = 0
    doors = 0
    for x, y, u, v in matches(source, target):
        start, end = names[src[y, x]], names[dst[v, u]]
        if start.endswith("_door"):
            # On the Y the rocker stripe is part of the door image. The 3
            # moves it to the slim extension of the same-side quarter panel.
            if v < 810 and ((x < 60 and u < 70 and end == "left_quarter")
                            or (x > 964 and u > 960 and end == "right_quarter")):
                votes[start]["sill"] += 1
                continue
            doors += 1
            stationary += (x - u) ** 2 + (y - v) ** 2 <= 12 ** 2
        votes[start][end] += 1

    errors, uncertain = [], []
    rows = {}
    for name, counts in votes.items():
        expected = counts[name]
        wrong = {k: n for k, n in counts.items() if k not in (name, "sill")}
        rows[name] = dict(source_coverage=round(source[2][name], 4),
                          target_coverage=round(target[2][name], 4),
                          expected=expected, sill=counts["sill"], other=wrong)
        if source[2][name] < 0.90:
            uncertain.append(f"{name}: check source template or missing paint")
        if target[2][name] < 0.90:
            errors.append(f"{name}: low target alpha coverage")
        # Require several distinct cells and a substantial share of votes.
        for dest, count in wrong.items():
            if count >= 4 and count >= 0.20 * (count + expected):
                errors.append(f"{name} -> {dest}: {count} misplaced matches")
        if name.endswith("_door") and expected < 4:
            uncertain.append(f"{name}: too few matching features")
    if stationary >= 8 and stationary >= 0.60 * doors:
        errors.append("Door artwork largely unchanged in UV space; suspect a mask-only conversion")
    return dict(status="FAIL" if errors else "REVIEW" if uncertain else "OK",
                door_matches=doors, stationary_door_matches=stationary,
                panels=rows, errors=errors, review=uncertain)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    try:
        report = audit(args.source, args.target)
    except (OSError, ValueError, cv2.error) as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print("Panel                 Target alpha   Matched   Sill   Other matches")
        for name, row in report["panels"].items():
            print(f"{name:20} {row['target_coverage']:12.1%} {row['expected']:9}"
                  f" {row['sill']:6}   {row['other']}")
        print("Stationary door matches:", report["stationary_door_matches"], "/", report["door_matches"])
        print(report["status"], *report["errors"], *report["review"], sep="\n")
    return {"OK": 0, "FAIL": 1, "REVIEW": 2}[report["status"]]


if __name__ == "__main__":
    raise SystemExit(main())
