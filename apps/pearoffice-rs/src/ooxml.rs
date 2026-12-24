// Pure-Rust OOXML reader & writer for DOCX, PPTX, and XLSX using zip + quick-xml.

use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;

use quick_xml::events::Event;
use quick_xml::Reader;
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

use crate::formula::{col_label, eval_formula_num, parse_cell_ref};
use crate::model::{
    PaperSize, ParaStyle, SheetData, SlideData, SlideLayout, StageDeck, TablesWorkbook,
    TransitionKind, WriteBlock, WriteDoc,
};

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn hex(rgb: [u8; 3]) -> String {
    format!("{:02X}{:02X}{:02X}", rgb[0], rgb[1], rgb[2])
}

fn write_zip_entry(zip: &mut ZipWriter<File>, name: &str, body: &str) -> Result<(), String> {
    zip.start_file(name, SimpleFileOptions::default())
        .map_err(|e| e.to_string())?;
    zip.write_all(body.as_bytes()).map_err(|e| e.to_string())
}

// ---------- DOCX (Write) ----------

pub fn save_docx(doc: &WriteDoc, path: &Path) -> Result<(), String> {
    let file = File::create(path).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(file);

    write_zip_entry(
        &mut zip,
        "[Content_Types].xml",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "_rels/.rels",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "word/_rels/document.xml.rels",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "word/styles.xml",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="56"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:rPr><w:sz w:val="28"/><w:color w:val="5F6066"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:rPr><w:i/><w:sz w:val="20"/><w:color w:val="5F6066"/></w:rPr></w:style>
</w:styles>"#,
    )?;

    let mut body = String::new();
    for b in &doc.blocks {
        let mut rpr = String::new();
        if b.bold { rpr.push_str("<w:b/>"); }
        if b.italic { rpr.push_str("<w:i/>"); }
        if b.underline { rpr.push_str(r#"<w:u w:val="single"/>"#); }
        if b.strike { rpr.push_str("<w:strike/>"); }
        rpr.push_str(&format!(r#"<w:color w:val="{}"/>"#, hex(b.color)));
        let half_pt = (b.font_size * 2.0).round() as u32;
        rpr.push_str(&format!(r#"<w:sz w:val="{half_pt}"/>"#));
        let prefix = if b.bullet { "• " } else { "" };
        body.push_str(&format!(
            r#"<w:p><w:pPr><w:pStyle w:val="{}"/></w:pPr><w:r><w:rPr>{rpr}</w:rPr><w:t xml:space="preserve">{prefix}{}</w:t></w:r></w:p>"#,
            b.style.ooxml_id(),
            esc(&b.text)
        ));
    }

    let (w, h) = match doc.paper_size {
        PaperSize::Letter => (12240, 15840),
        PaperSize::A4 => (11906, 16838),
        PaperSize::Legal => (12240, 20160),
    };
    let (pw, ph, orient) = if doc.landscape {
        (h, w, r#" w:orient="landscape""#)
    } else {
        (w, h, "")
    };
    let [mt, mr, mb, ml] = doc.margin_in.map(|i| (i * 1440.0).round() as i32);
    let document_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}<w:sectPr><w:pgSz w:w="{pw}" w:h="{ph}"{orient}/><w:pgMar w:top="{mt}" w:right="{mr}" w:bottom="{mb}" w:left="{ml}"/></w:sectPr></w:body></w:document>"#
    );
    write_zip_entry(&mut zip, "word/document.xml", &document_xml)?;
    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_docx(path: &Path) -> Result<WriteDoc, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut zip = ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut xml = String::new();
    zip.by_name("word/document.xml")
        .map_err(|e| e.to_string())?
        .read_to_string(&mut xml)
        .map_err(|e| e.to_string())?;

    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(false);
    let mut buf = Vec::new();
    let mut blocks = Vec::new();
    let mut cur_text = String::new();
    let mut cur_style = ParaStyle::Body;
    let mut cur_bold = false;
    let mut cur_italic = false;
    let mut in_p = false;
    let mut in_t = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => match e.name().as_ref() {
                b"w:p" => {
                    in_p = true;
                    cur_text.clear();
                    cur_style = ParaStyle::Body;
                    cur_bold = false;
                    cur_italic = false;
                }
                b"w:t" => in_t = true,
                b"w:b" => cur_bold = true,
                b"w:i" => cur_italic = true,
                b"w:pStyle" => {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"w:val" {
                            cur_style = ParaStyle::from_ooxml(&String::from_utf8_lossy(&attr.value));
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                b"w:b" => cur_bold = true,
                b"w:i" => cur_italic = true,
                b"w:pStyle" => {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"w:val" {
                            cur_style = ParaStyle::from_ooxml(&String::from_utf8_lossy(&attr.value));
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Text(e)) if in_t && in_p => {
                if let Ok(t) = e.unescape() {
                    cur_text.push_str(&t);
                }
            }
            Ok(Event::End(e)) => match e.name().as_ref() {
                b"w:t" => in_t = false,
                b"w:p" => {
                    in_p = false;
                    let mut b = WriteBlock::new(cur_text.clone(), cur_style);
                    if cur_bold { b.bold = true; }
                    if cur_italic { b.italic = true; }
                    blocks.push(b);
                }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(err) => return Err(err.to_string()),
            _ => {}
        }
        buf.clear();
    }

    if blocks.is_empty() {
        blocks.push(WriteBlock::new("", ParaStyle::Body));
    }
    let title = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Document.docx".into());

    Ok(WriteDoc {
        title,
        blocks,
        active_block: 0,
        paper_size: PaperSize::Letter,
        landscape: false,
        margin_in: [0.75, 0.75, 0.75, 0.75],
        columns: 1,
        show_header: true,
        show_footer: true,
        header_text: String::new(),
        footer_text: String::new(),
        show_rulers: false,
        zoom: 1.0,
        comments: Vec::new(),
        file_path: Some(path.to_path_buf()),
        dirty: false,
    })
}

// ---------- PPTX (Stage) ----------

pub fn save_pptx(deck: &StageDeck, path: &Path) -> Result<(), String> {
    let file = File::create(path).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(file);

    let mut ct_slides = String::new();
    let mut pres_sids = String::new();
    let mut pres_rels = String::new();
    for (i, _) in deck.slides.iter().enumerate() {
        let n = i + 1;
        ct_slides.push_str(&format!(
            r#"<Override PartName="/ppt/slides/slide{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>"#
        ));
        pres_sids.push_str(&format!(r#"<p:sldId id="{}" r:id="rId{}"/>"#, 255 + n, n + 1));
        pres_rels.push_str(&format!(
            r#"<Relationship Id="rId{}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{n}.xml"/>"#,
            n + 1
        ));
    }

    write_zip_entry(
        &mut zip,
        "[Content_Types].xml",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  {ct_slides}
</Types>"#
        ),
    )?;
    write_zip_entry(
        &mut zip,
        "_rels/.rels",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>"#,
    )?;
    let (cx, cy) = if deck.widescreen { (12192000, 6858000) } else { (9144000, 6858000) };
    write_zip_entry(
        &mut zip,
        "ppt/presentation.xml",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>{pres_sids}</p:sldIdLst>
  <p:sldSz cx="{cx}" cy="{cy}"/>
</p:presentation>"#
        ),
    )?;
    write_zip_entry(
        &mut zip,
        "ppt/_rels/presentation.xml.rels",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  {pres_rels}
</Relationships>"#
        ),
    )?;
    write_zip_entry(
        &mut zip,
        "ppt/slideMasters/slideMaster1.xml",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "ppt/slideMasters/_rels/slideMaster1.xml.rels",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "ppt/slideLayouts/slideLayout1.xml",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sldLayout>"#,
    )?;

    for (i, slide) in deck.slides.iter().enumerate() {
        let n = i + 1;
        let xml = format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="{}"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
      <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="1800000"/><a:ext cx="10363200" cy="1100000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr sz="4400" b="1"><a:solidFill><a:srgbClr val="{}"/></a:solidFill></a:rPr><a:t>{}</a:t></a:r></a:p></p:txBody></p:sp>
      <p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="3200000"/><a:ext cx="9600000" cy="2200000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr sz="2200"><a:solidFill><a:srgbClr val="{}"/></a:solidFill></a:rPr><a:t>{}</a:t></a:r></a:p></p:txBody></p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>"#,
            hex(slide.bg),
            hex(slide.ink),
            esc(&slide.title),
            hex(slide.muted),
            esc(&slide.body),
        );
        write_zip_entry(&mut zip, &format!("ppt/slides/slide{n}.xml"), &xml)?;
        write_zip_entry(
            &mut zip,
            &format!("ppt/slides/_rels/slide{n}.xml.rels"),
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>"#,
        )?;
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_pptx(path: &Path) -> Result<StageDeck, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut zip = ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut slide_names: Vec<String> = zip
        .file_names()
        .filter(|n| n.starts_with("ppt/slides/slide") && n.ends_with(".xml"))
        .map(String::from)
        .collect();
    slide_names.sort();

    let mut slides = Vec::new();
    for name in slide_names {
        let mut xml = String::new();
        zip.by_name(&name)
            .map_err(|e| e.to_string())?
            .read_to_string(&mut xml)
            .map_err(|e| e.to_string())?;
        let mut reader = Reader::from_str(&xml);
        let mut buf = Vec::new();
        let mut texts = Vec::new();
        let mut in_t = false;
        loop {
            match reader.read_event_into(&mut buf) {
                Ok(Event::Start(e)) if e.name().as_ref() == b"a:t" => in_t = true,
                Ok(Event::Text(e)) if in_t => {
                    if let Ok(t) = e.unescape() {
                        texts.push(t.into_owned());
                    }
                }
                Ok(Event::End(e)) if e.name().as_ref() == b"a:t" => in_t = false,
                Ok(Event::Eof) => break,
                _ => {}
            }
            buf.clear();
        }
        let title = texts.first().cloned().unwrap_or_else(|| "Slide".into());
        let body = if texts.len() > 1 {
            texts[1..].join("\n")
        } else {
            String::new()
        };
        slides.push(SlideData {
            title,
            body,
            notes: String::new(),
            layout: SlideLayout::TitleSubtitle,
            bg: [0x2B, 0x30, 0x3A],
            ink: [0xF0, 0xF2, 0xF5],
            muted: [0xAE, 0xB6, 0xC2],
            accent: [0x7A, 0xB8, 0xFF],
            show_title: true,
            show_body: true,
            show_number: false,
            transition: TransitionKind::None,
            transition_duration: 1.0,
        });
    }

    if slides.is_empty() {
        slides.push(SlideData {
            title: "Presentation Title".into(),
            body: "Subtitle".into(),
            notes: String::new(),
            layout: SlideLayout::TitleSubtitle,
            bg: [0xFF, 0xFF, 0xFF],
            ink: [0x1D, 0x1D, 0x1F],
            muted: [0x5F, 0x60, 0x66],
            accent: [0xB8, 0x6A, 0x00],
            show_title: true,
            show_body: true,
            show_number: false,
            transition: TransitionKind::None,
            transition_duration: 1.0,
        });
    }

    Ok(StageDeck {
        title: path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Presentation.pptx".into()),
        theme_name: "Imported".into(),
        slides,
        active_slide: 0,
        widescreen: true,
        auto_play: false,
        loop_show: false,
        file_path: Some(path.to_path_buf()),
        dirty: false,
    })
}

// ---------- XLSX (Tables) ----------

pub fn save_xlsx(wb: &TablesWorkbook, path: &Path) -> Result<(), String> {
    let file = File::create(path).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(file);

    let mut overrides = String::new();
    let mut sheet_tags = String::new();
    let mut sheet_rels = String::new();
    for (i, sheet) in wb.sheets.iter().enumerate() {
        let n = i + 1;
        overrides.push_str(&format!(
            r#"<Override PartName="/xl/worksheets/sheet{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"#
        ));
        sheet_tags.push_str(&format!(
            r#"<sheet name="{}" sheetId="{n}" r:id="rId{n}"/>"#,
            esc(&sheet.name)
        ));
        sheet_rels.push_str(&format!(
            r#"<Relationship Id="rId{n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{n}.xml"/>"#
        ));
    }

    write_zip_entry(
        &mut zip,
        "[Content_Types].xml",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  {overrides}
</Types>"#
        ),
    )?;
    write_zip_entry(
        &mut zip,
        "_rels/.rels",
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#,
    )?;
    write_zip_entry(
        &mut zip,
        "xl/workbook.xml",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{sheet_tags}</sheets></workbook>"#
        ),
    )?;
    write_zip_entry(
        &mut zip,
        "xl/_rels/workbook.xml.rels",
        &format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{sheet_rels}</Relationships>"#
        ),
    )?;

    for (i, sheet) in wb.sheets.iter().enumerate() {
        let mut data = String::new();
        for r in 0..sheet.rows {
            let mut row_cells = String::new();
            for c in 0..sheet.cols {
                let val = sheet.cells[r][c].trim();
                if val.is_empty() { continue; }
                let cell_ref = format!("{}{}", col_label(c), r + 1);
                if let Some(expr) = val.strip_prefix('=') {
                    let cached = eval_formula_num(sheet, expr, 0).unwrap_or(0.0);
                    row_cells.push_str(&format!(
                        r#"<c r="{cell_ref}"><f>{}</f><v>{cached}</v></c>"#,
                        esc(expr)
                    ));
                } else if let Ok(num) = val.parse::<f64>() {
                    row_cells.push_str(&format!(r#"<c r="{cell_ref}"><v>{num}</v></c>"#));
                } else {
                    row_cells.push_str(&format!(
                        r#"<c r="{cell_ref}" t="inlineStr"><is><t>{}</t></is></c>"#,
                        esc(val)
                    ));
                }
            }
            if !row_cells.is_empty() {
                data.push_str(&format!(r#"<row r="{}">{row_cells}</row>"#, r + 1));
            }
        }
        write_zip_entry(
            &mut zip,
            &format!("xl/worksheets/sheet{}.xml", i + 1),
            &format!(
                r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>{data}</sheetData></worksheet>"#
            ),
        )?;
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_xlsx(path: &Path) -> Result<TablesWorkbook, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut zip = ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut sheet = SheetData::new("Sheet 1", 12, 6, [0x1F, 0x7A, 0x44]);

    if let Ok(mut entry) = zip.by_name("xl/worksheets/sheet1.xml") {
        let mut xml = String::new();
        entry.read_to_string(&mut xml).map_err(|e| e.to_string())?;
        let mut reader = Reader::from_str(&xml);
        let mut buf = Vec::new();
        let mut cur_rc: Option<(usize, usize)> = None;
        let mut in_t = false;
        let mut in_f = false;
        let mut in_v = false;
        let mut has_f = false;

        loop {
            match reader.read_event_into(&mut buf) {
                Ok(Event::Start(e)) => match e.name().as_ref() {
                    b"c" => {
                        has_f = false;
                        cur_rc = e.attributes().flatten().find(|a| a.key.as_ref() == b"r").and_then(|a| {
                            parse_cell_ref(&String::from_utf8_lossy(&a.value))
                        });
                    }
                    b"t" => in_t = true,
                    b"f" => { in_f = true; has_f = true; }
                    b"v" => in_v = true,
                    _ => {}
                },
                Ok(Event::Text(e)) => {
                    if let (Some((r, c)), Ok(txt)) = (cur_rc, e.unescape()) {
                        if r < sheet.rows && c < sheet.cols {
                            if in_f {
                                sheet.cells[r][c] = format!("={}", txt);
                            } else if in_t || (in_v && !has_f) {
                                sheet.cells[r][c] = txt.into_owned();
                            }
                        }
                    }
                }
                Ok(Event::End(e)) => match e.name().as_ref() {
                    b"c" => cur_rc = None,
                    b"t" => in_t = false,
                    b"f" => in_f = false,
                    b"v" => in_v = false,
                    _ => {}
                },
                Ok(Event::Eof) => break,
                _ => {}
            }
            buf.clear();
        }
    }

    Ok(TablesWorkbook {
        title: path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Workbook.xlsx".into()),
        sheets: vec![sheet],
        active_sheet: 0,
        selected: (0, 0),
        cell_format: crate::model::CellFormat::Auto,
        decimals: 2,
        file_path: Some(path.to_path_buf()),
        dirty: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_docx_pptx_xlsx() {
        let tmp = std::env::temp_dir();

        // DOCX
        let mut doc = WriteDoc {
            title: "Test.docx".into(),
            blocks: vec![
                WriteBlock::new("Hello PearOffice", ParaStyle::Title),
                WriteBlock::new("Body paragraph", ParaStyle::Body),
            ],
            active_block: 0,
            paper_size: PaperSize::Letter,
            landscape: false,
            margin_in: [0.75; 4],
            columns: 1,
            show_header: true,
            show_footer: true,
            header_text: String::new(),
            footer_text: String::new(),
            show_rulers: false,
            zoom: 1.0,
            comments: Vec::new(),
            file_path: None,
            dirty: false,
        };
        let docx_path = tmp.join("pearoffice_test.docx");
        save_docx(&doc, &docx_path).unwrap();
        let loaded_doc = load_docx(&docx_path).unwrap();
        assert_eq!(loaded_doc.blocks[0].text, "Hello PearOffice");
        assert_eq!(loaded_doc.blocks[0].style, ParaStyle::Title);
        let _ = std::fs::remove_file(&docx_path);

        // PPTX
        let deck = StageDeck {
            title: "Deck.pptx".into(),
            theme_name: "Slate".into(),
            slides: vec![SlideData {
                title: "Keynote Ready".into(),
                body: "Pure Rust".into(),
                notes: String::new(),
                layout: SlideLayout::TitleSubtitle,
                bg: [0x2B, 0x30, 0x3A],
                ink: [0xFF, 0xFF, 0xFF],
                muted: [0xAA, 0xBB, 0xCC],
                accent: [0xB8, 0x6A, 0x00],
                show_title: true,
                show_body: true,
                show_number: false,
                transition: TransitionKind::Morph,
                transition_duration: 1.0,
            }],
            active_slide: 0,
            widescreen: true,
            auto_play: false,
            loop_show: false,
            file_path: None,
            dirty: false,
        };
        let pptx_path = tmp.join("pearoffice_test.pptx");
        save_pptx(&deck, &pptx_path).unwrap();
        let loaded_deck = load_pptx(&pptx_path).unwrap();
        assert_eq!(loaded_deck.slides[0].title, "Keynote Ready");
        let _ = std::fs::remove_file(&pptx_path);

        // XLSX
        let mut sheet = SheetData::new("Budget", 4, 3, [0x1F, 0x7A, 0x44]);
        sheet.cells[0] = vec!["Item".into(), "Planned".into(), "Actual".into()];
        sheet.cells[1] = vec!["Rent".into(), "1400".into(), "1400".into()];
        sheet.cells[2] = vec!["Total".into(), "=SUM(B2:B2)".into(), "=C2".into()];
        let wb = TablesWorkbook {
            title: "Budget.xlsx".into(),
            sheets: vec![sheet],
            active_sheet: 0,
            selected: (0, 0),
            cell_format: crate::model::CellFormat::Auto,
            decimals: 2,
            file_path: None,
            dirty: false,
        };
        let xlsx_path = tmp.join("pearoffice_test.xlsx");
        save_xlsx(&wb, &xlsx_path).unwrap();
        let loaded_wb = load_xlsx(&xlsx_path).unwrap();
        assert_eq!(loaded_wb.sheets[0].cells[0][0], "Item");
        assert_eq!(loaded_wb.sheets[0].cells[2][1], "=SUM(B2:B2)");
        let _ = std::fs::remove_file(&xlsx_path);
        doc.dirty = false;
    }
}
