// Original starter templates for PearOffice Write (12), Stage (10), and Tables (8).

use crate::model::{
    CellFormat, PaperSize, ParaStyle, SheetData, SlideData, SlideLayout, StageDeck,
    TablesWorkbook, TransitionKind, WriteBlock, WriteDoc,
};

#[derive(Clone, Copy)]
pub struct WriteTemplateMeta {
    pub id: &'static str,
    pub name: &'static str,
    pub category: &'static str,
    pub description: &'static str,
    pub accent: [u8; 3],
}

pub const WRITE_TEMPLATES: &[WriteTemplateMeta] = &[
    WriteTemplateMeta { id: "blank", name: "Blank", category: "Basic", description: "Clean vertical page", accent: [0x0A, 0x66, 0xD6] },
    WriteTemplateMeta { id: "blank-landscape", name: "Blank Landscape", category: "Basic", description: "Wide horizontal layout", accent: [0x2C, 0x6E, 0xCB] },
    WriteTemplateMeta { id: "note-taking", name: "Note Taking", category: "Basic", description: "Structured notes & bullets", accent: [0x5C, 0x6B, 0xC0] },
    WriteTemplateMeta { id: "essay", name: "Essay", category: "Reports", description: "Title block and body flow", accent: [0x39, 0x49, 0xAB] },
    WriteTemplateMeta { id: "report", name: "Project Report", category: "Reports", description: "Summary, findings and plan", accent: [0x00, 0x79, 0x6B] },
    WriteTemplateMeta { id: "proposal", name: "Proposal", category: "Reports", description: "Scope, goals and timeline", accent: [0x15, 0x65, 0xC0] },
    WriteTemplateMeta { id: "meeting", name: "Meeting Agenda", category: "Business", description: "Attendees and action items", accent: [0x02, 0x77, 0xBD] },
    WriteTemplateMeta { id: "letter", name: "Classic Letter", category: "Letters", description: "Balanced correspondence", accent: [0x45, 0x5A, 0x64] },
    WriteTemplateMeta { id: "cover-letter", name: "Cover Letter", category: "Letters", description: "Concise application letter", accent: [0x2E, 0x7D, 0x32] },
    WriteTemplateMeta { id: "resume", name: "Modern Resume", category: "Personal", description: "Experience and skills", accent: [0x37, 0x47, 0x4F] },
    WriteTemplateMeta { id: "newsletter", name: "Team Newsletter", category: "Newsletters", description: "Updates and highlights", accent: [0xD8, 0x43, 0x15] },
    WriteTemplateMeta { id: "journal", name: "Daily Journal", category: "Personal", description: "Calm daily reflection", accent: [0x6D, 0x4C, 0x41] },
];

pub fn create_write_doc(id: &str) -> WriteDoc {
    let meta = WRITE_TEMPLATES.iter().find(|t| t.id == id).unwrap_or(&WRITE_TEMPLATES[0]);
    let mut b_title = WriteBlock::new(meta.name, ParaStyle::Title);
    b_title.color = meta.accent;

    let blocks = match id {
        "blank" | "blank-landscape" => vec![WriteBlock::new("", ParaStyle::Body)],
        "report" | "proposal" => vec![
            b_title,
            WriteBlock::new("Prepared for Team · December 2026", ParaStyle::Subtitle),
            WriteBlock::new("Executive Summary", ParaStyle::Heading1),
            WriteBlock::new("Outline the primary objectives, key milestones, and recommended next steps.", ParaStyle::Body),
            WriteBlock::new("Key Findings", ParaStyle::Heading1),
            WriteBlock::new("Record measurable outcomes, risks, and supporting details here.", ParaStyle::Body),
            WriteBlock::new("Next Steps", ParaStyle::Heading1),
            WriteBlock::new("Assign clear owners and target dates for the upcoming phase.", ParaStyle::Body),
        ],
        "resume" => vec![
            WriteBlock::new("Full Name", ParaStyle::Title),
            WriteBlock::new("Role · City · email@example.com", ParaStyle::Subtitle),
            WriteBlock::new("Experience", ParaStyle::Heading1),
            WriteBlock::new("Senior Designer — Example Co. (2023–Present)", ParaStyle::Heading3),
            WriteBlock::new("Led cross-functional product design across desktop and mobile platforms.", ParaStyle::Body),
            WriteBlock::new("Education", ParaStyle::Heading1),
            WriteBlock::new("B.S. Computer Science — Example University", ParaStyle::Body),
        ],
        "letter" | "cover-letter" => vec![
            WriteBlock::new("Your Name", ParaStyle::Heading2),
            WriteBlock::new("City · email@example.com · (555) 010-0199", ParaStyle::Caption),
            WriteBlock::new("Dear Recipient,", ParaStyle::Body),
            WriteBlock::new("Write a clear opening paragraph explaining the purpose of your letter.", ParaStyle::Body),
            WriteBlock::new("Sincerely,\nYour Name", ParaStyle::Body),
        ],
        _ => vec![
            b_title,
            WriteBlock::new("December 25, 2026", ParaStyle::Subtitle),
            WriteBlock::new("Section Heading", ParaStyle::Heading1),
            WriteBlock::new("Start writing here. Use the Format inspector on the right to style your document.", ParaStyle::Body),
        ],
    };

    WriteDoc {
        title: format!("{}.docx", meta.name),
        blocks,
        active_block: 0,
        paper_size: PaperSize::Letter,
        landscape: id == "blank-landscape",
        margin_in: [0.75, 0.75, 0.75, 0.75],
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
    }
}

#[derive(Clone, Copy)]
pub struct StageThemeMeta {
    pub id: &'static str,
    pub name: &'static str,
    pub bg: [u8; 3],
    pub ink: [u8; 3],
    pub muted: [u8; 3],
    pub accent: [u8; 3],
    pub description: &'static str,
}

pub const STAGE_THEMES: &[StageThemeMeta] = &[
    StageThemeMeta { id: "basic-white", name: "Basic White", bg: [0xFF, 0xFF, 0xFF], ink: [0x1D, 0x1D, 0x1F], muted: [0x6E, 0x6E, 0x73], accent: [0xB8, 0x6A, 0x00], description: "Clean gallery canvas" },
    StageThemeMeta { id: "basic-black", name: "Basic Black", bg: [0x14, 0x14, 0x16], ink: [0xF5, 0xF5, 0xF7], muted: [0xA1, 0xA1, 0xA6], accent: [0xF5, 0xA6, 0x23], description: "High-contrast dark stage" },
    StageThemeMeta { id: "slate", name: "Slate Studio", bg: [0x2B, 0x30, 0x3A], ink: [0xF0, 0xF2, 0xF5], muted: [0xAE, 0xB6, 0xC2], accent: [0x7A, 0xB8, 0xFF], description: "Balanced charcoal-blue" },
    StageThemeMeta { id: "editorial-cream", name: "Editorial Cream", bg: [0xFA, 0xF6, 0xF0], ink: [0x24, 0x21, 0x1E], muted: [0x6D, 0x65, 0x5C], accent: [0xB5, 0x48, 0x2A], description: "Warm paper tones" },
    StageThemeMeta { id: "cobalt", name: "Cobalt", bg: [0x0F, 0x2A, 0x5F], ink: [0xFF, 0xFF, 0xFF], muted: [0xC2, 0xD2, 0xF2], accent: [0xFF, 0xD1, 0x66], description: "Confident deep blue" },
    StageThemeMeta { id: "sage", name: "Botanical Sage", bg: [0xF1, 0xF5, 0xF0], ink: [0x1E, 0x2B, 0x20], muted: [0x58, 0x6B, 0x5A], accent: [0x2E, 0x6F, 0x40], description: "Calm natural greens" },
    StageThemeMeta { id: "warm-sand", name: "Warm Sand", bg: [0xF5, 0xEF, 0xE6], ink: [0x2C, 0x26, 0x1F], muted: [0x75, 0x6A, 0x5C], accent: [0xA3, 0x5D, 0x28], description: "Quiet architectural neutral" },
    StageThemeMeta { id: "midnight", name: "Midnight", bg: [0x0E, 0x13, 0x20], ink: [0xF2, 0xF4, 0xF8], muted: [0x98, 0xA4, 0xBD], accent: [0x4C, 0xD0, 0x80], description: "Deep indigo night" },
    StageThemeMeta { id: "paper-grid", name: "Crisp Light", bg: [0xF7, 0xF8, 0xFA], ink: [0x1C, 0x1F, 0x26], muted: [0x66, 0x6E, 0x7A], accent: [0x0A, 0x66, 0xD6], description: "Subtle cool gray canvas" },
    StageThemeMeta { id: "bold-amber", name: "Amber Signal", bg: [0xFF, 0xF8, 0xEE], ink: [0x24, 0x19, 0x08], muted: [0x75, 0x5C, 0x3A], accent: [0xC9, 0x6A, 0x00], description: "Energetic warm pitch deck" },
];

pub fn create_stage_deck(id: &str) -> StageDeck {
    let t = STAGE_THEMES.iter().find(|x| x.id == id).unwrap_or(&STAGE_THEMES[0]);
    let s1 = SlideData {
        title: "Presentation Title".into(),
        body: "Author Name · Subtitle · December 2026".into(),
        notes: "Welcome the audience and introduce the core message.".into(),
        layout: SlideLayout::TitleSubtitle,
        bg: t.bg, ink: t.ink, muted: t.muted, accent: t.accent,
        show_title: true, show_body: true, show_number: false,
        transition: TransitionKind::Dissolve, transition_duration: 0.8,
    };
    let s2 = SlideData {
        title: "Key Message".into(),
        body: "Summarize the single most important takeaway for your audience.\n\nUse the Format and Animate inspectors to customize this slide.".into(),
        notes: "Pause briefly on the key point before moving on.".into(),
        layout: SlideLayout::TitleBody,
        bg: t.bg, ink: t.ink, muted: t.muted, accent: t.accent,
        show_title: true, show_body: true, show_number: true,
        transition: TransitionKind::Morph, transition_duration: 1.0,
    };
    StageDeck {
        title: format!("{}.pptx", t.name),
        theme_name: t.name.into(),
        slides: vec![s1, s2],
        active_slide: 0,
        widescreen: true,
        auto_play: false,
        loop_show: false,
        file_path: None,
        dirty: false,
    }
}

#[derive(Clone, Copy)]
pub struct TablesTemplateMeta {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub accent: [u8; 3],
}

pub const TABLES_TEMPLATES: &[TablesTemplateMeta] = &[
    TablesTemplateMeta { id: "blank", name: "Blank", description: "Clean spreadsheet grid", accent: [0x1F, 0x7A, 0x44] },
    TablesTemplateMeta { id: "budget", name: "Personal Budget", description: "Income, expenses and savings", accent: [0x1B, 0x6B, 0x3A] },
    TablesTemplateMeta { id: "invoice", name: "Invoice", description: "Quantity, rate and totals", accent: [0x0A, 0x66, 0xD6] },
    TablesTemplateMeta { id: "expenses", name: "Expense Tracker", description: "Daily spending with SUM", accent: [0x2E, 0x7D, 0x32] },
    TablesTemplateMeta { id: "schedule", name: "Project Schedule", description: "Tasks, owners and hours", accent: [0x00, 0x79, 0x6B] },
    TablesTemplateMeta { id: "checklist", name: "Checklist", description: "Priorities and due dates", accent: [0x45, 0x5A, 0x64] },
    TablesTemplateMeta { id: "grades", name: "Grade Tracker", description: "Weighted scores and totals", accent: [0x39, 0x49, 0xAB] },
    TablesTemplateMeta { id: "quarterly", name: "Quarterly Summary", description: "Revenue, cost and profit", accent: [0xB8, 0x6A, 0x00] },
];

pub fn create_tables_wb(id: &str) -> TablesWorkbook {
    let meta = TABLES_TEMPLATES.iter().find(|t| t.id == id).unwrap_or(&TABLES_TEMPLATES[0]);
    let mut sheet = SheetData::new("Sheet 1", 12, 5, meta.accent);
    match id {
        "budget" => {
            sheet.cells[0] = vec!["Category".into(), "Planned".into(), "Actual".into(), "Diff".into(), "".into()];
            sheet.cells[1] = vec!["Housing".into(), "1400".into(), "1400".into(), "=B2-C2".into(), "".into()];
            sheet.cells[2] = vec!["Groceries".into(), "450".into(), "412".into(), "=B3-C3".into(), "".into()];
            sheet.cells[3] = vec!["Utilities".into(), "180".into(), "165".into(), "=B4-C4".into(), "".into()];
            sheet.cells[4] = vec!["Transport".into(), "160".into(), "190".into(), "=B5-C5".into(), "".into()];
            sheet.cells[5] = vec!["Total".into(), "=SUM(B2:B5)".into(), "=SUM(C2:C5)".into(), "=SUM(D2:D5)".into(), "".into()];
        }
        "invoice" => {
            sheet.cells[0] = vec!["Service".into(), "Hours".into(), "Rate".into(), "Amount".into(), "".into()];
            sheet.cells[1] = vec!["Design & Prototyping".into(), "12".into(), "120".into(), "=B2*C2".into(), "".into()];
            sheet.cells[2] = vec!["Engineering Sprint".into(), "20".into(), "140".into(), "=B3*C3".into(), "".into()];
            sheet.cells[3] = vec!["QA & Release".into(), "6".into(), "100".into(), "=B4*C4".into(), "".into()];
            sheet.cells[4] = vec!["Total".into(), "".into(), "".into(), "=SUM(D2:D4)".into(), "".into()];
        }
        "quarterly" => {
            sheet.cells[0] = vec!["Quarter".into(), "Revenue".into(), "Cost".into(), "Profit".into(), "".into()];
            sheet.cells[1] = vec!["Q1".into(), "42000".into(), "26000".into(), "=B2-C2".into(), "".into()];
            sheet.cells[2] = vec!["Q2".into(), "48500".into(), "28000".into(), "=B3-C3".into(), "".into()];
            sheet.cells[3] = vec!["Q3".into(), "53200".into(), "30500".into(), "=B4-C4".into(), "".into()];
            sheet.cells[4] = vec!["Q4".into(), "61000".into(), "33000".into(), "=B5-C5".into(), "".into()];
            sheet.cells[5] = vec!["Total".into(), "=SUM(B2:B5)".into(), "=SUM(C2:C5)".into(), "=SUM(D2:D5)".into(), "".into()];
        }
        _ => {
            sheet.cells[0] = vec!["Item".into(), "Value A".into(), "Value B".into(), "Total".into(), "Notes".into()];
            sheet.cells[1] = vec!["Sample 1".into(), "10".into(), "20".into(), "=B2+C2".into(), "".into()];
            sheet.cells[2] = vec!["Sample 2".into(), "15".into(), "25".into(), "=B3+C3".into(), "".into()];
            sheet.cells[3] = vec!["Total".into(), "=SUM(B2:B3)".into(), "=SUM(C2:C3)".into(), "=SUM(D2:D3)".into(), "".into()];
        }
    }

    TablesWorkbook {
        title: format!("{}.xlsx", meta.name),
        sheets: vec![sheet],
        active_sheet: 0,
        selected: (1, 1),
        cell_format: CellFormat::Auto,
        decimals: 2,
        file_path: None,
        dirty: false,
    }
}
