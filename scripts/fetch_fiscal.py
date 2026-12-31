#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
宏策雷达 — 板块 2：全国与地方财政数据采集入口
输出：public/data/fiscal.json（并同步写入 public/data/fiscal_latest.json 保持兼容）
复用 scripts/fetch_fiscal_data.py 的财政部月报解析、akshare 备援与 data/provincial_overrides.csv 覆盖逻辑。
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import fetch_fiscal_data as core  # noqa: E402

TARGET = ROOT / "public" / "data" / "fiscal.json"
LEGACY = ROOT / "public" / "data" / "fiscal_latest.json"


def main() -> int:
    has_out = any(a == "--output" or a.startswith("--output=") for a in sys.argv[1:])
    if not has_out:
        sys.argv.extend(["--output", str(TARGET)])
    rc = core.main()
    if rc == 0 and not has_out and TARGET.exists():
        shutil.copy2(TARGET, LEGACY)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
