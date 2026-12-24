// Pure-Rust document models for PearOffice Write, Stage, and Tables.

use eframe::egui::Color32;

// ---------- WRITE (Pages alternative) ----------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ParaStyle {
    Title,
    Subtitle,
    Heading1,
    Heading2,
    Heading3,
    Body,
    Caption,
}

impl ParaStyle {
    pub const ALL: [ParaStyle; 7] = [
        ParaStyle::Title,
        ParaStyle::Subtitle,
        ParaStyle::Heading1,
        ParaStyle::Heading2,
        ParaStyle::Heading3,
        ParaStyle::Body,
        ParaStyle::Caption,
    ];

    pub fn label(self) -> &'static str {
        match self {
            ParaStyle::Title => "Title",
            ParaStyle::Subtitle => "Subtitle",
            ParaStyle::Heading1 => "Heading 1",
            ParaStyle::Heading2 => "Heading 2",
            ParaStyle::Heading3 => "Heading 3",
            ParaStyle::Body => "Body",
            ParaStyle::Caption => "Caption",
        }
    }

    pub fn ooxml_id(self) -> &'static str {
        match self {
            ParaStyle::Title => "Title",
            ParaStyle::Subtitle => "Subtitle",
            ParaStyle::Heading1 => "Heading1",
            ParaStyle::Heading2 => "Heading2",
            ParaStyle::Heading3 => "Heading3",
            ParaStyle::Body => "Normal",
            ParaStyle::Caption => "Caption",
        }
    }

    pub fn from_ooxml(id: &str) -> Self {
        match id.to_ascii_lowercase().as_str() {
            "title" => ParaStyle::Title,
            "subtitle" => ParaStyle::Subtitle,
            "heading1" | "heading 1" => ParaStyle::Heading1,
            "heading2" | "heading 2" => ParaStyle::Heading2,
            "heading3" | "heading 3" => ParaStyle::Heading3,
            "caption" => ParaStyle::Caption,
            _ => ParaStyle::Body,
        }
    }

    pub fn default_size(self) -> f32 {
        match self {
            ParaStyle::Title => 28.0,
            ParaStyle::Subtitle => 15.0,
            ParaStyle::Heading1 => 19.0,
            ParaStyle::Heading2 => 15.0,
            ParaStyle::Heading3 => 13.0,
            ParaStyle::Body => 12.0,
            ParaStyle::Caption => 10.0,
        }
    }

    pub fn default_bold(self) -> bool {
        matches!(
            self,
            ParaStyle::Title | ParaStyle::Heading1 | ParaStyle::Heading2 | ParaStyle::Heading3
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TextAlign {
    Left,
    Center,
    Right,
    Justify,
}

#[derive(Clone, Debug)]
pub struct WriteBlock {
    pub text: String,
    pub style: ParaStyle,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike: bool,
    pub font_size: f32,
    pub color: [u8; 3],
    pub align: TextAlign,
    pub line_spacing: f32,
    pub space_after: f32,
    pub bullet: bool,
}

impl WriteBlock {
    pub fn new(text: impl Into<String>, style: ParaStyle) -> Self {
        Self {
            text: text.into(),
            style,
            bold: style.default_bold(),
            italic: style == ParaStyle::Caption,
            underline: false,
            strike: false,
            font_size: style.default_size(),
            color: if style == ParaStyle::Subtitle || style == ParaStyle::Caption {
                [0x5F, 0x60, 0x66]
            } else {
                [0x1D, 0x1D, 0x1F]
            },
            align: TextAlign::Left,
            line_spacing: 1.2,
            space_after: 8.0,
            bullet: false,
        }
    }

    pub fn color32(&self) -> Color32 {
        Color32::from_rgb(self.color[0], self.color[1], self.color[2])
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PaperSize {
    Letter,
    A4,
    Legal,
}

impl PaperSize {
    pub fn label(self) -> &'static str {
        match self {
            PaperSize::Letter => "US Letter (8.5 × 11 in)",
            PaperSize::A4 => "A4 (210 × 297 mm)",
            PaperSize::Legal => "US Legal (8.5 × 14 in)",
        }
    }
}

#[derive(Clone, Debug)]
pub struct WriteDoc {
    pub title: String,
    pub blocks: Vec<WriteBlock>,
    pub active_block: usize,
    pub paper_size: PaperSize,
    pub landscape: bool,
    pub margin_in: [f32; 4], // top, right, bottom, left
    pub columns: u8,
    pub show_header: bool,
    pub show_footer: bool,
    pub header_text: String,
    pub footer_text: String,
    pub show_rulers: bool,
    pub zoom: f32,
    pub comments: Vec<String>,
    pub file_path: Option<std::path::PathBuf>,
    pub dirty: bool,
}

impl WriteDoc {
    pub fn word_count(&self) -> usize {
        self.blocks
            .iter()
            .map(|b| b.text.split_whitespace().count())
            .sum()
    }
}

// ---------- STAGE (Keynote alternative) ----------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SlideLayout {
    TitleSubtitle,
    TitleBody,
    Section,
    TwoColumn,
    Blank,
}

impl SlideLayout {
    pub fn label(self) -> &'static str {
        match self {
            SlideLayout::TitleSubtitle => "Title & Subtitle",
            SlideLayout::TitleBody => "Title & Body",
            SlideLayout::Section => "Section Divider",
            SlideLayout::TwoColumn => "Two Columns",
            SlideLayout::Blank => "Blank",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TransitionKind {
    None,
    Dissolve,
    Push,
    Fade,
    Slide,
    Morph,
}

impl TransitionKind {
    pub const ALL: [TransitionKind; 6] = [
        TransitionKind::None,
        TransitionKind::Dissolve,
        TransitionKind::Push,
        TransitionKind::Fade,
        TransitionKind::Slide,
        TransitionKind::Morph,
    ];

    pub fn label(self) -> &'static str {
        match self {
            TransitionKind::None => "None",
            TransitionKind::Dissolve => "Dissolve",
            TransitionKind::Push => "Push",
            TransitionKind::Fade => "Fade",
            TransitionKind::Slide => "Slide",
            TransitionKind::Morph => "Morph",
        }
    }
}

#[derive(Clone, Debug)]
pub struct SlideData {
    pub title: String,
    pub body: String,
    pub notes: String,
    pub layout: SlideLayout,
    pub bg: [u8; 3],
    pub ink: [u8; 3],
    pub muted: [u8; 3],
    pub accent: [u8; 3],
    pub show_title: bool,
    pub show_body: bool,
    pub show_number: bool,
    pub transition: TransitionKind,
    pub transition_duration: f32,
}

impl SlideData {
    pub fn bg32(&self) -> Color32 { Color32::from_rgb(self.bg[0], self.bg[1], self.bg[2]) }
    pub fn ink32(&self) -> Color32 { Color32::from_rgb(self.ink[0], self.ink[1], self.ink[2]) }
    pub fn muted32(&self) -> Color32 { Color32::from_rgb(self.muted[0], self.muted[1], self.muted[2]) }
    pub fn accent32(&self) -> Color32 { Color32::from_rgb(self.accent[0], self.accent[1], self.accent[2]) }
}

#[derive(Clone, Debug)]
pub struct StageDeck {
    pub title: String,
    pub theme_name: String,
    pub slides: Vec<SlideData>,
    pub active_slide: usize,
    pub widescreen: bool,
    pub auto_play: bool,
    pub loop_show: bool,
    pub file_path: Option<std::path::PathBuf>,
    pub dirty: bool,
}

// ---------- TABLES (Numbers alternative) ----------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CellFormat {
    Auto,
    Number,
    Currency,
    Percent,
    Text,
    Checkbox,
}

impl CellFormat {
    pub const ALL: [CellFormat; 6] = [
        CellFormat::Auto,
        CellFormat::Number,
        CellFormat::Currency,
        CellFormat::Percent,
        CellFormat::Text,
        CellFormat::Checkbox,
    ];

    pub fn label(self) -> &'static str {
        match self {
            CellFormat::Auto => "Automatic",
            CellFormat::Number => "Number",
            CellFormat::Currency => "Currency",
            CellFormat::Percent => "Percentage",
            CellFormat::Text => "Text",
            CellFormat::Checkbox => "Checkbox",
        }
    }
}

#[derive(Clone, Debug)]
pub struct SheetData {
    pub name: String,
    pub rows: usize,
    pub cols: usize,
    pub cells: Vec<Vec<String>>,
    pub header_row: bool,
    pub header_col: bool,
    pub alternating_rows: bool,
    pub show_grid: bool,
    pub accent: [u8; 3],
}

impl SheetData {
    pub fn new(name: impl Into<String>, rows: usize, cols: usize, accent: [u8; 3]) -> Self {
        Self {
            name: name.into(),
            rows,
            cols,
            cells: vec![vec![String::new(); cols]; rows],
            header_row: true,
            header_col: true,
            alternating_rows: true,
            show_grid: true,
            accent,
        }
    }

    pub fn accent32(&self) -> Color32 {
        Color32::from_rgb(self.accent[0], self.accent[1], self.accent[2])
    }
}

#[derive(Clone, Debug)]
pub struct TablesWorkbook {
    pub title: String,
    pub sheets: Vec<SheetData>,
    pub active_sheet: usize,
    pub selected: (usize, usize),
    pub cell_format: CellFormat,
    pub decimals: u8,
    pub file_path: Option<std::path::PathBuf>,
    pub dirty: bool,
}
