"""Generates dark-themed SmartLab HTML execution reports & dashboards."""

from __future__ import annotations

import html
from pathlib import Path
from typing import Any


def _esc(val: object) -> str:
    return html.escape(str("" if val is None else val))


def write_html_report(
    out_path: str | Path,
    *,
    title: str,
    subtitle: str,
    metadata: dict[str, str],
    results: list[dict[str, Any]],
    trends: list[dict[str, Any]] | None = None,
) -> Path:
    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)

    total = len(results)
    passed = sum(1 for r in results if r.get("status") == "PASS")
    failed = sum(1 for r in results if r.get("status") == "FAIL")
    skipped = sum(1 for r in results if r.get("status") in {"SKIP", "SKIPPED", "BLOCKED"})
    duration = sum(float(r.get("execution_time_s", 0.0)) for r in results)
    pass_rate = (passed / total * 100) if total else 0.0

    # Module breakdown SVG bars
    by_mod: dict[str, list[int]] = {}
    for r in results:
        mod = str(r.get("module") or r.get("category") or "General")
        bucket = by_mod.setdefault(mod, [0, 0])
        bucket[1] += 1
        if r.get("status") == "PASS":
            bucket[0] += 1

    bar_rows = []
    for mod, (p, t) in sorted(by_mod.items(), key=lambda x: x[0]):
        pct = (p / t * 100) if t else 0.0
        color = "#39C6A0" if pct >= 95 else "#F0B84C" if pct >= 80 else "#F06D6D"
        bar_rows.append(
            f'<div class="bar-row"><div class="bar-name">{_esc(mod)}</div>'
            f'<div class="bar-track"><div class="bar-fill" style="width:{pct:.1f}%;background:{color}"></div></div>'
            f'<div class="bar-val">{p}/{t} ({pct:.1f}%)</div></div>'
        )

    trend_svg = ""
    if trends:
        w, h, pad = 640, 140, 26
        pts = []
        for i, item in enumerate(trends[-12:]):
            x = pad + (i / max(1, len(trends[-12:]) - 1)) * (w - pad * 2)
            rate = float(item.get("pass_rate", 0))
            y = h - pad - (rate / 100) * (h - pad * 2)
            pts.append(f"{x:.1f},{y:.1f}")
        trend_svg = (
            '<div class="card"><h3>Historical Pass Rate Trend</h3>'
            f'<svg viewBox="0 0 {w} {h}" class="trend">'
            f'<polyline fill="none" stroke="#39C6A0" stroke-width="2.5" points="{" ".join(pts)}"/>'
            '</svg></div>'
        )

    meta_html = "".join(
        f'<div><span class="mk">{_esc(k)}:</span> <strong>{_esc(v)}</strong></div>'
        for k, v in metadata.items()
    )

    rows_html = []
    for r in results:
        st = str(r.get("status", "SKIP")).upper()
        cls = "pass" if st == "PASS" else "fail" if st == "FAIL" else "skip"
        shot = r.get("screenshot")
        shot_cell = f'<a href="{_esc(shot)}">View</a>' if shot else "—"
        rows_html.append(
            f'<tr data-status="{cls}">'
            f'<td><code>{_esc(r.get("id"))}</code></td>'
            f'<td>{_esc(r.get("module") or r.get("category"))}</td>'
            f'<td>{_esc(r.get("name") or r.get("title"))}</td>'
            f'<td>{_esc(r.get("priority") or r.get("severity"))}</td>'
            f'<td><span class="badge {cls}">{_esc(st)}</span></td>'
            f'<td>{float(r.get("execution_time_s", 0)):.3f}s</td>'
            f'<td>{_esc(r.get("actual_result") or r.get("failure_reason") or "")}</td>'
            f'<td>{shot_cell}</td>'
            '</tr>'
        )

    doc = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{_esc(title)}</title>
<style>
:root{{--bg:#090E12;--surface:#111A20;--surface2:#17232B;--text:#F1F6F8;--muted:#B6C4CB;--line:#293941;--accent:#39C6A0;--warn:#F0B84C;--bad:#F06D6D}}
*{{box-sizing:border-box}}body{{margin:0;padding:24px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}
.wrap{{max-width:1280px;margin:0 auto}}
.hero{{background:linear-gradient(125deg,var(--surface),#10221F);border:1px solid var(--line);border-radius:16px;padding:24px 28px;margin-bottom:18px}}
h1{{margin:0 0 6px;font-size:26px}}h3{{margin:0 0 12px;font-size:15px}}.sub{{color:var(--muted);margin:0 0 12px;font-size:14px}}
.meta{{display:flex;flex-wrap:wrap;gap:16px;font-size:12.5px;color:var(--muted)}}.mk{{color:#7F929B}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:18px}}
.kpi{{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px}}
.kpi .k{{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#7F929B}}
.kpi .v{{font-size:28px;font-weight:800;margin-top:6px}}.kpi.ok .v{{color:var(--accent)}}.kpi.bad .v{{color:var(--bad)}}.kpi.warn .v{{color:var(--warn)}}
.card{{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:18px}}
.bar-row{{display:grid;grid-template-columns:180px 1fr 120px;gap:12px;align-items:center;margin:8px 0;font-size:13px}}
.bar-track{{height:10px;background:var(--surface2);border-radius:999px;overflow:hidden}}.bar-fill{{height:100%;border-radius:999px}}
.bar-val{{text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}}
.trend{{width:100%;height:140px;background:var(--surface2);border-radius:10px}}
.filters{{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}}
.filters button,.filters input{{background:var(--surface2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 12px;font-size:13px}}
.filters button.active{{border-color:var(--accent);color:var(--accent)}}
.tbl-wrap{{overflow:auto;max-height:540px;border:1px solid var(--line);border-radius:10px}}
table{{width:100%;border-collapse:collapse;font-size:12.5px}}
th,td{{padding:9px 11px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}}
th{{background:var(--surface2);position:sticky;top:0;color:var(--muted);font-size:11px;text-transform:uppercase}}
code{{color:var(--accent)}}a{{color:var(--accent)}}
.badge{{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}}
.badge.pass{{background:rgba(57,198,160,.18);color:var(--accent)}}
.badge.fail{{background:rgba(240,109,109,.18);color:var(--bad)}}
.badge.skip{{background:rgba(240,184,76,.18);color:var(--warn)}}
@media(max-width:700px){{.bar-row{{grid-template-columns:1fr}}}}
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <h1>{_esc(title)}</h1>
    <p class="sub">{_esc(subtitle)}</p>
    <div class="meta">{meta_html}</div>
  </div>
  <div class="grid">
    <div class="kpi"><div class="k">Total Cases</div><div class="v">{total}</div></div>
    <div class="kpi ok"><div class="k">Passed</div><div class="v">{passed}</div></div>
    <div class="kpi bad"><div class="k">Failed</div><div class="v">{failed}</div></div>
    <div class="kpi warn"><div class="k">Skipped / Blocked</div><div class="v">{skipped}</div></div>
    <div class="kpi ok"><div class="k">Pass Rate</div><div class="v">{pass_rate:.1f}%</div></div>
    <div class="kpi"><div class="k">Duration</div><div class="v">{duration:.1f}s</div></div>
  </div>
  <div class="card"><h3>Module Breakdown</h3>{"".join(bar_rows)}</div>
  {trend_svg}
  <div class="card">
    <h3>Test Execution Details</h3>
    <div class="filters">
      <button class="active" data-f="all">All ({total})</button>
      <button data-f="pass">Passed ({passed})</button>
      <button data-f="fail">Failed ({failed})</button>
      <button data-f="skip">Skipped ({skipped})</button>
      <input id="q" type="search" placeholder="Filter by ID, module, or title…" />
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr><th>ID</th><th>Module</th><th>Test Name</th><th>Priority</th><th>Status</th><th>Time</th><th>Actual / Notes</th><th>Screenshot</th></tr></thead>
        <tbody id="rows">{"".join(rows_html)}</tbody>
      </table>
    </div>
  </div>
</div>
<script>
const btns=document.querySelectorAll('.filters button'),q=document.getElementById('q'),trs=[...document.querySelectorAll('#rows tr')];
let f='all';
function apply(){{const s=q.value.toLowerCase();trs.forEach(tr=>{{const okF=f==='all'||tr.dataset.status===f;const okQ=!s||tr.textContent.toLowerCase().includes(s);tr.style.display=okF&&okQ?'':'none'}})}}
btns.forEach(b=>b.addEventListener('click',()=>{{f=b.dataset.f;btns.forEach(x=>x.classList.toggle('active',x===b));apply()}}));
q.addEventListener('input',apply);
</script>
</body>
</html>"""
    path.write_text(doc, encoding="utf-8")
    return path
