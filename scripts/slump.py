"""
하락기(2022년 7월~2023년 6월) 거래 분석.

그 기간의 국토부 실거래를 한 번만 받아 docs/data/slump_raw.json 에 보관하고(과거 자료라 바뀌지 않음),
매일 관심 단지별로 다음을 계산해 docs/data/slump.json 으로 저장한다.
  - 하락기 거래 건수와 세대당 회전율(거래 건수 ÷ 세대수)
  - 최근 12개월 거래 건수(비교용)
  - 주력 평형별 하락기 최저가·중앙값과 최근 12개월 중앙값
새 구(시군구)가 관심 단지에 추가되면 그 구의 하락기 자료만 추가로 받는다.
"""
import json, os, time, statistics, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "docs", "data")
RAW = os.path.join(DATA, "slump_raw.json")
OUT = os.path.join(DATA, "slump.json")
WINDOW = ["2022%02d" % m for m in range(7, 13)] + ["2023%02d" % m for m in range(1, 7)]
WINDOW_LABEL = "2022.07~2023.06"
KST = dt.timezone(dt.timedelta(hours=9))


def _load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def _save(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def _typ(area):
    """전용면적을 흔히 부르는 타입으로 묶는다(59.9 → 59, 84.9 → 84)."""
    return int(area)


def update_slump(complexes, fetch_month, build_matcher, key):
    raw = _load(RAW, {"done": {}, "rows": []})
    errors = []
    if key:
        for lawd in sorted({c["lawd"] for c in complexes}):
            done = set(raw["done"].get(lawd, []))
            for ym in WINDOW:
                if ym in done:
                    continue
                try:
                    rows = fetch_month(key, lawd, ym)
                except Exception as e:
                    errors.append(str(e)[:200])
                    continue
                for r in rows:          # 구 전체를 보관해 두면 나중에 같은 구의 단지를 추가해도 다시 받지 않아도 된다
                    raw["rows"].append([lawd, r["dong"], r["apt"], round(r["area"], 2), r["floor"], r["price"],
                                        f"{r['y']:04d}-{r['m']:02d}-{r['d']:02d}", 1 if r["cancel"] else 0])
                done.add(ym)
                raw["done"][lawd] = sorted(done)
                time.sleep(0.2)
        _save(RAW, raw)

    match, _ = build_matcher(complexes)
    win = {}
    for lawd, dong, apt, area, floor, price, date, cancel in raw["rows"]:
        if cancel:
            continue
        cx = match(lawd, dong, apt)
        if cx:
            win.setdefault(cx, []).append((area, price, date))

    trades = _load(os.path.join(DATA, "trades.json"), [])
    cutoff = (dt.datetime.now(KST).date() - dt.timedelta(days=365)).isoformat()
    recent = {}
    for t in trades:
        if t.get("complex") and not t.get("cancel") and t["date"] >= cutoff:
            recent.setdefault(t["complex"], []).append((t["area"], t["price"], t["date"]))

    out = []
    for c in complexes:
        n = c["name"]
        if not set(WINDOW) <= set(raw["done"].get(c["lawd"], [])):
            continue                     # 이 구의 하락기 자료를 아직 다 받지 못함
        w, r = win.get(n, []), recent.get(n, [])
        hh = c.get("households") or 0
        types = []
        cnt = {}
        for a, _, _ in w:
            cnt[_typ(a)] = cnt.get(_typ(a), 0) + 1
        for k in sorted(cnt, key=lambda k: -cnt[k])[:3]:
            wp = [p for a, p, _ in w if _typ(a) == k]
            rp = [p for a, p, _ in r if _typ(a) == k]
            low = min(w, key=lambda x: x[1] if _typ(x[0]) == k else 10**12)
            types.append({"area": k, "n": len(wp), "min": min(wp), "min_date": low[2],
                          "med": int(statistics.median(wp)),
                          "recent_med": int(statistics.median(rp)) if rp else None, "recent_n": len(rp)})
        out.append({"name": n, "region": c["region"], "dong": c["dong"], "households": hh,
                    "n": len(w), "turn": round(len(w) / hh * 100, 2) if hh else None,
                    "recent_n": len(r), "recent_turn": round(len(r) / hh * 100, 2) if hh else None,
                    "types": types})
    _save(OUT, {"window": WINDOW_LABEL, "updated_at": dt.datetime.now(KST).isoformat(timespec="minutes"),
                "rows": out, "errors": errors})
    return {"slump_rows": len(out), "slump_errors": len(errors)}
