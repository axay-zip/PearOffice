// Generates valid OOXML (.xlsx) starter workbooks for all 8 Tables templates using fflate (MIT).
import { strToU8, zipSync } from "fflate";
import { TABLES_TEMPLATES } from "./tables-templates.mjs";

const esc = (s) =>
  String(s).replace(/[<>&"']/g, (ch) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
  })[ch]);

const colLetter = (i) => {
  let s = "";
  let n = i;
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
};

function buildSheetXml(rows) {
  const rowXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellXml = cells
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : "";
          if (val === null || val === undefined || val === "") return "";
          if (typeof val === "object" && val.formula) {
            return `<c r="${ref}"${styleAttr}><f>${esc(val.formula)}</f><v>${val.value ?? 0}</v></c>`;
          }
          if (typeof val === "number") {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${esc(val)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowNum}">${cellXml}</row>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols>
    <col min="1" max="1" width="24" customWidth="1"/>
    <col min="2" max="5" width="16" customWidth="1"/>
  </cols>
  <sheetData>${rowXml}</sheetData>
</worksheet>`;
}

function templateRows(id) {
  switch (id) {
    case "personal-budget":
      return [
        ["Category", "Planned", "Actual", "Difference"],
        ["Housing", 1400, 1400, { formula: "B2-C2", value: 0 }],
        ["Groceries", 450, 412, { formula: "B3-C3", value: 38 }],
        ["Utilities", 180, 165, { formula: "B4-C4", value: 15 }],
        ["Transport", 160, 190, { formula: "B5-C5", value: -30 }],
        ["Savings", 500, 500, { formula: "B6-C6", value: 0 }],
        ["Total", { formula: "SUM(B2:B6)", value: 2690 }, { formula: "SUM(C2:C6)", value: 2667 }, { formula: "SUM(D2:D6)", value: 23 }],
      ];
    case "invoice":
      return [
        ["Description", "Quantity", "Rate", "Amount"],
        ["Design & Prototyping", 12, 120, { formula: "B2*C2", value: 1440 }],
        ["Engineering Sprint", 20, 140, { formula: "B3*C3", value: 2800 }],
        ["QA & Release Prep", 6, 100, { formula: "B4*C4", value: 600 }],
        ["Total", "", "", { formula: "SUM(D2:D4)", value: 4840 }],
      ];
    case "expense-tracker":
      return [
        ["Date", "Category", "Description", "Amount"],
        ["2026-12-01", "Groceries", "Fresh market", 64.5],
        ["2026-12-03", "Transport", "Transit pass", 48],
        ["2026-12-05", "Utilities", "Internet service", 59.99],
        ["Total", "", "", { formula: "SUM(D2:D4)", value: 172.49 }],
      ];
    case "project-schedule":
      return [
        ["Task", "Owner", "Status", "Hours"],
        ["Research & Discovery", "Alex", "Done", 16],
        ["Interface Design", "Jordan", "In Progress", 24],
        ["Core Implementation", "Sam", "Planned", 40],
        ["Testing & Launch", "Team", "Planned", 12],
        ["Total Hours", "", "", { formula: "SUM(D2:D5)", value: 92 }],
      ];
    case "habit-checklist":
      return [
        ["Item", "Priority", "Due", "Done"],
        ["Finalize outline", "High", "Monday", "Yes"],
        ["Review draft notes", "Medium", "Wednesday", "No"],
        ["Share preview link", "High", "Friday", "No"],
      ];
    case "gradebook":
      return [
        ["Assignment", "Weight", "Score", "Weighted"],
        ["Quiz 1", 0.2, 92, { formula: "B2*C2", value: 18.4 }],
        ["Midterm", 0.3, 88, { formula: "B3*C3", value: 26.4 }],
        ["Final Project", 0.5, 95, { formula: "B4*C4", value: 47.5 }],
        ["Total", { formula: "SUM(B2:B4)", value: 1 }, "", { formula: "SUM(D2:D4)", value: 92.3 }],
      ];
    case "sales-summary":
      return [
        ["Quarter", "Revenue", "Cost", "Profit"],
        ["Q1", 42000, 26000, { formula: "B2-C2", value: 16000 }],
        ["Q2", 48500, 28000, { formula: "B3-C3", value: 20500 }],
        ["Q3", 53200, 30500, { formula: "B4-C4", value: 22700 }],
        ["Q4", 61000, 33000, { formula: "B5-C5", value: 28000 }],
        ["Total", { formula: "SUM(B2:B5)", value: 204700 }, { formula: "SUM(C2:C5)", value: 117500 }, { formula: "SUM(D2:D5)", value: 87200 }],
      ];
    default:
      return [
        ["", "A", "B", "C", "D"],
        [1, "", "", "", ""],
        [2, "", "", "", ""],
        [3, "", "", "", ""],
      ];
  }
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const WORKBOOK_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet 1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><color rgb="FF1D1D1F"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF1D1D1F"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF2F3F5"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD8D8DD"/></left>
      <right style="thin"><color rgb="FFD8D8DD"/></right>
      <top style="thin"><color rgb="FFD8D8DD"/></top>
      <bottom style="thin"><color rgb="FFD8D8DD"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;

export function buildTablesXlsx(templateId = "blank") {
  const tpl = TABLES_TEMPLATES.find((t) => t.id === templateId) || TABLES_TEMPLATES[0];
  return {
    name: `${tpl.name}.xlsx`,
    template: tpl,
    data: zipSync({
      "[Content_Types].xml": strToU8(CONTENT_TYPES),
      "_rels/.rels": strToU8(ROOT_RELS),
      "xl/workbook.xml": strToU8(WORKBOOK_XML),
      "xl/_rels/workbook.xml.rels": strToU8(WORKBOOK_RELS),
      "xl/styles.xml": strToU8(STYLES_XML),
      "xl/worksheets/sheet1.xml": strToU8(buildSheetXml(templateRows(tpl.id))),
    }),
  };
}
