// 하락기(2022.7~2023.6) 거래 활발 단지: docs/data/slump.json (scripts/slump.py가 매일 계산)
(async () => {
  const $ = (id) => document.getElementById(id);
  // 그래프에 항상 넣을 단지(보고 있는 단지). 이름은 관심 단지 이름과 같아야 한다.
  const PINNED = ["영등포삼환", "신동아리버파크", "삼환"];
  const BIG = 1000, LIMIT = 150000, MAX_ROWS = 10;
  let d = null, asks = {};
  try { const r = await fetch(`data/slump.json?v=${Date.now()}`); if (r.ok) d = await r.json(); } catch (e) {}
  try { const r = await fetch(`data/asks.json?v=${Date.now()}`); if (r.ok) asks = (await r.json()).complexes || {}; } catch (e) {}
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

  // 15억 미만 호가가 있는 평형 요약(아실 기준)
  const under = (n) => {
    const a = asks[n]; if (!a) return null;
    const ts = (a.types || []).filter((t) => t.min && t.min < LIMIT);
    if (ts.length) { const t = ts.sort((x, y) => (y.n || 0) - (x.n || 0))[0];
      return `${t.area}㎡ ${short(t.min)}~${short(Math.min(t.max, LIMIT))}`; }
    return a.min && a.min < LIMIT ? `호가 ${short(a.min)}~` : null;
  };
  const pick = rows.filter((r) => PINNED.includes(r.name) || (r.households >= BIG && under(r.name)));
  pick.sort((a, b) => b.turn - a.turn);
  const top = pick.slice(0, MAX_ROWS);
  for (const n of PINNED) if (!top.some((r) => r.name === n)) { const r = rows.find((x) => x.name === n); if (r) top.push(r); }
  top.sort((a, b) => b.turn - a.turn);
  const avg = rows.reduce((s, r) => s + r.turn, 0) / rows.length;

  $("sl-hint").innerHTML = `보고 있는 단지(${PINNED.map((n) => n === "삼환" ? "삼환(신길)" : n).join(", ")})와 <b>${BIG.toLocaleString()}세대 이상 · 15억 미만 호가가 있는 단지</b>만 골랐습니다. `
    + `<b>세대당 회전율</b> = 1년 매매 건수 ÷ 세대수. 빨간 막대가 길수록 시장이 얼어붙었을 때도 팔렸다는 뜻입니다. `
    + `점선은 관심 단지 전체의 하락기 평균(${avg.toFixed(2)}%)입니다.`;

  if (window.Chart && top.length) {
    const css = getComputedStyle(document.documentElement), v = (k) => css.getPropertyValue(k).trim();
    $("sl-box").style.height = `${top.length * 58 + 60}px`;
    const avgLine = { id: "avgLine", afterDatasetsDraw(ch) {
      const x = ch.scales.x.getPixelForValue(avg), { top, bottom } = ch.chartArea, g = ch.ctx;
      g.save(); g.setLineDash([6, 4]); g.strokeStyle = v("--muted"); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke(); g.restore(); } };
    new Chart($("sl-chart"), {
      type: "bar",
      data: {
        labels: top.map((r) => { const nm = r.name === "삼환" ? "삼환(신길)" : r.name, narrow = innerWidth < 560;
          const sub = under(r.name) || "15억 미만 호가 없음";
          return [`${PINNED.includes(r.name) ? "★ " : ""}${nm}`, narrow ? sub.replace(/~[\d.]+억$/, "~") : `${r.households.toLocaleString()}세대 · ${sub}`]; }),
        datasets: [
          { label: "하락기 회전율", data: top.map((r) => r.turn), backgroundColor: v("--up"), borderRadius: 4, barThickness: 14 },
          { label: "최근 1년 회전율", data: top.map((r) => r.recent_turn), backgroundColor: v("--line"), borderRadius: 4, barThickness: 14 }] },
      options: {
        indexAxis: "y", maintainAspectRatio: false,
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: (c) => { const r = top[c.dataIndex];
            return c.datasetIndex === 0 ? `하락기 ${r.n}건 · ${r.turn.toFixed(2)}%` : `최근 1년 ${r.recent_n}건 · ${r.recent_turn.toFixed(2)}%`; } } } },
        scales: {
          x: { beginAtZero: true, ticks: { color: v("--muted"), callback: (x) => x + "%" }, grid: { color: v("--line") } },
          y: { ticks: { color: v("--ink"), font: { size: innerWidth < 560 ? 11 : 12 } }, grid: { display: false } } } },
      plugins: [avgLine]
    });
  }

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
