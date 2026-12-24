// PearOffice — pure-Rust native desktop office suite (zero WebView, zero Electron).
// Write (Pages alternative) · Stage (Keynote alternative) · Tables (Numbers alternative).

mod formula;
mod model;
mod ooxml;
mod templates;
mod theme;
mod ui_stage;
mod ui_tables;
mod ui_write;

use eframe::egui::{self, Align, Color32, CornerRadius, Frame, Layout, Margin, RichText, Stroke};

use templates::{create_stage_deck, create_tables_wb, create_write_doc, STAGE_THEMES, TABLES_TEMPLATES, WRITE_TEMPLATES};
use theme::{apply_theme, palette, render_titlebar, AppKind, ThemeMode};
use ui_stage::{render_stage, StageAction, StageState};
use ui_tables::{render_tables, TablesAction, TablesState};
use ui_write::{render_write, WriteAction, WriteState};

enum View {
    Chooser(AppKind),
    Write(WriteState),
    Stage(StageState),
    Tables(TablesState),
}

struct PearOfficeApp {
    view: View,
    theme: ThemeMode,
    show_about: bool,
    show_palette: bool,
    palette_query: String,
    write_category: &'static str,
}

impl PearOfficeApp {
    fn new() -> Self {
        Self {
            view: View::Chooser(AppKind::Write),
            theme: ThemeMode::Light,
            show_about: false,
            show_palette: false,
            palette_query: String::new(),
            write_category: "All",
        }
    }

    fn current_kind(&self) -> AppKind {
        match &self.view {
            View::Chooser(k) => *k,
            View::Write(_) => AppKind::Write,
            View::Stage(_) => AppKind::Stage,
            View::Tables(_) => AppKind::Tables,
        }
    }

    fn window_title(&self) -> String {
        match &self.view {
            View::Chooser(k) => format!("PearOffice — {}", k.subtitle()),
            View::Write(s) => format!("{} — PearOffice Write", s.doc.title),
            View::Stage(s) => format!("{} — PearOffice Stage", s.deck.title),
            View::Tables(s) => format!("{} — PearOffice Tables", s.wb.title),
        }
    }
}

impl eframe::App for PearOfficeApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // Global Ctrl+Shift+P Command Search shortcut
        if ctx.input(|i| (i.modifiers.command || i.modifiers.ctrl) && i.modifiers.shift && i.key_pressed(egui::Key::P)) {
            self.show_palette = !self.show_palette;
            self.palette_query.clear();
        }

        let kind = self.current_kind();
        let p = palette(kind, self.theme);
        apply_theme(ctx, p, self.theme);

        // Integrated synced titlebar (matches Light/Dark app color live!)
        let title = self.window_title();
        render_titlebar(ctx, &title, p, kind.accent(self.theme.is_dark()));

        match &mut self.view {
            View::Write(state) => match render_write(ctx, state, p, self.theme) {
                WriteAction::Home => self.view = View::Chooser(AppKind::Write),
                WriteAction::ToggleTheme => self.theme = self.theme.toggle(),
                WriteAction::None => {}
            },
            View::Stage(state) => match render_stage(ctx, state, p, self.theme) {
                StageAction::Home => self.view = View::Chooser(AppKind::Stage),
                StageAction::ToggleTheme => self.theme = self.theme.toggle(),
                StageAction::None => {}
            },
            View::Tables(state) => match render_tables(ctx, state, p, self.theme) {
                TablesAction::Home => self.view = View::Chooser(AppKind::Tables),
                TablesAction::ToggleTheme => self.theme = self.theme.toggle(),
                TablesAction::None => {}
            },
            View::Chooser(selected_app) => {
                let mut next_view: Option<View> = None;

                egui::TopBottomPanel::top("chooser_header")
                    .exact_height(62.0_f32)
                    .show_separator_line(false)
                    .frame(Frame::new().fill(p.panel).inner_margin(Margin::symmetric(24, 10)))
                    .show(ctx, |ui| {
                        ui.horizontal_centered(|ui| {
                            ui.vertical(|ui| {
                                ui.label(RichText::new("PearOffice").size(20.0_f32).color(p.text).strong());
                                ui.label(
                                    RichText::new(format!("{} — choose a template", selected_app.subtitle()))
                                        .size(12.0_f32)
                                        .color(p.text_secondary),
                                );
                            });
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                if ui.button(format!("Theme: {}", self.theme.label())).clicked() {
                                    self.theme = self.theme.toggle();
                                }
                                if ui.button("Commands").clicked() {
                                    self.show_palette = true;
                                }
                                if ui.button("About").clicked() {
                                    self.show_about = true;
                                }
                            });
                        });
                        let r = ui.max_rect();
                        ui.painter().line_segment(
                            [egui::pos2(r.left(), r.bottom()), egui::pos2(r.right(), r.bottom())],
                            Stroke::new(1.0_f32, p.hairline),
                        );
                    });

                egui::SidePanel::left("chooser_apps")
                    .exact_width(204.0_f32)
                    .resizable(false)
                    .show_separator_line(false)
                    .frame(Frame::new().fill(p.panel_subtle).inner_margin(Margin::same(14)))
                    .show(ctx, |ui| {
                        ui.label(RichText::new("APPS").size(10.5_f32).color(p.text_secondary).strong());
                        ui.add_space(6.0_f32);
                        for app in [AppKind::Write, AppKind::Stage, AppKind::Tables] {
                            let active = *selected_app == app;
                            let accent = app.accent(self.theme.is_dark());
                            let btn = egui::Button::new(
                                RichText::new(format!("{}  —  {}", app.name(), app.subtitle()))
                                    .color(if active { Color32::WHITE } else { p.text })
                                    .strong(),
                            )
                            .fill(if active { accent } else { Color32::TRANSPARENT })
                            .stroke(Stroke::NONE)
                            .corner_radius(CornerRadius::same(7))
                            .min_size(egui::vec2(176.0_f32, 34.0_f32));
                            if ui.add(btn).clicked() {
                                *selected_app = app;
                            }
                            ui.add_space(4.0_f32);
                        }

                        if *selected_app == AppKind::Write {
                            ui.add_space(18.0_f32);
                            ui.label(RichText::new("CATEGORIES").size(10.5_f32).color(p.text_secondary).strong());
                            ui.add_space(4.0_f32);
                            for cat in ["All", "Basic", "Reports", "Business", "Letters", "Personal", "Newsletters"] {
                                let active = self.write_category == cat;
                                if ui.selectable_label(active, RichText::new(cat).color(if active { p.accent } else { p.text })).clicked() {
                                    self.write_category = cat;
                                }
                            }
                        }

                        let r = ui.max_rect();
                        ui.painter().line_segment(
                            [egui::pos2(r.right(), r.top()), egui::pos2(r.right(), r.bottom())],
                            Stroke::new(1.0_f32, p.hairline),
                        );
                    });

                egui::CentralPanel::default()
                    .frame(Frame::new().fill(p.workspace).inner_margin(Margin::same(28)))
                    .show(ctx, |ui| {
                        let avail_w = ui.available_width();
                        egui::ScrollArea::vertical().show(ui, |ui| match *selected_app {
                            AppKind::Write => {
                                let items: Vec<_> = WRITE_TEMPLATES
                                    .iter()
                                    .filter(|t| self.write_category == "All" || t.category == self.write_category)
                                    .collect();
                                let col_w = 196.0_f32;
                                let cols = ((avail_w / col_w).floor() as usize).max(2);
                                egui::Grid::new("write_tpl_grid")
                                    .spacing([22.0_f32, 24.0_f32])
                                    .show(ui, |ui| {
                                        for (i, tpl) in items.iter().enumerate() {
                                            let accent = Color32::from_rgb(tpl.accent[0], tpl.accent[1], tpl.accent[2]);
                                            ui.vertical(|ui| {
                                                let resp = Frame::new()
                                                    .fill(Color32::WHITE)
                                                    .stroke(Stroke::new(1.0_f32, p.page_border))
                                                    .corner_radius(CornerRadius::same(5))
                                                    .inner_margin(Margin::same(14))
                                                    .show(ui, |ui| {
                                                        ui.set_min_size(egui::vec2(146.0_f32, 184.0_f32));
                                                        let (r, _) = ui.allocate_exact_size(egui::vec2(96.0_f32, 8.0_f32), egui::Sense::hover());
                                                        ui.painter().rect_filled(r, 2.0_f32, accent);
                                                        ui.add_space(10.0_f32);
                                                        for w in [120.0_f32, 108.0_f32, 86.0_f32, 120.0_f32, 74.0_f32, 112.0_f32] {
                                                            let (lr, _) = ui.allocate_exact_size(egui::vec2(w, 4.0_f32), egui::Sense::hover());
                                                            ui.painter().rect_filled(lr, 2.0_f32, Color32::from_rgb(0xDD, 0xDF, 0xE5));
                                                            ui.add_space(5.0_f32);
                                                        }
                                                    })
                                                    .response;
                                                ui.add_space(4.0_f32);
                                                ui.label(RichText::new(tpl.name).size(13.0_f32).color(p.text).strong());
                                                ui.label(RichText::new(tpl.description).size(11.0_f32).color(p.text_secondary));
                                                let hit = ui.interact(resp.rect, egui::Id::new(("w_tpl", tpl.id)), egui::Sense::click());
                                                if hit.hovered() {
                                                    ui.painter().rect_stroke(resp.rect, 5.0_f32, Stroke::new(2.0_f32, p.accent), egui::StrokeKind::Outside);
                                                }
                                                if hit.clicked() {
                                                    next_view = Some(View::Write(WriteState::new(create_write_doc(tpl.id))));
                                                }
                                            });
                                            if (i + 1) % cols == 0 { ui.end_row(); }
                                        }
                                    });
                            }
                            AppKind::Stage => {
                                let col_w = 240.0_f32;
                                let cols = ((avail_w / col_w).floor() as usize).max(2);
                                egui::Grid::new("stage_tpl_grid")
                                    .spacing([22.0_f32, 24.0_f32])
                                    .show(ui, |ui| {
                                        for (i, t) in STAGE_THEMES.iter().enumerate() {
                                            let bg = Color32::from_rgb(t.bg[0], t.bg[1], t.bg[2]);
                                            let ink = Color32::from_rgb(t.ink[0], t.ink[1], t.ink[2]);
                                            let muted = Color32::from_rgb(t.muted[0], t.muted[1], t.muted[2]);
                                            let accent = Color32::from_rgb(t.accent[0], t.accent[1], t.accent[2]);
                                            ui.vertical(|ui| {
                                                let resp = Frame::new()
                                                    .fill(bg)
                                                    .stroke(Stroke::new(1.0_f32, p.page_border))
                                                    .corner_radius(CornerRadius::same(6))
                                                    .inner_margin(Margin::same(16))
                                                    .show(ui, |ui| {
                                                        ui.set_min_size(egui::vec2(186.0_f32, 108.0_f32));
                                                        ui.label(RichText::new("Title").size(16.0_f32).color(ink).strong());
                                                        ui.label(RichText::new("Subtitle text").size(10.0_f32).color(muted));
                                                        ui.add_space(6.0_f32);
                                                        let (r, _) = ui.allocate_exact_size(egui::vec2(30.0_f32, 3.0_f32), egui::Sense::hover());
                                                        ui.painter().rect_filled(r, 1.5_f32, accent);
                                                    })
                                                    .response;
                                                ui.add_space(4.0_f32);
                                                ui.label(RichText::new(t.name).size(13.0_f32).color(p.text).strong());
                                                ui.label(RichText::new(t.description).size(11.0_f32).color(p.text_secondary));
                                                let hit = ui.interact(resp.rect, egui::Id::new(("s_tpl", t.id)), egui::Sense::click());
                                                if hit.hovered() {
                                                    ui.painter().rect_stroke(resp.rect, 6.0_f32, Stroke::new(2.0_f32, p.accent), egui::StrokeKind::Outside);
                                                }
                                                if hit.clicked() {
                                                    next_view = Some(View::Stage(StageState::new(create_stage_deck(t.id))));
                                                }
                                            });
                                            if (i + 1) % cols == 0 { ui.end_row(); }
                                        }
                                    });
                            }
                            AppKind::Tables => {
                                let col_w = 230.0_f32;
                                let cols = ((avail_w / col_w).floor() as usize).max(2);
                                egui::Grid::new("tables_tpl_grid")
                                    .spacing([22.0_f32, 24.0_f32])
                                    .show(ui, |ui| {
                                        for (i, tpl) in TABLES_TEMPLATES.iter().enumerate() {
                                            let accent = Color32::from_rgb(tpl.accent[0], tpl.accent[1], tpl.accent[2]);
                                            ui.vertical(|ui| {
                                                let resp = Frame::new()
                                                    .fill(Color32::WHITE)
                                                    .stroke(Stroke::new(1.0_f32, p.page_border))
                                                    .corner_radius(CornerRadius::same(6))
                                                    .inner_margin(Margin::same(12))
                                                    .show(ui, |ui| {
                                                        ui.set_min_size(egui::vec2(180.0_f32, 124.0_f32));
                                                        let (hr, _) = ui.allocate_exact_size(egui::vec2(160.0_f32, 16.0_f32), egui::Sense::hover());
                                                        ui.painter().rect_filled(hr, 3.0_f32, accent);
                                                        ui.add_space(6.0_f32);
                                                        for _ in 0..4 {
                                                            ui.horizontal(|ui| {
                                                                for _ in 0..3 {
                                                                    let (cr, _) = ui.allocate_exact_size(egui::vec2(48.0_f32, 14.0_f32), egui::Sense::hover());
                                                                    ui.painter().rect_filled(cr, 2.0_f32, Color32::from_rgb(0xEF, 0xF1, 0xF4));
                                                                }
                                                            });
                                                        }
                                                    })
                                                    .response;
                                                ui.add_space(4.0_f32);
                                                ui.label(RichText::new(tpl.name).size(13.0_f32).color(p.text).strong());
                                                ui.label(RichText::new(tpl.description).size(11.0_f32).color(p.text_secondary));
                                                let hit = ui.interact(resp.rect, egui::Id::new(("t_tpl", tpl.id)), egui::Sense::click());
                                                if hit.hovered() {
                                                    ui.painter().rect_stroke(resp.rect, 6.0_f32, Stroke::new(2.0_f32, p.accent), egui::StrokeKind::Outside);
                                                }
                                                if hit.clicked() {
                                                    next_view = Some(View::Tables(TablesState::new(create_tables_wb(tpl.id))));
                                                }
                                            });
                                            if (i + 1) % cols == 0 { ui.end_row(); }
                                        }
                                    });
                            }
                        });
                    });

                if let Some(v) = next_view {
                    self.view = v;
                }
            }
        }

        // Ctrl+Shift+P Command Search palette
        if self.show_palette {
            egui::Window::new("Command Search")
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::CENTER_TOP, egui::vec2(0.0_f32, 80.0_f32))
                .fixed_size(egui::vec2(420.0_f32, 260.0_f32))
                .show(ctx, |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.palette_query).desired_width(f32::INFINITY).hint_text("Search commands…"));
                    ui.separator();
                    let q = self.palette_query.to_ascii_lowercase();
                    let items: Vec<(&str, &str)> = vec![
                        ("Open Write (Documents)", "write"),
                        ("Open Stage (Presentations)", "stage"),
                        ("Open Tables (Spreadsheets)", "tables"),
                        ("Toggle Light / Dark Theme", "theme"),
                        ("About PearOffice", "about"),
                    ];
                    for (label, id) in items {
                        if q.is_empty() || label.to_ascii_lowercase().contains(&q) {
                            if ui.selectable_label(false, RichText::new(label).color(p.text)).clicked() {
                                match id {
                                    "write" => self.view = View::Chooser(AppKind::Write),
                                    "stage" => self.view = View::Chooser(AppKind::Stage),
                                    "tables" => self.view = View::Chooser(AppKind::Tables),
                                    "theme" => self.theme = self.theme.toggle(),
                                    "about" => self.show_about = true,
                                    _ => {}
                                }
                                self.show_palette = false;
                            }
                        }
                    }
                    ui.add_space(6.0_f32);
                    if ui.button("Close").clicked() {
                        self.show_palette = false;
                    }
                });
        }

        if self.show_about {
            egui::Window::new("About PearOffice")
                .collapsible(false)
                .resizable(false)
                .show(ctx, |ui| {
                    ui.label(RichText::new("PearOffice — Native Pure-Rust Office Suite").color(p.text).strong());
                    ui.label(RichText::new("Write (Documents) · Stage (Presentations) · Tables (Spreadsheets)").color(p.text));
                    ui.add_space(6.0_f32);
                    ui.label(RichText::new("Zero WebView · Zero Electron · Local-first · MIT licensed").color(p.text_secondary));
                    ui.add_space(8.0_f32);
                    if ui.button("Close").clicked() {
                        self.show_about = false;
                    }
                });
        }
    }
}

fn main() -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("PearOffice")
            .with_decorations(false) // Integrated titlebar syncs live with Light/Dark theme!
            .with_inner_size([1320.0_f32, 840.0_f32])
            .with_min_inner_size([860.0_f32, 560.0_f32]),
        ..Default::default()
    };
    eframe::run_native(
        "PearOffice",
        options,
        Box::new(|_cc| Ok(Box::new(PearOfficeApp::new()))),
    )
}
