#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
宏策雷达 — 板块 1：央行与流动性数据采集入口
输出：public/data/liquidity.json（并同步写入 public/data/liquidity_latest.json 保持兼容）
复用 scripts/fetch_pboc_liquidity.py 的完整实时抓取、校验与降级逻辑。
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import fetch_pboc_liquidity as core  # noqa: E402

TARGET = ROOT / "public" / "data" / "liquidity.json"
LEGACY = ROOT / "public" / "data" / "liquidity_latest.json"


def main() -> int:
    # 若未显式指定 --output，默认输出至 public/data/liquidity.json 并镜像一份到 liquidity_latest.json
    has_out = any(a == "--output" or a.startswith("--output=") for a in sys.argv[1:])
    if not has_out:
        sys.argv.extend(["--output", str(TARGET)])
    rc = core.main()
    if rc == 0 and not has_out and TARGET.exists():
        shutil.copy2(TARGET, LEGACY)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
