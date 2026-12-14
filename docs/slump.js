// 하락기(2022.7~2023.6) 거래 활발 단지: docs/data/slump.json (scripts/slump.py가 매일 계산)
(async () => {
  const $ = (id) => document.getElementById(id);
  let d = null;
  try { const r = await fetch(`data/slump.json?v=${Date.now()}`); if (r.ok) d = await r.json(); } catch (e) {}
  if (!d || !d.rows || !d.rows.length) {
    $("sl-hint").textContent = "하락기 자료를 아직 받지 못했습니다. 다음 자동 갱신 때 채워집니다.";
    return;
  }
  const short = (man) => `${+(man / 10000).toFixed(2)}억`;
  const pct = (a, b) => { const v = (a / b - 1) * 100; return `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`; };
  const rows = d.rows.filter((r) => r.turn != null).sort((a, b) => b.turn - a.turn || b.n - a.n);
  const turns = rows.map((r) => r.turn).sort((a, b) => a - b);
  const q75 = turns[Math.floor(turns.length * 0.75)] ?? Infinity;   // 상위 25%를 '활발'로 표시
  const regions = ["전체", ...new Set(rows.map((r) => r.region))];
  let sel = "전체";

  $("sl-hint").innerHTML = `${d.window} 하락기에 관심 단지별로 실제 체결된 매매(해제 거래 제외)를 셌습니다. `
    + `세대수가 다른 단지끼리 비교하려고 <b>세대당 회전율</b>(거래 건수 ÷ 세대수) 순으로 정렬했고, `
    + `상위 25%는 <b>활발</b>로 표시했습니다. 오른쪽 칸은 거래가 많았던 평형별로 하락기 최저가·중앙값과 최근 1년 중앙값을 비교합니다.`;

  function render() {
    $("sl-chips").innerHTML = regions.map((r) =>
      `<button type="button" aria-pressed="${r === sel}" data-r="${r}">${r}</button>`).join("");
    $("sl-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { sel = b.dataset.r; render(); });
    const list = rows.filter((r) => sel === "전체" || r.region === sel);
    $("sl-body").innerHTML = list.map((r, i) => {
      const types = r.types.length ? r.types.map((t) =>
        `<div><span class="tag">${t.area}㎡ · ${t.n}건</span> `
        + `최저 <b>${short(t.min)}</b> <small>(${t.min_date.slice(2, 7).replace("-", ".")})</small> · 중앙 ${short(t.med)}`
        + (t.recent_med ? ` → <b>${short(t.recent_med)}</b> <small>${pct(t.recent_med, t.med)}, ${t.recent_n}건</small>` : ` → <small>최근 거래 없음</small>`)
        + `</div>`).join("") : "<small>하락기 거래 없음</small>";
      const hot = r.turn >= q75 && r.n > 0 ? ` <span class="tag">활발</span>` : "";
      return `<tr><td class="num">${i + 1}</td><td><b>${r.name}</b>${hot}<br><small>${r.region} · ${r.households.toLocaleString()}세대</small></td>`
        + `<td>${r.dong}</td><td class="num">${r.n}건</td><td class="num"><b>${r.turn.toFixed(1)}%</b></td>`
        + `<td class="num">${r.recent_n}건<br><small>${r.recent_turn.toFixed(1)}%</small></td><td>${types}</td></tr>`;
    }).join("") || `<tr><td colspan="7"><small>이 지역 단지가 없습니다.</small></td></tr>`;
  }
  render();
})();
