// Generates valid, polished OOXML (.docx) starter documents for all 12 Write templates.
// Uses fflate (MIT) and zero external assets, fonts, or copied templates.
import { strToU8, zipSync } from "fflate";
import { WRITE_TEMPLATES } from "./index.mjs";

const esc = (text) =>
  String(text).replace(/[<>&"']/g, (ch) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    '"': "&quot;",
    "'": "&apos;",
  })[ch]);

const p = (text, { style, bold, italic, color, sizePt, spaceAfter = 140 } = {}) => {
  const pPr = [
    style ? `<w:pStyle w:val="${style}"/>` : "",
    `<w:spacing w:after="${spaceAfter}" w:line="276" w:lineRule="auto"/>`,
  ].join("");
  const rPr = [
    bold ? "<w:b/>" : "",
    italic ? "<w:i/>" : "",
    color ? `<w:color w:val="${color.replace("#", "")}"/>` : "",
    sizePt ? `<w:sz w:val="${Math.round(sizePt * 2)}"/><w:szCs w:val="${Math.round(sizePt * 2)}"/>` : "",
  ].join("");
  return `<w:p><w:pPr>${pPr}</w:pPr><w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
};

const emptyP = () => `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>`;

const simpleTable = (rows) => {
  const rowXml = rows
    .map((cells, rIdx) => {
      const cellXml = cells
        .map((cell) => {
          const fill = rIdx === 0 ? `<w:shd w:val="clear" w:color="auto" w:fill="F2F2F5"/>` : "";
          const b = rIdx === 0 ? "<w:b/>" : "";
          return (
            `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${fill}</w:tcPr>` +
            `<w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr>` +
            `<w:r><w:rPr>${b}<w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(cell)}</w:t></w:r></w:p></w:tc>`
          );
        })
        .join("");
      return `<w:tr>${cellXml}</w:tr>`;
    })
    .join("");
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:color="D8D8DD"/>` +
    `<w:bottom w:val="single" w:sz="4" w:color="D8D8DD"/>` +
    `<w:insideH w:val="single" w:sz="4" w:color="E4E4E8"/>` +
    `<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>` +
    `</w:tblBorders></w:tblPr>${rowXml}</w:tbl>`
  );
};

function templateBody(id, accent) {
  switch (id) {
    case "blank":
    case "blank-landscape":
      return emptyP();
    case "note-taking":
      return [
        p("Notes", { style: "Title", color: accent }),
        p("Date & Topic", { style: "Subtitle", color: "5F6066" }),
        p("Key Takeaways", { style: "Heading1" }),
        p("• First important point", { spaceAfter: 80 }),
        p("• Second important point", { spaceAfter: 80 }),
        p("• Action item or follow-up", { spaceAfter: 160 }),
        p("Details", { style: "Heading1" }),
        p("Start writing your notes here."),
      ].join("");
    case "essay":
      return [
        p("Your Essay Title", { style: "Title", color: accent }),
        p("Author Name · Course or Publication · Date", { style: "Subtitle", color: "5F6066", spaceAfter: 240 }),
        p("Introduction", { style: "Heading1" }),
        p("Begin with a clear opening paragraph that introduces your topic and frames your main argument."),
        p("Main Analysis", { style: "Heading1" }),
        p("Develop your supporting points across well-structured paragraphs with concrete evidence."),
        p("Conclusion", { style: "Heading1" }),
        p("Summarize your argument and leave the reader with a thoughtful closing note."),
      ].join("");
    case "report":
    case "proposal":
      return [
        p(id === "report" ? "Project Report" : "Project Proposal", { style: "Title", color: accent }),
        p("Prepared for Stakeholder Team · Quarter", { style: "Subtitle", color: "5F6066", spaceAfter: 240 }),
        p("Executive Summary", { style: "Heading1" }),
        p("Provide a concise overview of goals, current progress, and recommended next steps."),
        p("Summary Table", { style: "Heading2" }),
        simpleTable([
          ["Milestone", "Owner", "Status"],
          ["Research & Scope", "Team A", "Complete"],
          ["Prototype", "Team B", "In Progress"],
          ["Review & Release", "Team A", "Planned"],
        ]),
        emptyP(),
        p("Next Steps", { style: "Heading1" }),
        p("Outline immediate priorities, owners, and target dates."),
      ].join("");
    case "meeting-notes":
      return [
        p("Meeting Agenda", { style: "Title", color: accent }),
        p("Date · Time · Location / Link", { style: "Subtitle", color: "5F6066" }),
        p("Attendees", { style: "Heading2" }),
        p("Add participant names here."),
        p("Agenda Items", { style: "Heading1" }),
        p("1. Review last week's action items", { spaceAfter: 80 }),
        p("2. Updates on key milestones", { spaceAfter: 80 }),
        p("3. Decisions needed & open questions", { spaceAfter: 160 }),
        p("Action Items", { style: "Heading1" }),
        simpleTable([
          ["Action", "Owner", "Due"],
          ["Share updated draft", "Alex", "Friday"],
          ["Confirm schedule", "Jordan", "Monday"],
        ]),
      ].join("");
    case "letter":
    case "cover-letter":
      return [
        p("Your Name", { bold: true, sizePt: 14, color: accent, spaceAfter: 40 }),
        p("City, State · email@example.com · (555) 010-0199", { sizePt: 9.5, color: "5F6066", spaceAfter: 280 }),
        p("December 25, 2026", { spaceAfter: 200 }),
        p(id === "cover-letter" ? "Hiring Manager" : "Recipient Name", { bold: true, spaceAfter: 20 }),
        p("Organisation Name", { color: "5F6066", spaceAfter: 220 }),
        p(id === "cover-letter" ? "Dear Hiring Manager," : "Dear Recipient,", { spaceAfter: 160 }),
        p("Write a clear, concise opening paragraph explaining the purpose of your letter."),
        p("Add supporting details in one or two short, focused paragraphs."),
        p("Thank the reader for their time and close with a clear next step.", { spaceAfter: 240 }),
        p("Sincerely,", { spaceAfter: 280 }),
        p("Your Name", { bold: true }),
      ].join("");
    case "resume":
      return [
        p("Full Name", { style: "Title", color: accent, spaceAfter: 40 }),
        p("Role Title · City · email@example.com · portfolio.example", { sizePt: 10, color: "5F6066", spaceAfter: 220 }),
        p("Experience", { style: "Heading1" }),
        p("Senior Product Designer — Example Co.", { bold: true, spaceAfter: 20 }),
        p("2023 – Present", { italic: true, sizePt: 10, color: "5F6066", spaceAfter: 80 }),
        p("• Led cross-functional design initiatives across desktop and web platforms.", { spaceAfter: 60 }),
        p("• Built accessible component systems used by engineering teams.", { spaceAfter: 180 }),
        p("Education", { style: "Heading1" }),
        p("B.S. in Computer Science — Example University", { bold: true, spaceAfter: 40 }),
        p("Skills", { style: "Heading1" }),
        p("Design Systems · Accessibility · Prototyping · Technical Writing"),
      ].join("");
    case "newsletter":
      return [
        p("TEAM NEWSLETTER", { sizePt: 9.5, bold: true, color: accent, spaceAfter: 40 }),
        p("Monthly Highlights", { style: "Title", spaceAfter: 40 }),
        p("Issue 12 · News, launches and upcoming events", { style: "Subtitle", color: "5F6066", spaceAfter: 240 }),
        p("Featured Update", { style: "Heading1", color: accent }),
        p("Share the headline story from this month, why it matters, and how people can get involved."),
        p("Around the Team", { style: "Heading2" }),
        p("• Completed key milestone ahead of schedule", { spaceAfter: 80 }),
        p("• Welcomed new contributors to the project", { spaceAfter: 80 }),
        p("• Upcoming design review scheduled next Tuesday"),
      ].join("");
    case "journal":
      return [
        p("Daily Journal", { style: "Title", color: accent, spaceAfter: 40 }),
        p("Friday, December 25, 2026", { style: "Subtitle", color: "5F6066", spaceAfter: 220 }),
        p("Top Priorities", { style: "Heading2" }),
        p("• Focus task one", { spaceAfter: 80 }),
        p("• Focus task two", { spaceAfter: 180 }),
        p("Reflection", { style: "Heading2" }),
        p("Capture notes, ideas, and highlights from the day."),
      ].join("");
    case "business-plan":
      return [
        p("Business Plan", { style: "Title", color: accent }),
        p("Company Name · Strategy & Financial Outlook", { style: "Subtitle", color: "5F6066", spaceAfter: 220 }),
        p("Executive Overview", { style: "Heading1" }),
        p("Summarize the problem, your solution, target customers, and long-term vision."),
        p("Market & Positioning", { style: "Heading1" }),
        p("Describe audience segments, competitive advantage, and go-to-market channels."),
        p("Key Milestones", { style: "Heading2" }),
        simpleTable([
          ["Quarter", "Objective", "Target Metric"],
          ["Q1", "Validate prototype", "50 beta users"],
          ["Q2", "Public launch", "1,000 active accounts"],
          ["Q3", "Scale revenue", "Breakeven run-rate"],
        ]),
      ].join("");
    case "press-release":
      return [
        p("FOR IMMEDIATE RELEASE", { sizePt: 9.5, bold: true, color: accent, spaceAfter: 40 }),
        p("Headline Announcing Your Major Milestone", { style: "Title", spaceAfter: 40 }),
        p("CITY, DATE — Concise subheadline summarizing the impact", { style: "Subtitle", color: "5F6066", spaceAfter: 200 }),
        p("Opening paragraph covering who, what, when, where, and why in plain language."),
        p("“Include a brief, memorable quote from a team lead or partner here.”", { italic: true, color: "455A64", spaceAfter: 180 }),
        p("About the Team", { style: "Heading2" }),
        p("Short boilerplate description and media contact details."),
      ].join("");
    case "invoice-doc":
      return [
        p("INVOICE", { style: "Title", color: accent, spaceAfter: 40 }),
        p("Invoice #1042 · Issued Dec 25, 2026 · Due in 30 days", { style: "Subtitle", color: "5F6066", spaceAfter: 200 }),
        p("Bill To: Client Organisation", { bold: true, spaceAfter: 160 }),
        simpleTable([
          ["Service", "Qty / Hrs", "Amount"],
          ["Product Design", "10 hrs", "$1,200.00"],
          ["Implementation", "18 hrs", "$2,520.00"],
          ["Total Due", "", "$3,720.00"],
        ]),
        emptyP(),
        p("Payment Terms", { style: "Heading2" }),
        p("Bank transfer or check payable within 30 calendar days. Thank you for your business."),
      ].join("");
    case "academic-paper":
      return [
        p("Title of Research Paper", { style: "Title", color: accent, spaceAfter: 40 }),
        p("Author Name · Department · Institution", { style: "Subtitle", color: "5F6066", spaceAfter: 200 }),
        p("Abstract", { style: "Heading2" }),
        p("Concise 150–250 word summary of the research question, methodology, and principal findings."),
        p("1. Introduction", { style: "Heading1" }),
        p("Provide background context and clearly state your hypothesis or thesis."),
        p("2. Methodology", { style: "Heading1" }),
        p("Detail experimental design, datasets, tools, and evaluation criteria."),
        p("3. Results & Discussion", { style: "Heading1" }),
        p("Present key observations and interpret their significance."),
        p("References", { style: "Heading1" }),
        p("[1] Author, A. (2026). Title of Source. Journal Name."),
      ].join("");
    case "flyer":
      return [
        p("YOU'RE INVITED", { sizePt: 10, bold: true, color: accent, spaceAfter: 40 }),
        p("Community Showcase", { style: "Title", spaceAfter: 60 }),
        p("Saturday, January 16 · 6:00 PM · Main Hall", { style: "Subtitle", color: "5F6066", spaceAfter: 200 }),
        p("Join us for live demos, short talks, and refreshments with neighbors and makers."),
        p("Highlights", { style: "Heading2", color: accent }),
        p("• Doors open at 5:30 PM", { spaceAfter: 80 }),
        p("• Keynote & Q&A at 6:15 PM", { spaceAfter: 80 }),
        p("• Free entry — RSVP at example.org"),
      ].join("");
    case "recipe-card":
      return [
        p("Homemade Herb Focaccia", { style: "Title", color: accent, spaceAfter: 40 }),
        p("Prep: 20 min · Rise: 2 hr · Bake: 25 min · Serves 8", { style: "Subtitle", color: "5F6066", spaceAfter: 200 }),
        p("Ingredients", { style: "Heading1" }),
        p("• 500 g bread flour", { spaceAfter: 60 }),
        p("• 380 ml warm water", { spaceAfter: 60 }),
        p("• 10 g fine salt & 7 g instant yeast", { spaceAfter: 60 }),
        p("• Olive oil, rosemary & flaky sea salt", { spaceAfter: 160 }),
        p("Instructions", { style: "Heading1" }),
        p("1. Mix flour, water, yeast, and salt until shaggy; rest 30 minutes.", { spaceAfter: 80 }),
        p("2. Fold gently, transfer to an oiled pan, and proof until bubbly.", { spaceAfter: 80 }),
        p("3. Dimple with oiled fingers, top with rosemary, and bake at 220°C until golden."),
      ].join("");
    default:
      return emptyP();
  }
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:color w:val="1D1D1F"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:sz w:val="26"/><w:color w:val="5F6066"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:pPr><w:spacing w:before="140" w:after="60"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:rPr><w:i/><w:sz w:val="18"/><w:color w:val="5F6066"/></w:rPr></w:style>
</w:styles>`;

/**
 * Creates a valid DOCX buffer for any template id in WRITE_TEMPLATES.
 */
export function buildTemplateDocx(templateId = "blank") {
  const tpl = WRITE_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new Error(`Unknown Write template: ${templateId}`);
  const isLandscape = tpl.id === "blank-landscape";
  const sectPr = isLandscape
    ? `<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`
    : `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${templateBody(tpl.id, tpl.accent)}${sectPr}</w:body></w:document>`;

  return {
    name: `${tpl.name}.docx`,
    data: zipSync({
      "[Content_Types].xml": strToU8(CONTENT_TYPES),
      "_rels/.rels": strToU8(ROOT_RELS),
      "word/_rels/document.xml.rels": strToU8(DOC_RELS),
      "word/styles.xml": strToU8(STYLES_XML),
      "word/document.xml": strToU8(documentXml),
    }),
  };
}
