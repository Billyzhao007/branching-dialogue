"""branching-dialogue smoke：核对核心 claim 落盘文件存在且 ok。"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "claims" / "smoke_branching_dialogue.json"

REQUIRED = [
    ROOT / "results" / "claims" / "diagnose_synthetic_gt.json",
    ROOT / "results" / "claims" / "merge_synthetic_coverage.json",
]


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    missing = [str(p.relative_to(ROOT)) for p in REQUIRED if not p.exists()]
    oks: dict[str, bool] = {}
    for p in REQUIRED:
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8"))
            oks[str(p.relative_to(ROOT))] = bool(data.get("ok", False))

    payload = {
        "claim_id": "smoke.branching_dialogue.claims",
        "claim": "Diagnose + merge synthetic claim JSON files exist and report ok=true.",
        "command": "npm run eval:all && uv run python scripts/smoke_repro.py",
        "result_path": str(OUT.relative_to(ROOT)),
        "ok": not missing and all(oks.values()),
        "missing": missing,
        "claim_ok": oks,
        "generated_at": datetime.now(UTC).isoformat(),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ok={payload['ok']}")
    if not payload["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
