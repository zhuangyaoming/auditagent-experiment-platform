"""
Generate case data JS files for the experiment platform.

Reads standardized case folders from user_data/{US,CN}/ and produces
self-contained JS files consumed by the frontend.

Data folder structure (see user_data/README.md):
  user_data/
    US/{CaseId}/GroundTruth.json, agent_result.xlsx, complaint.{pdf,txt}, reports/
    CN/{CaseId}/GroundTruth.xlsx, agent_result.xlsx, enforcement.{pdf,txt}, reports/
"""
import json
import re
import sys
from pathlib import Path

import pandas as pd

BASE = Path(__file__).parent.parent  # experiment_platform/
OUT_DIR = Path(__file__).parent      # experiment_platform/data/
USER_DATA = BASE / "user_data"


def parse_risk_analysis(raw) -> dict | None:
    """Parse RiskAnalysis JSON from agent_result.xlsx."""
    if pd.isna(raw) or not str(raw).strip():
        return None
    text = str(raw).strip()
    for _ in range(3):
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            idx = text.rfind('"')
            if idx > 0:
                text = text[:idx]
            else:
                break
    return None


def html_to_text(html: str, max_chars: int = 200000) -> str:
    """Strip HTML tags for plain text display. Keeps basic structure."""
    # Remove scripts and styles
    html = re.sub(r'<script[^>]*>.*?</script>', '', html, flags=re.DOTALL | re.I)
    html = re.sub(r'<style[^>]*>.*?</style>', '', html, flags=re.DOTALL | re.I)
    # Replace block elements with newlines
    for tag in ['br', 'p', 'div', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5']:
        html = re.sub(f'</?{tag}[^>]*>', '\n', html, flags=re.I)
    # Replace table cells with tabs
    html = re.sub(r'</?t[dh][^>]*>', '\t', html, flags=re.I)
    # Remove remaining tags
    html = re.sub(r'<[^>]+>', '', html)
    # Decode entities
    html = html.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    html = html.replace('&quot;', '"').replace('&#39;', "'")
    # Collapse whitespace but preserve newlines
    lines = [line.strip() for line in html.split('\n')]
    html = '\n'.join(line for line in lines if line)
    if len(html) > max_chars:
        html = html[:max_chars] + '\n\n[... truncated ...]'
    return html


# ============================================================
# Case discovery and loading
# ============================================================

def discover_cases(experiment: str, market: str) -> list[Path]:
    """Find all case folders in user_data/{experiment}/{market}/."""
    market_dir = USER_DATA / experiment / market
    if not market_dir.is_dir():
        return []
    return sorted([d for d in market_dir.iterdir() if d.is_dir()])


def _find_file(case_dir: Path, *patterns: str) -> Path | None:
    """Find a file matching any of the given glob patterns (case-insensitive)."""
    for pat in patterns:
        matches = list(case_dir.glob(pat))
        if matches:
            return matches[0]
    return None


def _find_gt_json(case_dir: Path) -> Path | None:
    """Find GroundTruth JSON file — matches *GroundTruth*.json or *groundtruth*.json."""
    for f in sorted(case_dir.iterdir()):
        if f.is_file() and f.suffix.lower() == '.json' and 'groundtruth' in f.name.lower():
            return f
    # Fallback: any .json except phase data files
    for f in sorted(case_dir.iterdir()):
        if f.is_file() and f.suffix.lower() == '.json' and 'phase' not in f.name.lower():
            return f
    return None


def _find_agent_xlsx(case_dir: Path) -> Path | None:
    """Find agent result Excel — matches *result*.xlsx or *agent*.xlsx."""
    for pat in ['*result*.xlsx', '*agent*.xlsx', '*AuditAgent*.xlsx']:
        matches = list(case_dir.glob(pat))
        if matches:
            return matches[0]
    return None


def _find_reports_dir(case_dir: Path) -> Path | None:
    """Find reports directory — matches any dir containing report subfolders or *_financial_reports*."""
    # Check for explicit 'reports' dir
    rdir = case_dir / 'reports'
    if rdir.is_dir():
        return rdir
    # Search for dirs matching *financial_reports* or *reports*
    for d in sorted(case_dir.iterdir()):
        if d.is_dir() and ('report' in d.name.lower() or 'financial' in d.name.lower()):
            # Accept if it has subdirectories OR files (covers both US subdirs and CN flat PDFs)
            contents = list(d.iterdir())
            if contents:
                return d
    # Fallback: any subdir that contains report.json or full_report.txt
    for d in sorted(case_dir.iterdir()):
        if d.is_dir():
            for s in d.iterdir():
                if s.is_dir() and ((s / 'report.json').exists() or (s / 'full_report.txt').exists()):
                    return d
    return None


def load_case_meta(case_dir: Path, market: str) -> dict:
    """Load case metadata (GroundTruth)."""
    if market == "US":
        gt_file = _find_gt_json(case_dir)
        if gt_file:
            with open(gt_file, encoding="utf-8") as f:
                return json.load(f)
    else:
        gt_file = case_dir / "GroundTruth.xlsx"
        if gt_file.exists():
            df = pd.read_excel(gt_file)
            if not df.empty:
                return {"_cn_row": df.iloc[0].to_dict()}
        # Also check for *groundtruth*.xlsx
        for f in case_dir.glob("*round[rR]uth*.xlsx"):
            df = pd.read_excel(f)
            if not df.empty:
                return {"_cn_row": df.iloc[0].to_dict()}
    return {}


def load_agent_output(case_dir: Path) -> dict | None:
    """Load agent output from agent result Excel file."""
    xlsx = _find_agent_xlsx(case_dir)
    if not xlsx:
        return None
    df = pd.read_excel(xlsx)
    if df.empty:
        return None
    # Find RiskAnalysis column (may be named differently)
    ra_col = None
    for c in df.columns:
        if 'risk' in str(c).lower() and 'analysis' in str(c).lower():
            ra_col = c
            break
    if ra_col is None:
        ra_col = 'RiskAnalysis'  # default
    if ra_col not in df.columns:
        return None
    return parse_risk_analysis(df.iloc[0][ra_col])


def load_complaint_text(case_dir: Path) -> str:
    """Load complaint / enforcement text. Tries .txt, then GroundTruth raw_text_path."""
    for name in ["complaint.txt", "enforcement.txt"]:
        txt = case_dir / name
        if txt.exists():
            return txt.read_text(encoding="utf-8", errors="replace")
    # Also try *complaint*.txt
    for f in case_dir.glob("*complaint*.txt"):
        return f.read_text(encoding="utf-8", errors="replace")
    # Try reading from GroundTruth's raw_text_path
    gt_file = _find_gt_json(case_dir)
    if gt_file:
        with open(gt_file, encoding="utf-8") as f:
            gt = json.load(f)
        rpath = gt.get("raw_text_path", "")
        if rpath and Path(rpath).exists():
            return Path(rpath).read_text(encoding="utf-8", errors="replace")
    return ""


def load_reports(case_dir: Path) -> list[dict]:
    """Load all financial reports. Handles US subdirectory structure and CN flat PDFs."""
    reports_dir = _find_reports_dir(case_dir)
    if not reports_dir:
        return []

    # Check for flat PDF files (CN pattern)
    pdf_files = sorted(reports_dir.glob("*.pdf"))
    if pdf_files:
        reports = []
        for pdf in pdf_files:
            name = pdf.stem
            parts = name.split('_') if '_' in name else [name[:4], name[4:]]
            year = parts[0] if parts else name[:4]
            rtype = parts[1] if len(parts) > 1 else "年报"
            reports.append({
                "name": name, "type": rtype, "year": year, "quarter": "",
                "htmlContent": "", "textContent": "",
                "pdfPath": str(pdf),
            })
        return reports

    # US pattern: subdirectories with HTML/txt files
    reports = []
    for rdir in sorted(reports_dir.iterdir()):
        if not rdir.is_dir():
            continue

        # Parse folder name: {year}_{type} like "2006_10-K" or "2007_Q2_10-Q"
        name = rdir.name
        parts = name.split('_')
        year = parts[0] if parts else name

        report_type = name[len(year)+1:] if len(name) > len(year) else name

        # Read report metadata if available
        rjson = rdir / "report.json"
        meta = {}
        if rjson.exists():
            with open(rjson, encoding="utf-8") as f:
                meta = json.load(f).get("metadata", {})

        # Read HTML report
        html_content = ""
        html_files = list(rdir.glob("*.html")) + list(rdir.glob("*.htm"))
        if html_files:
            html_content = html_files[0].read_text(encoding="utf-8", errors="replace")

        # Read text report (fallback)
        text_content = ""
        txt_files = list(rdir.glob("*.txt"))
        if txt_files:
            # Prefer full_report.txt, then item8+item7, then first txt
            full_txt = rdir / "full_report.txt"
            item8 = rdir / "item8.txt"
            item7 = rdir / "item7.txt"
            if full_txt.exists():
                text_content = full_txt.read_text(encoding="utf-8", errors="replace")
            elif item8.exists() or item7.exists():
                parts = []
                if item7.exists():
                    parts.append(f"=== MD&A (Item 7) ===\n{item7.read_text(encoding='utf-8', errors='replace')}")
                if item8.exists():
                    parts.append(f"=== Financial Statements (Item 8) ===\n{item8.read_text(encoding='utf-8', errors='replace')}")
                text_content = "\n\n".join(parts)
            else:
                text_content = txt_files[0].read_text(encoding="utf-8", errors="replace")

        reports.append({
            "name": name,
            "type": meta.get("report_type", report_type),
            "year": meta.get("fiscal_year", year),
            "quarter": meta.get("fiscal_quarter", ""),
            "htmlContent": html_content,
            "textContent": text_content or html_to_text(html_content),
        })

    return reports


# ============================================================
# HTML builders
# ============================================================

def format_evidence_chain(evidence_chain):
    if not evidence_chain or not isinstance(evidence_chain, list):
        return ""
    parts = []
    for i, e in enumerate(evidence_chain):
        point = e.get("point", "")
        analysis = e.get("analysis", "")
        parts.append(
            '<div class="evidence-item">'
            f'<div class="evidence-point"><strong>Evidence {i+1}:</strong> {point}</div>'
            f'<div class="evidence-analysis">{analysis}</div>'
            '</div>'
        )
    return "\n".join(parts)


def build_agent_output_html(parsed) -> str:
    if not parsed:
        return '<p class="empty">No agent output available</p>'
    is_risk = parsed.get("is_risk", "?")
    facts = parsed.get("risk_facts", [])
    if not facts:
        return f'<p>is_risk = {is_risk}, no risk facts</p>'
    parts = [
        '<div class="agent-output">',
        f'<div class="agent-is-risk">Risk Verdict: is_risk = <strong>{is_risk}</strong></div>',
    ]
    for i, rf in enumerate(facts):
        title = rf.get("risk_title", "(untitled)")
        conf = rf.get("confidence", "")
        report = rf.get("involved_report", "")
        ev_html = format_evidence_chain(rf.get("evidence_chain", []))
        parts.append(
            '<div class="risk-fact">'
            f'<div class="risk-title">Risk {i+1}: {title} '
            f'<span class="confidence">conf={conf}</span></div>'
            f'<div class="involved-report">Reports: {report}</div>'
            f'{ev_html}'
            '</div>'
        )
    parts.append('</div>')
    return "\n".join(parts)


def build_us_enforcement_html(meta: dict, complaint_text: str) -> str:
    """Build enforcement HTML for US case."""
    parts = []
    name = meta.get("subject_name", meta.get("case_id", "Unknown"))
    ticker = meta.get("ticker", "")
    cik = meta.get("cik", "")
    parts.append(f"<h3>{name}</h3>")
    meta_parts = []
    if ticker and ticker != "N/A":
        meta_parts.append(f"<strong>Ticker:</strong> {ticker}")
    meta_parts.append(f"<strong>CIK:</strong> {cik}")
    parts.append("<p>" + " &nbsp;|&nbsp; ".join(meta_parts) + "</p>")

    fp = meta.get("fraud_period", {})
    if fp:
        start = f"{fp.get('start_year','')} {fp.get('start_quarter','')}"
        end = f"{fp.get('end_year','')} {fp.get('end_quarter','')}"
        parts.append(f"<p><strong>Fraud Period:</strong> {start} -- {end}</p>")

    fts = meta.get("fraud_types", [])
    if fts:
        parts.append('<div class="enforcement-section"><h4>SEC Fraud Allegations</h4><ul>')
        for ft in fts:
            code = f"{ft.get('type_l1','')}.{ft.get('type_l2','')}"
            desc = ft.get("description", "")
            parts.append(f"<li><strong>{code}</strong> {desc}</li>")
        parts.append("</ul></div>")

    accts = meta.get("affected_accounts", [])
    if accts:
        parts.append('<div class="enforcement-section"><h4>Affected Accounts</h4><ul>')
        for a in accts:
            acc = a.get("account", "")
            asc = a.get("gaap_codification", "")
            direction = a.get("direction", "")
            amount = a.get("estimated_amount", "")
            extra = f" ({direction} {amount})" if direction else ""
            parts.append(f"<li><strong>{acc}</strong> -- {asc}{extra}</li>")
        parts.append("</ul></div>")

    freps = meta.get("fraudulent_reports", [])
    if freps:
        parts.append('<div class="enforcement-section"><h4>Fraudulent Reports</h4><ul>')
        for fr in freps:
            rtype = fr.get("report_type", "")
            year = fr.get("fiscal_year", "")
            qtr = fr.get("fiscal_quarter", "")
            issues = fr.get("fraud_issues", "")
            qtr_str = f" {qtr}" if qtr else ""
            if isinstance(issues, list):
                issues_text = "; ".join(
                    str(i.get("evidence", [""])[0] if isinstance(i, dict) and "evidence" in i else i)[:150]
                    for i in issues[:2]
                )
            else:
                issues_text = str(issues)[:150]
            parts.append(f"<li><strong>{year}{qtr_str} {rtype}:</strong> {issues_text}</li>")
        parts.append("</ul></div>")

    notes = meta.get("notes", "")
    if notes:
        parts.append(
            '<div class="enforcement-section"><h4>Case Summary</h4>'
            f'<div class="summary-text">{notes}</div></div>'
        )

    # Full complaint text
    if complaint_text:
        if len(complaint_text) > 60000:
            complaint_text = complaint_text[:60000] + "\n\n[... full document at SEC.gov ...]"
        parts.append(
            '<div class="enforcement-section"><h4>SEC Complaint (Full Text)</h4>'
            f'<div class="complaint-text">{complaint_text}</div></div>'
        )

    lr = meta.get("litigation_release", {})
    if lr:
        parts.append(
            '<div class="enforcement-section"><h4>SEC Litigation Release</h4>'
            f'<p><strong>LR No.</strong> {lr.get("lr_number","")} ({lr.get("lr_date","")})</p>'
        )
        if lr.get("lr_url"):
            parts.append(f'<p><a href="{lr["lr_url"]}" target="_blank">View on SEC.gov</a></p>')
        parts.append('</div>')

    return "\n".join(parts)


def build_cn_enforcement_html(meta: dict) -> str:
    """Build enforcement HTML for CN case from GroundTruth.xlsx row."""
    r = meta.get("_cn_row", {})
    if not r:
        return "<p>No enforcement data</p>"

    parts = []
    company = str(r.get("CoFullName", "")) or "Unknown"
    parts.append(f"<h3>{company}</h3>")

    fi = str(r.get("FraudInfo", ""))
    if fi and fi != "nan":
        items = [s.strip() for s in fi.split("\n next \n") if s.strip()]
        parts.append('<div class="enforcement-section"><h4>Violations (CSRC Findings)</h4><ol>')
        for item in items:
            parts.append(f"<li>{item}</li>")
        parts.append("</ol></div>")

    def _split(val):
        if pd.isna(val) or not str(val).strip():
            return []
        return [s.strip() for s in str(val).split("\n next \n") if s.strip()]

    terms = _split(r.get("Term", ""))
    reports = _split(r.get("Report", ""))
    summaries = _split(r.get("Summary", ""))
    evidences = _split(r.get("Evidence", ""))

    if any([terms, reports, summaries, evidences]):
        parts.append(
            '<div class="enforcement-section"><h4>Accounts & Evidence Matrix</h4>'
            '<table class="enforcement-table"><thead><tr>'
            '<th>Account</th><th>Report</th><th>Summary</th><th>Evidence</th>'
            '</tr></thead><tbody>'
        )
        n = max(len(terms), len(reports), len(summaries), len(evidences))
        for i in range(n):
            parts.append("<tr>")
            for col in [terms, reports, summaries, evidences]:
                parts.append(f"<td>{col[i] if i < len(col) else ''}</td>")
            parts.append("</tr>")
        parts.append("</tbody></table></div>")

    vt = str(r.get("ViolationType", ""))
    if vt and vt != "nan":
        parts.append(f'<div class="enforcement-section"><h4>Violation Type</h4><p>{vt}</p></div>')

    return "\n".join(parts)


def build_report_display_html(reports: list[dict], case_dir_name: str) -> str:
    """Build clickable report cards for Phase 2. No inline text — just click to open HTML."""
    if not reports:
        return "<p>No financial reports available</p>"

    import shutil
    rpt_dir = OUT_DIR / "reports" / case_dir_name
    rpt_dir.mkdir(parents=True, exist_ok=True)

    parts = ['<div class="report-cards">']
    for i, r in enumerate(reports):
        year = r['year']
        rtype = r.get('type', '')
        quarter = r.get('quarter', '')

        link = ""
        icon = "📊"
        if r.get('pdfPath'):
            dest = rpt_dir / f"report-{i}.pdf"
            if not dest.exists():
                shutil.copy2(r['pdfPath'], dest)
            link = f"data/reports/{case_dir_name}/report-{i}.pdf"
            icon = "📄"
        elif r.get('htmlContent'):
            dest = rpt_dir / f"report-{i}.html"
            if not dest.exists():
                dest.write_text(r['htmlContent'], encoding='utf-8')
            link = f"data/reports/{case_dir_name}/report-{i}.html"
            icon = "📊" if "K" in rtype.upper() else "📋"
        if not link:
            continue
        # Translate US report type labels to Chinese
        display_type = rtype
        if "10-K" in rtype.upper():
            display_type = "年度报告"
        elif "10-Q" in rtype.upper():
            q = quarter or ""
            if q and q.startswith("Q"):
                qn = q[1:]  # "2" from "Q2"
                display_type = f"第{qn}季度报告"
            else:
                display_type = "季度报告"
        parts.append(
            f'<a class="report-card" href="{link}" target="_blank">'
            f'<span class="report-card-icon">{icon}</span>'
            f'<span class="report-card-year">{year}</span>'
            f'<span class="report-card-type">{display_type}</span>'
            f'</a>'
        )

    parts.append('</div>')
    return "\n".join(parts)


# ============================================================
# Main generation
# ============================================================

def generate():
    # Discover cases
    e1_us = discover_cases("experiment1", "US")
    e1_cn = discover_cases("experiment1", "CN")
    e2_all = discover_cases("experiment2", "CN+US")
    # Auto-split by case ID: CN = numeric, US = starts with LR-
    e2_cn = [d for d in e2_all if d.name.isdigit()]
    e2_us = [d for d in e2_all if d.name.startswith("LR-")]
    print(f"Experiment1: {len(e1_us)} US, {len(e1_cn)} CN | Experiment2: {len(e2_us)} US, {len(e2_cn)} CN")
    print(f"Experiment1: {len(e1_us)} US, {len(e1_cn)} CN | Experiment2: {len(e2_us)} US, {len(e2_cn)} CN")

    if not e1_us and not e1_cn and not e2_us and not e2_cn:
        print("ERROR: No cases found in user_data/experiment1/ or user_data/experiment2/")
        print("Please add case folders. See user_data/README.md for instructions.")
        sys.exit(1)

    # Load selection config (optional)
    sel_config = {}
    sel_file = USER_DATA / "selection.json"
    if sel_file.exists():
        with open(sel_file, encoding="utf-8") as f:
            sel_config = json.load(f)

    # Determine Phase 1 cases (up to 5 US + 5 CN)
    # Phase 1: use experiment1 data
    p1_us_dirs = e1_us
    p1_cn_dirs = e1_cn

    # Phase 2: use experiment2 data (all cases, not just first)
    p2_us_dirs = e2_us
    p2_cn_dirs = e2_cn

    # ---- Copy complaint PDFs ----
    import shutil
    PDF_DIR = OUT_DIR / "pdfs"
    PDF_DIR.mkdir(exist_ok=True)

    def _copy_complaint_pdf(case_dir: Path) -> str:
        """Find and copy complaint PDF to data/pdfs/, return relative path."""
        for pat in ['*complaint*.pdf', '*enforcement*.pdf', '*.pdf']:
            for pdf in case_dir.glob(pat):
                dest = PDF_DIR / f"{case_dir.name}_complaint.pdf"
                if not dest.exists():
                    shutil.copy2(pdf, dest)
                return f"data/pdfs/{case_dir.name}_complaint.pdf"
        return ""

    def _build_case_bg(meta, market, case_id, case_dir, scenario="phase1"):
        """Build neutral case background. scenario='phase1' includes the AI-assistant line,
        'phase2' includes a phase-2-appropriate line, None omits the scenario."""
        # Try loading background.json
        bg_file = case_dir / "background.json"
        bg_data = {}
        if bg_file.exists():
            import json as _json
            with open(bg_file, encoding="utf-8") as _f:
                bg_data = _json.load(_f)

        name = bg_data.get("audit_target") or meta.get("subject_name", case_id)
        industry = bg_data.get("industry", "")
        period = bg_data.get("audit_period", "") or ", ".join(
            f"{fr.get('fiscal_year','')} {fr.get('report_type','')}" for fr in meta.get("fraudulent_reports", [])
        )
        bg_text = bg_data.get("project_background", "")

        # For CN fallback
        if not bg_data and market != "US":
            r = meta.get("_cn_row", {})
            name = r.get("CoFullName", case_id) if not bg_data else name
            reports_raw = str(r.get("Report", ""))
            period = ", ".join(list(dict.fromkeys(
                s.strip() for s in reports_raw.replace(";", "\n").split("\n") if s.strip()
            ))[:6])

        industry_html = f'<div class="case-bg-row"><span class="case-bg-label">所属行业</span><span class="case-bg-value">{industry}</span></div>' if industry else ""
        bg_html = f'<div class="case-bg-narrative">{bg_text}</div>' if bg_text else ""

        return f"""<div class="case-bg">
  <div class="case-bg-header">审计项目背景</div>
  <div class="case-bg-grid">
    <div class="case-bg-row"><span class="case-bg-label">审计对象</span><span class="case-bg-value">{name}</span></div>
    <div class="case-bg-row"><span class="case-bg-label">审计期间</span><span class="case-bg-value">{period}</span></div>
    {industry_html}
  </div>
  {bg_html}
""" + (
            """  <div class="case-bg-scenario">
    <p><strong>情境模拟：</strong>请想象您是该项目的审计合伙人。在初步实质性测试阶段，您的 AI 助手对该公司这段时期的财报进行了交叉扫描，并向您提交了以下异常预警。请基于您的专业判断，评估该预警是否具有逻辑上的合理性。</p>
  </div>""" if scenario == "phase1" else
            """  <div class="case-bg-scenario">
    <p>请基于上述项目背景，结合左侧财务报告文件，在独立分析阶段尽可能多地识别该审计期间内可能存在的舞弊风险点与异常科目迹象。</p>
  </div>""" if scenario == "phase2" else ""
        ) + """</div>"""

    # ---- Build Phase 1 data ----
    phase1_cases = []

    for case_dir in p1_cn_dirs:
        meta = load_case_meta(case_dir, "CN")
        parsed = load_agent_output(case_dir)
        complaint = load_complaint_text(case_dir)
        phase1_cases.append({
            "id": case_dir.name,
            "market": "CN",
            "typeDesc": meta.get("_cn_row", {}).get("ViolationType", "CN Case") if isinstance(meta.get("_cn_row"), dict) else "CN Case",
            "pdfPath": _copy_complaint_pdf(case_dir),
            "caseBackground": _build_case_bg(meta, "CN", case_dir.name, case_dir),
            "enforcementHtml": build_cn_enforcement_html(meta),
            "agentOutputHtml": build_agent_output_html(parsed),
        })

    for case_dir in p1_us_dirs:
        meta = load_case_meta(case_dir, "US")
        parsed = load_agent_output(case_dir)
        complaint = load_complaint_text(case_dir)
        phase1_cases.append({
            "id": case_dir.name,
            "market": "US",
            "pdfPath": _copy_complaint_pdf(case_dir),
            "caseBackground": _build_case_bg(meta, "US", case_dir.name, case_dir),
            "typeDesc": ", ".join(
                f"{ft.get('type_l1','')}.{ft.get('type_l2','')}"
                for ft in meta.get("fraud_types", [])
            ) or "US Case",
            "enforcementHtml": build_us_enforcement_html(meta, complaint),
            "agentOutputHtml": build_agent_output_html(parsed),
        })

    js1 = "// Auto-generated Phase 1 case data\nwindow.PHASE1_CASES = " + json.dumps(phase1_cases, ensure_ascii=False, indent=2) + ";\n"
    (OUT_DIR / "phase1_data.js").write_text(js1, encoding="utf-8")
    print(f"Phase 1: {len(phase1_cases)} cases ({len(p1_cn_dirs)} CN + {len(p1_us_dirs)} US)")

    # ---- Build Phase 2 data ----
    phase2_data = {"cn": [], "us": []}

    for case_dir in p2_cn_dirs:
        meta = load_case_meta(case_dir, "CN")
        parsed = load_agent_output(case_dir)
        reports = load_reports(case_dir)
        phase2_data["cn"].append({
            "id": f"CN-P2-{case_dir.name}",
            "caseId": case_dir.name,
            "caseBackground": _build_case_bg(meta, "CN", case_dir.name, case_dir, "phase2"),
            "agentOutputHtml": build_agent_output_html(parsed),
            "reportDisplayHtml": build_report_display_html(reports, case_dir.name),
        })

    for case_dir in p2_us_dirs:
        meta = load_case_meta(case_dir, "US")
        parsed = load_agent_output(case_dir)
        reports = load_reports(case_dir)
        phase2_data["us"].append({
            "id": f"US-P2-{case_dir.name}",
            "caseId": case_dir.name,
            "caseBackground": _build_case_bg(meta, "US", case_dir.name, case_dir, "phase2"),
            "agentOutputHtml": build_agent_output_html(parsed),
            "reportDisplayHtml": build_report_display_html(reports, case_dir.name),
        })

    js2 = "// Auto-generated Phase 2 case data\nwindow.PHASE2_CASES = " + json.dumps(phase2_data, ensure_ascii=False, indent=2) + ";\n"
    (OUT_DIR / "phase2_data.js").write_text(js2, encoding="utf-8")
    print(f"Phase 2: {len(phase2_data['cn'])} CN + {len(phase2_data['us'])} US")


if __name__ == "__main__":
    generate()
    print("Done. Open index.html to start.")
