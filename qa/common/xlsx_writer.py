"""Zero-dependency OpenXML (.xlsx) workbook generator with clean formatting.

Produces valid multi-sheet Excel files with styled headers, auto column widths,
frozen top row, and auto-filters — no external pip packages required.
"""

from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Iterable, Sequence
from xml.sax.saxutils import escape


def _col_letter(idx: int) -> str:
    """Convert 1-based column index to Excel column letters (A, B, ..., AA)."""
    letters = []
    n = idx
    while n > 0:
        n, rem = divmod(n - 1, 26)
        letters.append(chr(65 + rem))
    return "".join(reversed(letters))


def _sanitize_xml(value: object) -> str:
    text = str("" if value is None else value)
    # Strip control characters disallowed by XML 1.0
    cleaned = "".join(
        ch for ch in text if ch in ("\t", "\n", "\r") or 0x20 <= ord(ch) <= 0xD7FF or 0xE000 <= ord(ch) <= 0xFFFD
    )
    return cleaned[:32000]


def _style_for_cell(val: object, is_header: bool) -> int:
    if is_header:
        return 1
    s = str(val or "").strip().upper()
    if s in {"PASS", "PASSED", "OK", "LOW", "INFO"}:
        return 2
    if s in {"FAIL", "FAILED", "ERROR", "CRITICAL", "HIGH"}:
        return 3
    if s in {"SKIP", "SKIPPED", "BLOCKED", "MEDIUM", "PENDING", "WARN", "WARNING"}:
        return 4
    return 0


def _sheet_xml(rows: Sequence[Sequence[object]]) -> str:
    if not rows:
        rows = [["No data"]]

    max_cols = max(len(r) for r in rows)
    col_widths = [12.0] * max_cols
    for r in rows[:500]:
        for c_idx, val in enumerate(r):
            length = min(60, max(10, len(str(val or "")) + 3))
            if length > col_widths[c_idx]:
                col_widths[c_idx] = float(length)

    cols_xml = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{w:.1f}" customWidth="1"/>'
        for i, w in enumerate(col_widths)
    )

    body_lines = []
    for r_idx, row in enumerate(rows, start=1):
        is_header = r_idx == 1
        cells = []
        for c_idx in range(1, max_cols + 1):
            val = row[c_idx - 1] if c_idx - 1 < len(row) else ""
            ref = f"{_col_letter(c_idx)}{r_idx}"
            style = _style_for_cell(val, is_header)
            if isinstance(val, bool):
                text = "TRUE" if val else "FALSE"
                cells.append(f'<c r="{ref}" s="{style}" t="inlineStr"><is><t>{text}</t></is></c>')
            elif isinstance(val, (int, float)) and not is_header:
                cells.append(f'<c r="{ref}" s="{style}"><v>{val}</v></c>')
            else:
                text = escape(_sanitize_xml(val))
                cells.append(f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>')
        height_attr = ' ht="24" customHeight="1"' if is_header else ' ht="19" customHeight="1"'
        body_lines.append(f'<row r="{r_idx}"{height_attr}>{"".join(cells)}</row>')

    last_col = _col_letter(max_cols)
    last_row = len(rows)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        '</sheetView></sheetViews>'
        f'<cols>{cols_xml}</cols>'
        f'<sheetData>{"".join(body_lines)}</sheetData>'
        f'<autoFilter ref="A1:{last_col}{last_row}"/>'
        '</worksheet>'
    )


def _styles_xml() -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="5">'
        '<font><sz val="10"/><color rgb="FF182228"/><name val="Calibri"/></font>'
        '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        '<font><b/><sz val="10"/><color rgb="FF065F46"/><name val="Calibri"/></font>'
        '<font><b/><sz val="10"/><color rgb="FF991B1B"/><name val="Calibri"/></font>'
        '<font><b/><sz val="10"/><color rgb="FF92400E"/><name val="Calibri"/></font>'
        '</fonts>'
        '<fills count="6">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FF087F68"/></patternFill></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>'
        '</fills>'
        '<borders count="2">'
        '<border><left/><right/><top/><bottom/><diagonal/></border>'
        '<border>'
        '<left style="thin"><color rgb="FFD1D5DB"/></left>'
        '<right style="thin"><color rgb="FFD1D5DB"/></right>'
        '<top style="thin"><color rgb="FFD1D5DB"/></top>'
        '<bottom style="thin"><color rgb="FFD1D5DB"/></bottom>'
        '<diagonal/>'
        '</border>'
        '</borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="5">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>'
        '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
        '<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
        '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
        '</cellXfs>'
        '</styleSheet>'
    )


def _unique_sheet_name(name: str, used: set[str]) -> str:
    cleaned = "".join(ch for ch in name if ch not in r'[]:*?/\\').strip() or "Sheet"
    base = cleaned[:31]
    candidate = base
    n = 2
    while candidate in used:
        suffix = f"_{n}"
        candidate = base[: 31 - len(suffix)] + suffix
        n += 1
    used.add(candidate)
    return candidate


def write_xlsx(path: str | Path, sheets: Iterable[tuple[str, Sequence[Sequence[object]]]]) -> Path:
    """Write a multi-sheet .xlsx workbook to `path`."""
    out_path = Path(path)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    used_names: set[str] = set()
    normalized = [(_unique_sheet_name(name, used_names), list(rows)) for name, rows in sheets]
    if not normalized:
        normalized = [("Summary", [["No data"]])]

    content_types = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ]
    for i in range(1, len(normalized) + 1):
        content_types.append(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        )
    content_types.append("</Types>")

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )

    wb_sheets = []
    wb_rels = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    ]
    for i, (sheet_name, _) in enumerate(normalized, start=1):
        wb_sheets.append(f'<sheet name="{escape(sheet_name)}" sheetId="{i}" r:id="rId{i}"/>')
        wb_rels.append(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
        )
    style_rid = len(normalized) + 1
    wb_rels.append(
        f'<Relationship Id="rId{style_rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    )
    wb_rels.append("</Relationships>")

    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets>{"".join(wb_sheets)}</sheets>'
        '</workbook>'
    )

    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", "".join(content_types))
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", "".join(wb_rels))
        zf.writestr("xl/styles.xml", _styles_xml())
        for i, (_, rows) in enumerate(normalized, start=1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", _sheet_xml(rows))

    return out_path
