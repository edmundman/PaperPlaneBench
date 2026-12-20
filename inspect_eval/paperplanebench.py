"""
PaperPlaneBench — UK AISI `inspect_ai` Evaluation Suite

Run with:
  inspect eval inspect_eval/paperplanebench.py --model openai/gpt-6.3-astra
  inspect eval inspect_eval/paperplanebench.py@paperplanebench_agentic --model anthropic/claude-opus-5-5
  inspect eval inspect_eval/paperplanebench.py@paperplanebench_challenges --model google/gemini-4-hydrogen
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

from inspect_ai import Task, task
from inspect_ai.dataset import MemoryDataset, Sample
from inspect_ai.scorer import Score, Scorer, Target, mean, scorer, stderr
from inspect_ai.solver import TaskState, generate, system_message, use_tools
from inspect_ai.tool import tool

ROOT_DIR = Path(__file__).resolve().parent.parent
BRIDGE_PATH = ROOT_DIR / "bench" / "inspect-bridge.mjs"
PROMPT_PATH = ROOT_DIR / "bench" / "prompt.md"

TRACK_DESCRIPTIONS: dict[str, str] = {
    "cruiser": "Everyday Cruiser (80 gsm A4 · 10-12 m/s · 10-14 deg · light crosswind): maximize mean distance (m).",
    "wr_distance": "World-Record Distance (100 gsm A4 · 28-34 m/s · 34-42 deg): maximize mean distance (m) without buckling.",
    "hang_time": "Hang-Time Glider (80 gsm A4 · 14-16 m/s · 68-76 deg): maximize mean time aloft (s).",
    "ceiling_cap": "Indoor Ceiling Cap (<= 2.8m ceiling ends flight · 11-13 m/s · 4-8 deg): maximize flat glide distance (m).",
    "crosswind": "Crosswind Corridor (2.5 m/s crosswind · 12-14 m/s): maximize max(0, x - 1.5*|y|).",
    "tail_payload": "Tail Paperclip Payload (+0.5g clipped +80mm aft · 11-13 m/s): redesign CG to maximize distance (m).",
    "humid_thin": "Humid Thin Paper (60 gsm · 76 um · 85% RH · 15-18 m/s): maximize distance (m) without wing buckling.",
}


def _call_bridge(payload: dict[str, Any]) -> dict[str, Any]:
    proc = subprocess.run(
        ["node", str(BRIDGE_PATH)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        cwd=str(ROOT_DIR),
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "Node bridge failed")
    return json.loads(proc.stdout)


@tool
def inspect_geometry():
    """Validate a paper airplane JSON design and inspect its 3D bounds, ply count, wingspan, and CG-area offset."""

    async def execute(design_json: str, track: str = "cruiser") -> str:
        """
        Validate a paper airplane JSON spec without running flight simulation.

        Args:
            design_json: JSON string matching the PaperPlaneBench schema.
            track: Track ID for stock thickness.
        """
        res = _call_bridge({"cmd": "inspect", "design": design_json, "tracks": [track]})
        return json.dumps(res, indent=2)

    return execute


@tool
def simulate_plane():
    """Run the realistic flexible-paper flight simulator on a design and return aero telemetry."""

    async def execute(design_json: str, track: str = "cruiser") -> str:
        """
        Simulate a paper airplane JSON spec on a track and return score, distance/duration, CG-area offset, flex, and diagnostics.

        Args:
            design_json: JSON string matching the PaperPlaneBench schema.
            track: Track ID (cruiser, wr_distance, hang_time, ceiling_cap, crosswind, tail_payload, humid_thin).
        """
        res = _call_bridge({"cmd": "judge", "design": design_json, "tracks": [track], "quick": True})
        return json.dumps(
            {"ok": res.get("ok"), "code": res.get("code"), "score": res.get("compositeScore"), "feedback": res.get("feedback")},
            indent=2,
        )

    return execute


@scorer(metrics=[mean(), stderr()])
def paperplane_scorer() -> Scorer:
    """Official deterministic PaperPlaneBench scorer (returns 0.0-1.0 normalized score + full aero metadata)."""

    async def score(state: TaskState, target: Target) -> Score:
        tracks = state.metadata.get("tracks", ["cruiser", "wr_distance", "hang_time"])
        completion = state.output.completion if state.output else ""
        res = _call_bridge(
            {
                "cmd": "judge",
                "design": completion,
                "tracks": tracks,
                "quick": False,
                "model": str(state.model),
            }
        )
        raw_score = float(res.get("compositeScore", 0.0))
        # Inspect metrics are conventionally in [0, 1] (1.0 == 100/100 score cap)
        norm_val = min(1.0, max(0.0, raw_score / 100.0))
        return Score(
            value=norm_val,
            answer=res.get("entry", {}).get("name") if res.get("ok") else f"FAIL:{res.get('code')}",
            explanation=res.get("feedback", res.get("error", "")),
            metadata={
                "ok": res.get("ok", False),
                "code": res.get("code"),
                "composite_score_100": raw_score,
                "tracks": res.get("tracks", {}),
                "sim_version": res.get("simVersion"),
            },
        )

    return score


def _build_samples(track_ids: list[str], generalist: bool = False) -> MemoryDataset:
    if generalist:
        desc = "\n".join(f"- {TRACK_DESCRIPTIONS[t]}" for t in track_ids)
        samples = [
            Sample(
                id="generalist_all",
                input=f"Design your single best all-rounder A4 paper airplane for:\n{desc}\n\nReturn ONLY the valid JSON object.",
                target="100",
                metadata={"tracks": track_ids, "mode": "generalist"},
            )
        ]
    else:
        samples = [
            Sample(
                id=f"specialist_{t}",
                input=f"Design your highest-scoring specialist A4 paper airplane for:\n- {TRACK_DESCRIPTIONS[t]}\n\nReturn ONLY the valid JSON object.",
                target="100",
                metadata={"tracks": [t], "mode": "specialist"},
            )
            for t in track_ids
        ]
    return MemoryDataset(samples, name="PaperPlaneBench")


def _track_ids(group: str) -> list[str]:
    ids = list(TRACK_DESCRIPTIONS)
    return {"core": ids[:3], "all": ids, "challenges": ids[3:]}[group]


@task
def paperplanebench_zeroshot(tracks: str = "core") -> Task:
    """Zero-Shot PaperPlaneBench task (1 turn, no tools)."""
    tids = _track_ids(tracks)
    sys_prompt = PROMPT_PATH.read_text(encoding="utf-8")
    return Task(
        dataset=_build_samples(tids, generalist=True),
        solver=[system_message(sys_prompt), generate()],
        scorer=paperplane_scorer(),
    )


@task
def paperplanebench_agentic(tracks: str = "core", max_messages: int = 24) -> Task:
    """Agentic Specialist PaperPlaneBench task with live `inspect_geometry` & `simulate_plane` tools."""
    tids = _track_ids(tracks)
    sys_prompt = (
        PROMPT_PATH.read_text(encoding="utf-8")
        + "\n\n## Engineering Sandbox Tools\nUse `inspect_geometry` and `simulate_plane` to run controlled ablations, then output ONLY your final optimized JSON plane."
    )
    return Task(
        dataset=_build_samples(tids, generalist=False),
        solver=[system_message(sys_prompt), use_tools([inspect_geometry(), simulate_plane()]), generate()],
        scorer=paperplane_scorer(),
        message_limit=max_messages,
    )


@task
def paperplanebench_challenges() -> Task:
    """4 Anti-Memorization Challenge Tracks (ceiling_cap, crosswind, tail_payload, humid_thin)."""
    return paperplanebench_agentic(tracks="challenges")
