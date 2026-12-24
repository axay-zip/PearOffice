// PearOffice Write (Pages alternative) — polished native pure-Rust UI
// with right-click context menu, Undo/Redo, Find & Replace, and rich inspectors.

use eframe::egui::{self, Align, Color32, CornerRadius, Frame, Layout, Margin, RichText, Stroke};

use crate::model::{PaperSize, ParaStyle, TextAlign, WriteBlock, WriteDoc};
use crate::ooxml;
use crate::theme::{Palette, ThemeMode};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WriteInspectorPanel {
    Format,
    Document,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WriteFormatTab {
    Style,
    Layout,
    More,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WriteNavTab {
    Pages,
    Contents,
    Comments,
}

pub struct WriteState {
    pub doc: WriteDoc,
    pub show_nav: bool,
    pub show_inspector: bool,
    pub panel: WriteInspectorPanel,
    pub format_tab: WriteFormatTab,
    pub nav_tab: WriteNavTab,
    pub show_find: bool,
    pub find_query: String,
    pub replace_query: String,
    pub new_comment: String,
    pub copied_style: Option<(ParaStyle, bool, bool, bool, bool, f32, [u8; 3], TextAlign)>,
    pub undo_stack: Vec<Vec<WriteBlock>>,
    pub redo_stack: Vec<Vec<WriteBlock>>,
    pub status: String,
}

impl WriteState {
    pub fn new(doc: WriteDoc) -> Self {
        Self {
            doc,
            show_nav: true,
            show_inspector: true,
            panel: WriteInspectorPanel::Format,
            format_tab: WriteFormatTab::Style,
            nav_tab: WriteNavTab::Pages,
            show_find: false,
            find_query: String::new(),
            replace_query: String::new(),
            new_comment: String::new(),
            copied_style: None,
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
            status: String::new(),
        }
    }

    fn snapshot(&mut self) {
        if self.undo_stack.len() >= 50 {
            self.undo_stack.remove(0);
        }
        self.undo_stack.push(self.doc.blocks.clone());
        self.redo_stack.clear();
    }

    pub fn undo(&mut self) {
        if let Some(prev) = self.undo_stack.pop() {
            self.redo_stack.push(self.doc.blocks.clone());
            self.doc.blocks = prev;
            self.doc.active_block = self.doc.active_block.min(self.doc.blocks.len().saturating_sub(1));
            self.doc.dirty = true;
            self.status = "Undid last change".into();
        }
    }

    pub fn redo(&mut self) {
        if let Some(next) = self.redo_stack.pop() {
            self.undo_stack.push(self.doc.blocks.clone());
            self.doc.blocks = next;
            self.doc.active_block = self.doc.active_block.min(self.doc.blocks.len().saturating_sub(1));
            self.doc.dirty = true;
            self.status = "Redid change".into();
        }
    }
}

pub enum WriteAction {
    None,
    Home,
    ToggleTheme,
}

fn draw_bottom_line(ui: &egui::Ui, p: Palette) {
    let r = ui.max_rect();
    ui.painter().line_segment(
        [egui::pos2(r.left(), r.bottom()), egui::pos2(r.right(), r.bottom())],
        Stroke::new(1.0_f32, p.hairline),
    );
}

pub fn render_write(
    ctx: &egui::Context,
    state: &mut WriteState,
    p: Palette,
    theme: ThemeMode,
) -> WriteAction {
    let mut action = WriteAction::None;

    // Keyboard shortcuts
    let (undo_k, redo_k, find_k, bold_k, italic_k, under_k) = ctx.input(|i| {
        let ctrl = i.modifiers.command || i.modifiers.ctrl;
        let shift = i.modifiers.shift;
        (
            ctrl && !shift && i.key_pressed(egui::Key::Z),
            ctrl && (i.key_pressed(egui::Key::Y) || (shift && i.key_pressed(egui::Key::Z))),
            ctrl && i.key_pressed(egui::Key::F),
            ctrl && i.key_pressed(egui::Key::B),
            ctrl && i.key_pressed(egui::Key::I),
            ctrl && i.key_pressed(egui::Key::U),
        )
    });
    if undo_k { state.undo(); }
    if redo_k { state.redo(); }
    if find_k { state.show_find = !state.show_find; }
    if bold_k {
        state.snapshot();
        if let Some(b) = state.doc.blocks.get_mut(state.doc.active_block) { b.bold = !b.bold; state.doc.dirty = true; }
    }
    if italic_k {
        state.snapshot();
        if let Some(b) = state.doc.blocks.get_mut(state.doc.active_block) { b.italic = !b.italic; state.doc.dirty = true; }
    }
    if under_k {
        state.snapshot();
        if let Some(b) = state.doc.blocks.get_mut(state.doc.active_block) { b.underline = !b.underline; state.doc.dirty = true; }
    }

    // Top calm toolbar
    egui::TopBottomPanel::top("write_toolbar")
        .exact_height(46.0_f32)
        .show_separator_line(false)
        .frame(Frame::new().fill(p.toolbar).inner_margin(Margin::symmetric(12, 6)))
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                if ui.button("Home").clicked() { action = WriteAction::Home; }
                if ui.selectable_label(state.show_nav, "View").clicked() { state.show_nav = !state.show_nav; }
                if ui.button("−").clicked() { state.doc.zoom = (state.doc.zoom - 0.1_f32).max(0.6_f32); }
                ui.label(RichText::new(format!("{:.0}%", state.doc.zoom * 100.0)).size(12.0_f32).color(p.text));
                if ui.button("+").clicked() { state.doc.zoom = (state.doc.zoom + 0.1_f32).min(1.6_f32); }
                ui.separator();
                if ui.add_enabled(!state.undo_stack.is_empty(), egui::Button::new("Undo")).clicked() { state.undo(); }
                if ui.add_enabled(!state.redo_stack.is_empty(), egui::Button::new("Redo")).clicked() { state.redo(); }
                ui.separator();

                ui.menu_button("+ Insert", |ui| {
                    if ui.button("Paragraph").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("", ParaStyle::Body));
                        state.doc.active_block = state.doc.blocks.len() - 1;
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Heading 1").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("Section Heading", ParaStyle::Heading1));
                        state.doc.active_block = state.doc.blocks.len() - 1;
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Heading 2").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("Subsection", ParaStyle::Heading2));
                        state.doc.active_block = state.doc.blocks.len() - 1;
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Bulleted Item").clicked() {
                        state.snapshot();
                        let mut b = WriteBlock::new("List item", ParaStyle::Body);
                        b.bullet = true;
                        state.doc.blocks.push(b);
                        state.doc.active_block = state.doc.blocks.len() - 1;
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Callout / Quote").clicked() {
                        state.snapshot();
                        let mut b = WriteBlock::new("“Quoted text or highlight note.”", ParaStyle::Body);
                        b.italic = true;
                        b.color = [0x4A, 0x4E, 0x57];
                        state.doc.blocks.push(b);
                        state.doc.active_block = state.doc.blocks.len() - 1;
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Horizontal Divider").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("────────────────────────────────", ParaStyle::Caption));
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Table Template Row").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("Column 1    |    Column 2    |    Column 3", ParaStyle::Body));
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                    if ui.button("Date Stamp").clicked() {
                        state.snapshot();
                        state.doc.blocks.push(WriteBlock::new("December 25, 2026", ParaStyle::Caption));
                        state.doc.dirty = true;
                        ui.close_menu();
                    }
                });

                if ui.selectable_label(state.show_find, "Find").clicked() {
                    state.show_find = !state.show_find;
                }
                ui.separator();
                if ui.button("Open…").clicked() {
                    if let Some(path) = rfd::FileDialog::new().add_filter("Word Document", &["docx"]).pick_file() {
                        match ooxml::load_docx(&path) {
                            Ok(doc) => { state.doc = doc; state.undo_stack.clear(); state.redo_stack.clear(); state.status = "Opened".into(); }
                            Err(e) => state.status = format!("Open failed: {e}"),
                        }
                    }
                }
                if ui.button("Save").clicked() {
                    let target = state.doc.file_path.clone().or_else(|| {
                        rfd::FileDialog::new().set_file_name(&state.doc.title).add_filter("Word Document", &["docx"]).save_file()
                    });
                    if let Some(path) = target {
                        match ooxml::save_docx(&state.doc, &path) {
                            Ok(()) => { state.doc.file_path = Some(path); state.doc.dirty = false; state.status = "Saved".into(); }
                            Err(e) => state.status = format!("Save failed: {e}"),
                        }
                    }
                }

                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let doc_active = state.show_inspector && state.panel == WriteInspectorPanel::Document;
                    if ui.selectable_label(doc_active, "Document").clicked() {
                        if doc_active { state.show_inspector = false; }
                        else { state.show_inspector = true; state.panel = WriteInspectorPanel::Document; }
                    }
                    let fmt_active = state.show_inspector && state.panel == WriteInspectorPanel::Format;
                    if ui.selectable_label(fmt_active, "Format").clicked() {
                        if fmt_active { state.show_inspector = false; }
                        else { state.show_inspector = true; state.panel = WriteInspectorPanel::Format; }
                    }
                    if ui.button(theme.label()).clicked() { action = WriteAction::ToggleTheme; }
                });
            });
            draw_bottom_line(ui, p);
        });

    // Optional Find & Replace bar
    if state.show_find {
        egui::TopBottomPanel::top("write_find_bar")
            .exact_height(38.0_f32)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel_subtle).inner_margin(Margin::symmetric(12, 5)))
            .show(ctx, |ui| {
                ui.horizontal_centered(|ui| {
                    ui.label(RichText::new("Find:").size(12.0_f32).color(p.text_secondary));
                    ui.add(egui::TextEdit::singleline(&mut state.find_query).desired_width(160.0_f32));
                    ui.label(RichText::new("Replace:").size(12.0_f32).color(p.text_secondary));
                    ui.add(egui::TextEdit::singleline(&mut state.replace_query).desired_width(160.0_f32));
                    if ui.button("Replace All").clicked() && !state.find_query.is_empty() {
                        state.snapshot();
                        let mut count = 0usize;
                        for b in &mut state.doc.blocks {
                            let c = b.text.matches(&state.find_query).count();
                            if c > 0 {
                                b.text = b.text.replace(&state.find_query, &state.replace_query);
                                count += c;
                            }
                        }
                        state.doc.dirty = true;
                        state.status = format!("Replaced {count} match(es)");
                    }
                    if ui.button("Done").clicked() { state.show_find = false; }
                });
                draw_bottom_line(ui, p);
            });
    }

    // Left collapsible navigator
    if state.show_nav {
        egui::SidePanel::left("write_nav")
            .exact_width(216.0_f32)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel).inner_margin(Margin::same(12)))
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.selectable_value(&mut state.nav_tab, WriteNavTab::Pages, "Pages");
                    ui.selectable_value(&mut state.nav_tab, WriteNavTab::Contents, "TOC");
                    ui.selectable_value(&mut state.nav_tab, WriteNavTab::Comments, "Notes");
                });
                ui.separator();
                egui::ScrollArea::vertical().show(ui, |ui| match state.nav_tab {
                    WriteNavTab::Pages => {
                        Frame::new()
                            .fill(Color32::WHITE)
                            .stroke(Stroke::new(2.0_f32, p.accent))
                            .corner_radius(CornerRadius::same(4))
                            .inner_margin(Margin::same(12))
                            .show(ui, |ui| {
                                ui.set_min_size(egui::vec2(150.0_f32, 190.0_f32));
                                for b in state.doc.blocks.iter().take(7) {
                                    let preview = if b.text.is_empty() { " " } else { b.text.as_str() };
                                    ui.label(RichText::new(preview.chars().take(24).collect::<String>()).size(8.5_f32).color(p.page_ink));
                                }
                            });
                        ui.vertical_centered(|ui| {
                            ui.label(RichText::new("Page 1").size(11.0_f32).color(p.text_secondary));
                        });
                    }
                    WriteNavTab::Contents => {
                        let headings: Vec<(usize, String, ParaStyle)> = state
                            .doc
                            .blocks
                            .iter()
                            .enumerate()
                            .filter(|(_, b)| matches!(b.style, ParaStyle::Title | ParaStyle::Heading1 | ParaStyle::Heading2 | ParaStyle::Heading3))
                            .map(|(i, b)| (i, b.text.clone(), b.style))
                            .collect();
                        if headings.is_empty() {
                            ui.label(RichText::new("Apply Title or Heading styles to populate the TOC.").size(11.0_f32).color(p.text_secondary));
                        }
                        for (idx, text, style) in headings {
                            let indent = match style {
                                ParaStyle::Heading2 => 10.0_f32,
                                ParaStyle::Heading3 => 20.0_f32,
                                _ => 0.0_f32,
                            };
                            ui.horizontal(|ui| {
                                ui.add_space(indent);
                                if ui.selectable_label(state.doc.active_block == idx, RichText::new(text).color(p.text)).clicked() {
                                    state.doc.active_block = idx;
                                }
                            });
                        }
                    }
                    WriteNavTab::Comments => {
                        for (i, c) in state.doc.comments.iter().enumerate() {
                            Frame::new()
                                .fill(p.control)
                                .stroke(Stroke::new(1.0_f32, p.hairline))
                                .corner_radius(CornerRadius::same(6))
                                .inner_margin(Margin::same(8))
                                .show(ui, |ui| {
                                    ui.label(RichText::new(format!("#{} {c}", i + 1)).size(12.0_f32).color(p.text));
                                });
                        }
                        ui.add_space(6.0_f32);
                        ui.text_edit_singleline(&mut state.new_comment);
                        if ui.button("Add Comment").clicked() && !state.new_comment.trim().is_empty() {
                            state.doc.comments.push(state.new_comment.trim().to_string());
                            state.new_comment.clear();
                        }
                    }
                });
                let r = ui.max_rect();
                ui.painter().line_segment([egui::pos2(r.right(), r.top()), egui::pos2(r.right(), r.bottom())], Stroke::new(1.0_f32, p.hairline));
            });
    }

    // Right 280px contextual inspector
    if state.show_inspector {
        egui::SidePanel::right("write_inspector")
            .exact_width(280.0_f32)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| match state.panel {
                    WriteInspectorPanel::Format => {
                        ui.horizontal(|ui| {
                            ui.selectable_value(&mut state.format_tab, WriteFormatTab::Style, "Style");
                            ui.selectable_value(&mut state.format_tab, WriteFormatTab::Layout, "Layout");
                            ui.selectable_value(&mut state.format_tab, WriteFormatTab::More, "More");
                        });
                        ui.separator();

                        let idx = state.doc.active_block.min(state.doc.blocks.len().saturating_sub(1));
                        let mut snap = false;
                        if let Some(block) = state.doc.blocks.get_mut(idx) {
                            match state.format_tab {
                                WriteFormatTab::Style => {
                                    ui.label(RichText::new("PARAGRAPH STYLE").size(10.5_f32).color(p.text_secondary).strong());
                                    egui::ComboBox::from_id_salt("para_style")
                                        .selected_text(block.style.label())
                                        .width(244.0_f32)
                                        .show_ui(ui, |ui| {
                                            for st in ParaStyle::ALL {
                                                if ui.selectable_value(&mut block.style, st, st.label()).changed() {
                                                    block.font_size = st.default_size();
                                                    block.bold = st.default_bold();
                                                    block.italic = st == ParaStyle::Caption;
                                                    state.doc.dirty = true;
                                                }
                                            }
                                        });
                                    ui.add_space(10.0_f32);
                                    ui.label(RichText::new("FONT").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.horizontal(|ui| {
                                        ui.label(RichText::new("Size").color(p.text));
                                        if ui.add(egui::DragValue::new(&mut block.font_size).range(8.0_f32..=72.0_f32).suffix(" pt")).changed() {
                                            state.doc.dirty = true;
                                        }
                                        if ui.color_edit_button_srgb(&mut block.color).changed() {
                                            state.doc.dirty = true;
                                        }
                                    });
                                    ui.horizontal(|ui| {
                                        if ui.selectable_label(block.bold, RichText::new(" B ").strong()).clicked() { block.bold = !block.bold; snap = true; }
                                        if ui.selectable_label(block.italic, RichText::new(" I ").italics()).clicked() { block.italic = !block.italic; snap = true; }
                                        if ui.selectable_label(block.underline, RichText::new(" U ").underline()).clicked() { block.underline = !block.underline; snap = true; }
                                        if ui.selectable_label(block.strike, RichText::new(" S ").strikethrough()).clicked() { block.strike = !block.strike; snap = true; }
                                    });
                                    ui.add_space(10.0_f32);
                                    ui.label(RichText::new("ALIGNMENT").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.horizontal(|ui| {
                                        ui.selectable_value(&mut block.align, TextAlign::Left, "Left");
                                        ui.selectable_value(&mut block.align, TextAlign::Center, "Center");
                                        ui.selectable_value(&mut block.align, TextAlign::Right, "Right");
                                        ui.selectable_value(&mut block.align, TextAlign::Justify, "Justify");
                                    });
                                    ui.add_space(10.0_f32);
                                    ui.label(RichText::new("SPACING & LISTS").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.add(egui::Slider::new(&mut block.line_spacing, 1.0_f32..=2.2_f32).text("Line"));
                                    ui.checkbox(&mut block.bullet, "Bulleted list");
                                    ui.add_space(10.0_f32);
                                    ui.horizontal(|ui| {
                                        if ui.button("Copy Style").clicked() {
                                            state.copied_style = Some((block.style, block.bold, block.italic, block.underline, block.strike, block.font_size, block.color, block.align));
                                            state.status = "Style copied".into();
                                        }
                                        if let Some((st, bo, it, un, sk, fs, co, al)) = state.copied_style {
                                            if ui.button("Paste Style").clicked() {
                                                block.style = st; block.bold = bo; block.italic = it; block.underline = un; block.strike = sk; block.font_size = fs; block.color = co; block.align = al;
                                                state.doc.dirty = true;
                                            }
                                        }
                                    });
                                }
                                WriteFormatTab::Layout => {
                                    ui.label(RichText::new("COLUMNS").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.horizontal(|ui| {
                                        ui.selectable_value(&mut state.doc.columns, 1, "1 Col");
                                        ui.selectable_value(&mut state.doc.columns, 2, "2 Cols");
                                        ui.selectable_value(&mut state.doc.columns, 3, "3 Cols");
                                    });
                                    ui.add_space(10.0_f32);
                                    ui.label(RichText::new("SPACING AFTER").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.add(egui::Slider::new(&mut block.space_after, 0.0_f32..=36.0_f32).suffix(" pt"));
                                    ui.add_space(10.0_f32);
                                    if ui.button("Duplicate Paragraph").clicked() {
                                        let dup = block.clone();
                                        state.doc.blocks.insert(idx + 1, dup);
                                        state.doc.active_block = idx + 1;
                                        snap = true;
                                    }
                                    if ui.button("Delete Paragraph").clicked() && state.doc.blocks.len() > 1 {
                                        state.doc.blocks.remove(idx);
                                        state.doc.active_block = idx.saturating_sub(1);
                                        snap = true;
                                    }
                                }
                                WriteFormatTab::More => {
                                    ui.label(RichText::new("FORMATTING").size(10.5_f32).color(p.text_secondary).strong());
                                    if ui.button("Clear Direct Formatting").clicked() {
                                        block.font_size = block.style.default_size();
                                        block.bold = block.style.default_bold();
                                        block.italic = block.style == ParaStyle::Caption;
                                        block.underline = false;
                                        block.strike = false;
                                        block.color = [0x1D, 0x1D, 0x1F];
                                        snap = true;
                                    }
                                    ui.add_space(10.0_f32);
                                    ui.label(RichText::new("TRANSFORM").size(10.5_f32).color(p.text_secondary).strong());
                                    ui.horizontal(|ui| {
                                        if ui.button("UPPERCASE").clicked() { block.text = block.text.to_uppercase(); snap = true; }
                                        if ui.button("lowercase").clicked() { block.text = block.text.to_lowercase(); snap = true; }
                                    });
                                }
                            }
                        }
                        if snap { state.doc.dirty = true; }
                    }
                    WriteInspectorPanel::Document => {
                        ui.label(RichText::new("PAPER SIZE").size(10.5_f32).color(p.text_secondary).strong());
                        egui::ComboBox::from_id_salt("paper_size")
                            .selected_text(state.doc.paper_size.label())
                            .width(244.0_f32)
                            .show_ui(ui, |ui| {
                                for ps in [PaperSize::Letter, PaperSize::A4, PaperSize::Legal] {
                                    ui.selectable_value(&mut state.doc.paper_size, ps, ps.label());
                                }
                            });
                        ui.add_space(8.0_f32);
                        ui.label(RichText::new("ORIENTATION").size(10.5_f32).color(p.text_secondary).strong());
                        ui.horizontal(|ui| {
                            ui.selectable_value(&mut state.doc.landscape, false, "Portrait");
                            ui.selectable_value(&mut state.doc.landscape, true, "Landscape");
                        });
                        ui.add_space(10.0_f32);
                        ui.label(RichText::new("HEADER & FOOTER").size(10.5_f32).color(p.text_secondary).strong());
                        ui.checkbox(&mut state.doc.show_header, "Header");
                        if state.doc.show_header { ui.text_edit_singleline(&mut state.doc.header_text); }
                        ui.checkbox(&mut state.doc.show_footer, "Footer");
                        if state.doc.show_footer { ui.text_edit_singleline(&mut state.doc.footer_text); }
                        ui.add_space(10.0_f32);
                        ui.label(RichText::new("MARGINS (IN)").size(10.5_f32).color(p.text_secondary).strong());
                        ui.horizontal(|ui| {
                            ui.label("T"); ui.add(egui::DragValue::new(&mut state.doc.margin_in[0]).speed(0.05_f32).range(0.0_f32..=2.5_f32));
                            ui.label("B"); ui.add(egui::DragValue::new(&mut state.doc.margin_in[2]).speed(0.05_f32).range(0.0_f32..=2.5_f32));
                        });
                        ui.horizontal(|ui| {
                            ui.label("L"); ui.add(egui::DragValue::new(&mut state.doc.margin_in[3]).speed(0.05_f32).range(0.0_f32..=2.5_f32));
                            ui.label("R"); ui.add(egui::DragValue::new(&mut state.doc.margin_in[1]).speed(0.05_f32).range(0.0_f32..=2.5_f32));
                        });
                        ui.add_space(10.0_f32);
                        ui.checkbox(&mut state.doc.show_rulers, "Show rulers");
                        ui.add_space(10.0_f32);
                        ui.label(RichText::new("DOCUMENT INFO").size(10.5_f32).color(p.text_secondary).strong());
                        ui.label(RichText::new(format!("File: {}", state.doc.title)).color(p.text));
                        ui.label(RichText::new(format!("Words: {}", state.doc.word_count())).color(p.text));
                        ui.label(RichText::new(format!("Paragraphs: {}", state.doc.blocks.len())).color(p.text));
                        if !state.status.is_empty() {
                            ui.add_space(6.0_f32);
                            ui.label(RichText::new(&state.status).size(11.0_f32).color(p.accent));
                        }
                    }
                });
                let r = ui.max_rect();
                ui.painter().line_segment([egui::pos2(r.left(), r.top()), egui::pos2(r.left(), r.bottom())], Stroke::new(1.0_f32, p.hairline));
            });
    }

    // Central workspace with pure white elevated page
    egui::CentralPanel::default()
        .frame(Frame::new().fill(p.workspace).inner_margin(Margin::same(24)))
        .show(ctx, |ui| {
            egui::ScrollArea::both().show(ui, |ui| {
                ui.vertical_centered(|ui| {
                    let page_w = if state.doc.landscape { 840.0_f32 } else { 680.0_f32 } * state.doc.zoom;
                    let page_min_h = if state.doc.landscape { 600.0_f32 } else { 860.0_f32 } * state.doc.zoom;

                    Frame::new()
                        .fill(p.page)
                        .stroke(Stroke::new(1.0_f32, p.page_border))
                        .corner_radius(CornerRadius::same(3))
                        .inner_margin(Margin::symmetric(
                            (state.doc.margin_in[3] * 64.0_f32) as i8,
                            (state.doc.margin_in[0] * 56.0_f32) as i8,
                        ))
                        .show(ui, |ui| {
                            ui.set_width(page_w - 80.0_f32);
                            ui.set_min_height(page_min_h);

                            if state.doc.show_header && !state.doc.header_text.is_empty() {
                                ui.label(RichText::new(&state.doc.header_text).size(10.0_f32).color(Color32::GRAY));
                                ui.add_space(8.0_f32);
                            }

                            let mut pending_insert: Option<usize> = None;
                            let mut pending_dup: Option<usize> = None;
                            let mut pending_delete: Option<usize> = None;
                            let mut pending_snap = false;

                            let total_blocks = state.doc.blocks.len();
                            for i in 0..total_blocks {
                                let b = &mut state.doc.blocks[i];
                                let rt_size = (b.font_size * state.doc.zoom).max(8.0_f32);
                                let text_color = b.color32();
                                let bullet = b.bullet;

                                ui.horizontal(|ui| {
                                    if bullet {
                                        ui.label(RichText::new("•").size(rt_size).color(text_color));
                                    }
                                    let resp = ui.add(
                                        egui::TextEdit::multiline(&mut b.text)
                                            .id_salt(("write_block", i))
                                            .frame(false)
                                            .desired_width(f32::INFINITY)
                                            .desired_rows(1)
                                            .font(egui::FontId::proportional(rt_size))
                                            .text_color(text_color)
                                            .hint_text(if b.style == ParaStyle::Body && i == 0 { "Start typing…" } else { "" }),
                                    );
                                    if resp.gained_focus() || resp.clicked() || resp.secondary_clicked() {
                                        state.doc.active_block = i;
                                    }
                                    if resp.changed() {
                                        state.doc.dirty = true;
                                    }

                                    // Full right-click context menu!
                                    resp.context_menu(|ui| {
                                        ui.label(RichText::new(b.style.label()).size(11.0_f32).color(p.text_secondary));
                                        ui.separator();
                                        if ui.button("Bold").clicked() { b.bold = !b.bold; pending_snap = true; ui.close_menu(); }
                                        if ui.button("Italic").clicked() { b.italic = !b.italic; pending_snap = true; ui.close_menu(); }
                                        if ui.button("Underline").clicked() { b.underline = !b.underline; pending_snap = true; ui.close_menu(); }
                                        if ui.button("Strikethrough").clicked() { b.strike = !b.strike; pending_snap = true; ui.close_menu(); }
                                        ui.menu_button("Paragraph Style", |ui| {
                                            for st in ParaStyle::ALL {
                                                if ui.button(st.label()).clicked() {
                                                    b.style = st;
                                                    b.font_size = st.default_size();
                                                    b.bold = st.default_bold();
                                                    pending_snap = true;
                                                    ui.close_menu();
                                                }
                                            }
                                        });
                                        ui.menu_button("Align", |ui| {
                                            if ui.button("Left").clicked() { b.align = TextAlign::Left; ui.close_menu(); }
                                            if ui.button("Center").clicked() { b.align = TextAlign::Center; ui.close_menu(); }
                                            if ui.button("Right").clicked() { b.align = TextAlign::Right; ui.close_menu(); }
                                            if ui.button("Justify").clicked() { b.align = TextAlign::Justify; ui.close_menu(); }
                                        });
                                        ui.separator();
                                        if ui.button("Toggle Bullet").clicked() { b.bullet = !b.bullet; pending_snap = true; ui.close_menu(); }
                                        if ui.button("Clear Formatting").clicked() {
                                            b.font_size = b.style.default_size();
                                            b.bold = b.style.default_bold();
                                            b.italic = false;
                                            b.underline = false;
                                            b.strike = false;
                                            b.color = [0x1D, 0x1D, 0x1F];
                                            pending_snap = true;
                                            ui.close_menu();
                                        }
                                        ui.separator();
                                        if ui.button("Insert Paragraph Below").clicked() { pending_insert = Some(i + 1); ui.close_menu(); }
                                        if ui.button("Duplicate Paragraph").clicked() { pending_dup = Some(i); ui.close_menu(); }
                                        if ui.button("Delete Paragraph").clicked() && total_blocks > 1 { pending_delete = Some(i); ui.close_menu(); }
                                    });
                                });
                                ui.add_space(b.space_after);
                            }

                            if pending_snap { state.doc.dirty = true; }
                            if let Some(pos) = pending_insert {
                                state.snapshot();
                                state.doc.blocks.insert(pos, WriteBlock::new("", ParaStyle::Body));
                                state.doc.active_block = pos;
                                state.doc.dirty = true;
                            }
                            if let Some(pos) = pending_dup {
                                state.snapshot();
                                let clone = state.doc.blocks[pos].clone();
                                state.doc.blocks.insert(pos + 1, clone);
                                state.doc.active_block = pos + 1;
                                state.doc.dirty = true;
                            }
                            if let Some(pos) = pending_delete {
                                state.snapshot();
                                state.doc.blocks.remove(pos);
                                state.doc.active_block = pos.saturating_sub(1);
                                state.doc.dirty = true;
                            }

                            // Clicking anywhere in empty page space adds/focuses the bottom paragraph cleanly.
                            let remaining_h = (page_min_h - ui.min_rect().height()).max(40.0_f32);
                            let (blank_rect, blank_resp) = ui.allocate_exact_size(
                                egui::vec2(ui.available_width(), remaining_h),
                                egui::Sense::click(),
                            );
                            if blank_resp.clicked() {
                                if let Some(last) = state.doc.blocks.last() {
                                    if !last.text.is_empty() {
                                        state.doc.blocks.push(WriteBlock::new("", ParaStyle::Body));
                                    }
                                }
                                let last_idx = state.doc.blocks.len().saturating_sub(1);
                                state.doc.active_block = last_idx;
                                ui.memory_mut(|m| m.request_focus(egui::Id::new(("write_block", last_idx))));
                            }
                            let _ = blank_rect;

                            if state.doc.show_footer && !state.doc.footer_text.is_empty() {
                                ui.add_space(24.0_f32);
                                ui.label(RichText::new(&state.doc.footer_text).size(10.0_f32).color(Color32::GRAY));
                            }
                        });
                });
            });
        });

    action
}
