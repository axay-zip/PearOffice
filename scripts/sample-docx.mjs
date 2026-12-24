// Builds a small DOCX containing the features the round-trip checks look for. All content is made up.
import { crc32, deflateSync } from "node:zlib";
import { strToU8, zipSync } from "fflate";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// A 20 x 10 solid blue PNG.
function createPng(width = 20, height = 10, colour = [10, 102, 214]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8); // 8 bits per channel, RGB.
  const row = Buffer.from([0, ...Array(width).fill(colour).flat()]);
  const pixels = deflateSync(Buffer.concat(Array(height).fill(row)));
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

const run = (text, properties = "") => `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const paragraph = (content, properties = "") => `<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
const cell = (text) => `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${paragraph(run(text))}</w:tc>`;
const change = 'w:id="90" w:author="Sample Reviewer" w:date="2026-01-01T00:00:00Z"';

const picture =
  `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
  `<wp:extent cx="914400" cy="457200"/><wp:docPr id="1" name="Picture 1" descr="Sample picture"/>` +
  `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
  `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
  `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
  `<pic:nvPicPr><pic:cNvPr id="1" name="sample.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
  `<pic:blipFill><a:blip r:embed="rId4"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
  `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="457200"/></a:xfrm>` +
  `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

const body = [
  paragraph(run("Sample report"), '<w:pStyle w:val="Heading1"/>'),
  paragraph(run("Make this sentence bold.")),
  paragraph(run("This text is ") + run("italic", "<w:i/>") + run(" and ") + run("red", '<w:color w:val="C00000"/>') + run(".")),
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>` +
    `<w:tr>${cell("Item")}${cell("Amount")}</w:tr><w:tr>${cell("Paper")}${cell("12")}</w:tr></w:tbl>`,
  paragraph(picture),
  paragraph(
    `<w:commentRangeStart w:id="0"/>${run("Commented text")}<w:commentRangeEnd w:id="0"/>` +
      `<w:r><w:commentReference w:id="0"/></w:r>`,
  ),
  paragraph(
    run("Tracked: ") + `<w:ins ${change}>${run("added")}</w:ins>` +
      `<w:del ${change.replace("90", "91")}><w:r><w:delText>removed</w:delText></w:r></w:del>`,
  ),
  paragraph(run("Footnote here") + `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>`),
].join("");

const style = (type, id, name, extra = "", flags = "") =>
  `<w:style w:type="${type}" w:styleId="${id}"${flags}><w:name w:val="${name}"/>${extra}</w:style>`;
const borders = ["top", "left", "bottom", "right", "insideH", "insideV"]
  .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join("");

const files = {
  "[Content_Types].xml":
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>` +
    `<Override PartName="/word/document.xml" ContentType="${TYPE}document.main+xml"/>` +
    ["styles", "comments", "footnotes"].map((part) => `<Override PartName="/word/${part}.xml" ContentType="${TYPE}${part}+xml"/>`).join("") +
    `<Override PartName="/word/header1.xml" ContentType="${TYPE}header+xml"/></Types>`,
  "_rels/.rels": `<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
  "word/_rels/document.xml.rels":
    `<Relationships xmlns="${REL}">` +
    [["styles", "styles.xml"], ["comments", "comments.xml"], ["footnotes", "footnotes.xml"], ["image", "media/sample.png"], ["header", "header1.xml"]]
      .map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${R}/${type}" Target="${target}"/>`).join("") +
    `</Relationships>`,
  "word/document.xml":
    `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body}` +
    `<w:sectPr><w:headerReference w:type="default" r:id="rId5"/><w:pgSz w:w="12240" w:h="15840"/>` +
    `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  "word/styles.xml":
    `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>` +
    style("paragraph", "Normal", "Normal", "", ' w:default="1"') +
    style("paragraph", "Heading1", "heading 1", '<w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:sz w:val="40"/></w:rPr>') +
    style("table", "TableNormal", "Normal Table", "", ' w:default="1"') +
    style("table", "TableGrid", "Table Grid", `<w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${borders}</w:tblBorders></w:tblPr>`) +
    `</w:styles>`,
  "word/comments.xml": `<w:comments xmlns:w="${W}"><w:comment w:id="0" w:author="Sample Reviewer" w:date="2026-01-01T00:00:00Z" w:initials="SR">${paragraph(run("Sample comment"))}</w:comment></w:comments>`,
  "word/footnotes.xml":
    `<w:footnotes xmlns:w="${W}"><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>` +
    `<w:footnote w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>` +
    `<w:footnote w:id="2">${paragraph(run("Sample footnote"))}</w:footnote></w:footnotes>`,
  "word/header1.xml": `<w:hdr xmlns:w="${W}">${paragraph(run("Sample header"))}</w:hdr>`,
};

export function createSampleDocx() {
  const entries = Object.entries(files).map(([name, xml]) => [name, strToU8(XML + xml)]);
  return zipSync({ ...Object.fromEntries(entries), "word/media/sample.png": new Uint8Array(createPng()) });
}
