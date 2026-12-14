"""
'15억 규제' 시점 실거래 추적 (당산·영등포동·노량진·본동).

- 2019.12.17 시행 12·16 대책: 15억 초과 아파트 구입용 주담대 금지
- 2025.10.16 시행 10·15 대책: 15억 초과 주택 주담대 한도 6억 → 4억
규제 전후 두 달 동안 12억 이상으로 거래된 아파트를 모아, 같은 단지·같은 전용면적의
최근 6개월 실거래와 비교해 docs/data/rule15.json 으로 저장한다.
과거 달은 한 번만 받아 docs/data/rule15_raw.json 에 보관하고, 최근 6개월은 매일 다시 받는다.
"""
import json, os, time, statistics, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "docs", "data")
RAW = os.path.join(DATA, "rule15_raw.json")
OUT = os.path.join(DATA, "rule15.json")
KST = dt.timezone(dt.timedelta(hours=9))
LAWDS = {"11560": "영등포구", "11590": "동작구"}
DONG_OK = lambda d: d.startswith("당산동") or d.startswith("영등포동") or d in ("노량진동", "본동")
EVENTS = [
    {"key": "2019", "name": "12·16 대책", "start": "2019-12-17", "rule": "15억 초과 아파트 구입용 주담대 전면 금지",
     "from": "2019-11-17", "to": "2020-01-16", "months": ["201911", "201912", "202001"]},
    {"key": "2025", "name": "10·15 대책", "start": "2025-10-16", "rule": "15억 초과 주택 주담대 한도 6억 → 4억(25억 초과 2억)",
     "from": "2025-09-16", "to": "2025-11-15", "months": ["202509", "202510", "202511"]},
]
MIN_PRICE = 120000   # 만원


def _load(p, d):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return d


def _row(lawd, r):
    return [lawd, r["dong"], r["apt"], round(r["area"], 2), r["floor"], r["price"],
            f"{r['y']:04d}-{r['m']:02d}-{r['d']:02d}", 1 if r["cancel"] else 0]


def update_rule15(fetch_month, key):
    raw = _load(RAW, {"done": [], "rows": []})
    errors = []
    now = dt.datetime.now(KST).date()
    recent_months = []
    y, m = now.year, now.month
    for _ in range(7):
        recent_months.append(f"{y:04d}{m:02d}")
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    recent_rows = []
    if key:
        done = set(raw["done"])
        for lawd in LAWDS:
            for ev in EVENTS:
                for ym in ev["months"]:
                    if f"{lawd}-{ym}" in done:
                        continue
                    try:
                        raw["rows"] += [_row(lawd, r) for r in fetch_month(key, lawd, ym) if DONG_OK(r["dong"])]
                        done.add(f"{lawd}-{ym}")
                    except Exception as e:
                        errors.append(str(e)[:200])
                    time.sleep(0.2)
            for ym in recent_months:
                try:
                    recent_rows += [_row(lawd, r) for r in fetch_month(key, lawd, ym) if DONG_OK(r["dong"])]
                except Exception as e:
                    errors.append(str(e)[:200])
                time.sleep(0.2)
        raw["done"] = sorted(done)
        with open(RAW, "w", encoding="utf-8") as f:
            json.dump(raw, f, ensure_ascii=False, separators=(",", ":"))
    else:
        old = _load(OUT, {})
        recent_rows = old.get("_recent_rows", [])

    cut = (now - dt.timedelta(days=183)).isoformat()
    cur = {}
    for lawd, dong, apt, area, floor, price, date, cancel in recent_rows:
        if not cancel and date >= cut:
            cur.setdefault((dong, apt, int(area)), []).append((date, price, floor))

    out_events = []
    for ev in EVENTS:
        items = []
        for lawd, dong, apt, area, floor, price, date, cancel in raw["rows"]:
            if cancel or price < MIN_PRICE or not (ev["from"] <= date <= ev["to"]):
                continue
            c = sorted(cur.get((dong, apt, int(area)), []))
            med = int(statistics.median([p for _, p, _ in c])) if c else None
            items.append({"dong": dong, "apt": apt, "area": area, "floor": floor, "date": date, "price": price,
                          "after": date >= ev["start"], "now_med": med, "now_n": len(c),
                          "now_last": {"date": c[-1][0], "price": c[-1][1], "floor": c[-1][2]} if c else None,
                          "chg": round((med / price - 1) * 100, 1) if med else None})
        items.sort(key=lambda x: (-x["price"], x["date"]))
        out_events.append({k: ev[k] for k in ("key", "name", "start", "rule", "from", "to")} | {"items": items})
    res = {"updated_at": dt.datetime.now(KST).isoformat(timespec="minutes"), "events": out_events,
           "errors": errors, "_recent_rows": recent_rows}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    return {"rule15_items": sum(len(e["items"]) for e in out_events), "rule15_errors": len(errors)}
