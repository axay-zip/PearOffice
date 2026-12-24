// PearOffice Tables (Numbers alternative) — polished native pure-Rust UI
// with right-click cell menu, live formulas, sheet tabs, and quick-stats strip.

use eframe::egui::{self, Align, Color32, Frame, Layout, Margin, RichText, Stroke};

use crate::formula::{col_label, display_cell, format_number, sheet_column_stats};
use crate::model::{CellFormat, SheetData, TablesWorkbook};
use crate::ooxml;
use crate::theme::{Palette, ThemeMode};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum TablesPanel {
    Format,
    Organize,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum TablesFormatTab {
    Table,
    Cell,
    Text,
    Arrange,
}

pub struct TablesState {
    pub wb: TablesWorkbook,
    pub show_inspector: bool,
    pub panel: TablesPanel,
    pub format_tab: TablesFormatTab,
    pub status: String,
}

impl TablesState {
    pub fn new(wb: TablesWorkbook) -> Self {
        Self {
            wb,
            show_inspector: true,
            panel: TablesPanel::Format,
            format_tab: TablesFormatTab::Table,
            status: String::new(),
        }
    }
}

pub enum TablesAction {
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

pub fn render_tables(
    ctx: &egui::Context,
    state: &mut TablesState,
    p: Palette,
    theme: ThemeMode,
) -> TablesAction {
    let mut action = TablesAction::None;

    // Toolbar
    egui::TopBottomPanel::top("tables_toolbar")
        .exact_height(46.0_f32)
        .show_separator_line(false)
        .frame(Frame::new().fill(p.toolbar).inner_margin(Margin::symmetric(12, 6)))
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                if ui.button("Home").clicked() { action = TablesAction::Home; }
                ui.separator();
                if ui.button("+ Row").clicked() {
                    let s = &mut state.wb.sheets[state.wb.active_sheet];
                    s.cells.push(vec![String::new(); s.cols]);
                    s.rows += 1;
                    state.wb.dirty = true;
                }
                if ui.button("+ Column").clicked() {
                    let s = &mut state.wb.sheets[state.wb.active_sheet];
                    for row in &mut s.cells { row.push(String::new()); }
                    s.cols += 1;
                    state.wb.dirty = true;
                }
                ui.separator();
                if ui.button("Open…").clicked() {
                    if let Some(path) = rfd::FileDialog::new().add_filter("Excel Workbook", &["xlsx"]).pick_file() {
                        match ooxml::load_xlsx(&path) {
                            Ok(wb) => { state.wb = wb; state.status = "Opened".into(); }
                            Err(e) => state.status = format!("Open failed: {e}"),
                        }
                    }
                }
                if ui.button("Save").clicked() {
                    let target = state.wb.file_path.clone().or_else(|| {
                        rfd::FileDialog::new().set_file_name(&state.wb.title).add_filter("Excel Workbook", &["xlsx"]).save_file()
                    });
                    if let Some(path) = target {
                        match ooxml::save_xlsx(&state.wb, &path) {
                            Ok(()) => { state.wb.file_path = Some(path); state.wb.dirty = false; state.status = "Saved".into(); }
                            Err(e) => state.status = format!("Save failed: {e}"),
                        }
                    }
                }

                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    for (panel, label) in [(TablesPanel::Organize, "Organize"), (TablesPanel::Format, "Format")] {
                        let active = state.show_inspector && state.panel == panel;
                        if ui.selectable_label(active, label).clicked() {
                            if active { state.show_inspector = false; }
                            else { state.show_inspector = true; state.panel = panel; }
                        }
                    }
                    if ui.button(theme.label()).clicked() { action = TablesAction::ToggleTheme; }
                });
            });
            draw_bottom_line(ui, p);
        });

    // Sheet tabs bar + formula editor
    egui::TopBottomPanel::top("tables_sheet_tabs")
        .exact_height(36.0_f32)
        .show_separator_line(false)
        .frame(Frame::new().fill(p.panel_subtle).inner_margin(Margin::symmetric(12, 4)))
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                if ui.button("+").clicked() {
                    let n = state.wb.sheets.len() + 1;
                    state.wb.sheets.push(SheetData::new(format!("Sheet {n}"), 10, 5, [0x1F, 0x7A, 0x44]));
                    state.wb.active_sheet = n - 1;
                }
                for i in 0..state.wb.sheets.len() {
                    let name = state.wb.sheets[i].name.clone();
                    if ui.selectable_label(state.wb.active_sheet == i, name).clicked() {
                        state.wb.active_sheet = i;
                    }
                }
                ui.separator();
                let (sr, sc) = state.wb.selected;
                ui.label(RichText::new(format!("{}{}", col_label(sc), sr + 1)).size(11.5_f32).color(p.text_secondary).strong());
                if let Some(cell) = state.wb.sheets[state.wb.active_sheet].cells.get_mut(sr).and_then(|r| r.get_mut(sc)) {
                    ui.add(egui::TextEdit::singleline(cell).desired_width(260.0_f32).hint_text("Value or =SUM(B2:B5)"));
                }
            });
            draw_bottom_line(ui, p);
        });

    // Bottom quick-stats strip
    egui::TopBottomPanel::bottom("tables_stats")
        .exact_height(28.0_f32)
        .show_separator_line(false)
        .frame(Frame::new().fill(p.panel).inner_margin(Margin::symmetric(14, 4)))
        .show(ctx, |ui| {
            let s = &state.wb.sheets[state.wb.active_sheet];
            ui.horizontal_centered(|ui| {
                if let Some(st) = sheet_column_stats(s, state.wb.selected.1) {
                    ui.label(RichText::new(format!("Sum: {}", format_number(st.sum))).color(p.text));
                    ui.separator();
                    ui.label(RichText::new(format!("Average: {}", format_number(st.avg))).color(p.text));
                    ui.separator();
                    ui.label(RichText::new(format!("Min: {}", format_number(st.min))).color(p.text));
                    ui.separator();
                    ui.label(RichText::new(format!("Max: {}", format_number(st.max))).color(p.text));
                    ui.separator();
                    ui.label(RichText::new(format!("Count: {}", st.count)).color(p.text));
                } else {
                    ui.label(RichText::new("Select a numeric column to view Sum, Average, Min, Max and Count.").size(11.0_f32).color(p.text_secondary));
                }
            });
            let r = ui.max_rect();
            ui.painter().line_segment([egui::pos2(r.left(), r.top()), egui::pos2(r.right(), r.top())], Stroke::new(1.0_f32, p.hairline));
        });

    // Right inspector
    if state.show_inspector {
        egui::SidePanel::right("tables_inspector")
            .exact_width(280.0_f32)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| match state.panel {
                    TablesPanel::Format => {
                        ui.horizontal(|ui| {
                            ui.selectable_value(&mut state.format_tab, TablesFormatTab::Table, "Table");
                            ui.selectable_value(&mut state.format_tab, TablesFormatTab::Cell, "Cell");
                            ui.selectable_value(&mut state.format_tab, TablesFormatTab::Text, "Text");
                            ui.selectable_value(&mut state.format_tab, TablesFormatTab::Arrange, "Arrange");
                        });
                        ui.separator();
                        let s = &mut state.wb.sheets[state.wb.active_sheet];
                        match state.format_tab {
                            TablesFormatTab::Table => {
                                ui.label(RichText::new("HEADERS & GRID").size(10.5_f32).color(p.text_secondary).strong());
                                ui.checkbox(&mut s.header_row, "Header row");
                                ui.checkbox(&mut s.header_col, "Header column");
                                ui.checkbox(&mut s.alternating_rows, "Alternating row colour");
                                ui.checkbox(&mut s.show_grid, "Show grid lines");
                                ui.add_space(10.0_f32);
                                ui.label(RichText::new("ACCENT").size(10.5_f32).color(p.text_secondary).strong());
                                ui.color_edit_button_srgb(&mut s.accent);
                            }
                            TablesFormatTab::Cell => {
                                ui.label(RichText::new("DATA FORMAT").size(10.5_f32).color(p.text_secondary).strong());
                                for fmt in CellFormat::ALL {
                                    ui.selectable_value(&mut state.wb.cell_format, fmt, fmt.label());
                                }
                                ui.add_space(10.0_f32);
                                ui.add(egui::DragValue::new(&mut state.wb.decimals).range(0..=8).prefix("Decimals: "));
                            }
                            TablesFormatTab::Text => {
                                ui.label(RichText::new("CELL TEXT").size(10.5_f32).color(p.text_secondary).strong());
                                ui.label(RichText::new("Use the formula bar above or click any cell to edit. Right-click a cell for row, column, and sort actions.").size(12.0_f32).color(p.text_secondary));
                            }
                            TablesFormatTab::Arrange => {
                                ui.label(RichText::new("WORKBOOK").size(10.5_f32).color(p.text_secondary).strong());
                                ui.label(RichText::new(format!("File: {}", state.wb.title)).color(p.text));
                                ui.label(RichText::new(format!("Sheets: {}", state.wb.sheets.len())).color(p.text));
                                if !state.status.is_empty() {
                                    ui.add_space(6.0_f32);
                                    ui.label(RichText::new(&state.status).size(11.0_f32).color(p.accent));
                                }
                            }
                        }
                    }
                    TablesPanel::Organize => {
                        ui.label(RichText::new("SORT").size(10.5_f32).color(p.text_secondary).strong());
                        let col = state.wb.selected.1;
                        ui.label(RichText::new(format!("Column {}", col_label(col))).color(p.text));
                        if ui.button("Sort Ascending (A→Z)").clicked() {
                            let s = &mut state.wb.sheets[state.wb.active_sheet];
                            let start = if s.header_row { 1 } else { 0 };
                            if start < s.rows { s.cells[start..].sort_by(|a, b| a[col].cmp(&b[col])); state.wb.dirty = true; }
                        }
                        if ui.button("Sort Descending (Z→A)").clicked() {
                            let s = &mut state.wb.sheets[state.wb.active_sheet];
                            let start = if s.header_row { 1 } else { 0 };
                            if start < s.rows { s.cells[start..].sort_by(|a, b| b[col].cmp(&a[col])); state.wb.dirty = true; }
                        }
                    }
                });
                let r = ui.max_rect();
                ui.painter().line_segment([egui::pos2(r.left(), r.top()), egui::pos2(r.left(), r.bottom())], Stroke::new(1.0_f32, p.hairline));
            });
    }

    // Center spreadsheet grid with right-click cell context menu
    egui::CentralPanel::default()
        .frame(Frame::new().fill(p.workspace).inner_margin(Margin::same(24)))
        .show(ctx, |ui| {
            let s_idx = state.wb.active_sheet;
            let mut op: Option<(&str, usize, usize)> = None;

            egui::ScrollArea::both().show(ui, |ui| {
                let rows = state.wb.sheets[s_idx].rows;
                let cols = state.wb.sheets[s_idx].cols;
                let header_row = state.wb.sheets[s_idx].header_row;
                let alt = state.wb.sheets[s_idx].alternating_rows;
                let accent = state.wb.sheets[s_idx].accent32();

                Frame::new()
                    .fill(Color32::WHITE)
                    .stroke(Stroke::new(1.0_f32, p.page_border))
                    .inner_margin(Margin::same(12))
                    .show(ui, |ui| {
                        egui::Grid::new("tables_grid").spacing([2.0_f32, 2.0_f32]).show(ui, |ui| {
                            ui.label("");
                            for c in 0..cols {
                                ui.add_sized([128.0_f32, 22.0_f32], egui::Label::new(RichText::new(col_label(c)).size(10.5_f32).color(Color32::GRAY).strong()));
                            }
                            ui.end_row();

                            for r in 0..rows {
                                ui.add_sized([28.0_f32, 26.0_f32], egui::Label::new(RichText::new(format!("{}", r + 1)).size(10.5_f32).color(Color32::GRAY)));
                                for c in 0..cols {
                                    let is_sel = state.wb.selected == (r, c);
                                    let is_head = header_row && r == 0;
                                    let fill = if is_head {
                                        accent.linear_multiply(0.14_f32)
                                    } else if alt && r % 2 == 1 {
                                        Color32::from_rgb(0xF6, 0xF7, 0xF9)
                                    } else {
                                        Color32::WHITE
                                    };
                                    let border = if is_sel {
                                        Stroke::new(2.0_f32, p.accent)
                                    } else {
                                        Stroke::new(0.5_f32, Color32::from_rgb(0xDC, 0xDE, 0xE2))
                                    };
                                    let display = display_cell(&state.wb.sheets[s_idx], r, c);
                                    Frame::new()
                                        .fill(fill)
                                        .stroke(border)
                                        .inner_margin(Margin::symmetric(6, 3))
                                        .show(ui, |ui| {
                                            ui.set_min_size(egui::vec2(124.0_f32, 22.0_f32));
                                            let resp = if is_sel {
                                                let ed = ui.add(
                                                    egui::TextEdit::singleline(&mut state.wb.sheets[s_idx].cells[r][c])
                                                        .frame(false)
                                                        .desired_width(120.0_f32)
                                                        .text_color(p.page_ink),
                                                );
                                                if ed.changed() { state.wb.dirty = true; }
                                                ed
                                            } else {
                                                let lbl = ui.add(
                                                    egui::Label::new(RichText::new(display).color(p.page_ink)).sense(egui::Sense::click()),
                                                );
                                                if lbl.clicked() || lbl.secondary_clicked() {
                                                    state.wb.selected = (r, c);
                                                }
                                                lbl
                                            };

                                            resp.context_menu(|ui| {
                                                ui.label(RichText::new(format!("{}{}", col_label(c), r + 1)).size(11.0_f32).color(p.text_secondary));
                                                ui.separator();
                                                if ui.button("Clear Cell").clicked() { op = Some(("clear", r, c)); ui.close_menu(); }
                                                ui.separator();
                                                if ui.button("Insert Row Above").clicked() { op = Some(("row_above", r, c)); ui.close_menu(); }
                                                if ui.button("Insert Row Below").clicked() { op = Some(("row_below", r, c)); ui.close_menu(); }
                                                if ui.button("Delete Row").clicked() { op = Some(("row_del", r, c)); ui.close_menu(); }
                                                ui.separator();
                                                if ui.button("Insert Column Left").clicked() { op = Some(("col_left", r, c)); ui.close_menu(); }
                                                if ui.button("Insert Column Right").clicked() { op = Some(("col_right", r, c)); ui.close_menu(); }
                                                if ui.button("Delete Column").clicked() { op = Some(("col_del", r, c)); ui.close_menu(); }
                                                ui.separator();
                                                if ui.button("Sort Ascending (A→Z)").clicked() { op = Some(("sort_asc", r, c)); ui.close_menu(); }
                                                if ui.button("Sort Descending (Z→A)").clicked() { op = Some(("sort_desc", r, c)); ui.close_menu(); }
                                            });
                                        });
                                }
                                ui.end_row();
                            }
                        });
                    });
            });

            if let Some((kind, r, c)) = op {
                let s = &mut state.wb.sheets[s_idx];
                match kind {
                    "clear" => s.cells[r][c].clear(),
                    "row_above" => { s.cells.insert(r, vec![String::new(); s.cols]); s.rows += 1; }
                    "row_below" => { s.cells.insert(r + 1, vec![String::new(); s.cols]); s.rows += 1; }
                    "row_del" if s.rows > 1 => { s.cells.remove(r); s.rows -= 1; state.wb.selected.0 = r.saturating_sub(1); }
                    "col_left" => { for row in &mut s.cells { row.insert(c, String::new()); } s.cols += 1; }
                    "col_right" => { for row in &mut s.cells { row.insert(c + 1, String::new()); } s.cols += 1; }
                    "col_del" if s.cols > 1 => { for row in &mut s.cells { row.remove(c); } s.cols -= 1; state.wb.selected.1 = c.saturating_sub(1); }
                    "sort_asc" => { let st = if s.header_row { 1 } else { 0 }; if st < s.rows { s.cells[st..].sort_by(|a, b| a[c].cmp(&b[c])); } }
                    "sort_desc" => { let st = if s.header_row { 1 } else { 0 }; if st < s.rows { s.cells[st..].sort_by(|a, b| b[c].cmp(&a[c])); } }
                    _ => {}
                }
                state.wb.dirty = true;
            }
        });

    action
}
