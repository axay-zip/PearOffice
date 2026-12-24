// PearOffice Stage (Keynote alternative) — polished native pure-Rust UI
// with right-click slide context menu, Light Table, Presenter View, and rich inspectors.

use eframe::egui::{self, Align, Color32, CornerRadius, Frame, Layout, Margin, RichText, Stroke};

use crate::model::{SlideData, SlideLayout, StageDeck, TransitionKind};
use crate::ooxml;
use crate::templates::STAGE_THEMES;
use crate::theme::{Palette, ThemeMode};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum StagePanel {
    Format,
    Animate,
    Document,
}

pub struct StageState {
    pub deck: StageDeck,
    pub show_nav: bool,
    pub show_inspector: bool,
    pub light_table: bool,
    pub presenting: bool,
    pub present_start: f64,
    pub panel: StagePanel,
    pub status: String,
}

impl StageState {
    pub fn new(deck: StageDeck) -> Self {
        Self {
            deck,
            show_nav: true,
            show_inspector: true,
            light_table: false,
            presenting: false,
            present_start: 0.0,
            panel: StagePanel::Format,
            status: String::new(),
        }
    }
}

pub enum StageAction {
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

pub fn render_stage(
    ctx: &egui::Context,
    state: &mut StageState,
    p: Palette,
    theme: ThemeMode,
) -> StageAction {
    let mut action = StageAction::None;

    if state.presenting {
        egui::CentralPanel::default()
            .frame(Frame::new().fill(Color32::from_rgb(0x11, 0x11, 0x13)).inner_margin(Margin::same(24)))
            .show(ctx, |ui| {
                let elapsed = (ctx.input(|i| i.time) - state.present_start).max(0.0) as u64;
                let (mins, secs) = (elapsed / 60, elapsed % 60);
                ctx.request_repaint_after(std::time::Duration::from_millis(250));

                ui.horizontal(|ui| {
                    ui.label(RichText::new(format!("{mins:02}:{secs:02}")).size(18.0_f32).color(Color32::WHITE).strong());
                    ui.separator();
                    ui.label(
                        RichText::new(format!("Slide {} of {}", state.deck.active_slide + 1, state.deck.slides.len()))
                            .color(Color32::LIGHT_GRAY),
                    );
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if ui.button("End Show").clicked() { state.presenting = false; }
                        if ui.button("Next ▶").clicked() && state.deck.active_slide + 1 < state.deck.slides.len() {
                            state.deck.active_slide += 1;
                        }
                        if ui.button("◀ Prev").clicked() && state.deck.active_slide > 0 {
                            state.deck.active_slide -= 1;
                        }
                    });
                });
                ui.add_space(16.0_f32);

                let idx = state.deck.active_slide;
                let cur = state.deck.slides[idx].clone();
                let next = state.deck.slides.get(idx + 1).cloned();

                ui.columns(2, |cols| {
                    draw_slide_card(&mut cols[0], &cur, 480.0_f32, true);
                    if let Some(n) = next {
                        cols[1].label(RichText::new("NEXT SLIDE").size(11.0_f32).color(Color32::GRAY));
                        draw_slide_card(&mut cols[1], &n, 320.0_f32, false);
                    } else {
                        cols[1].label(RichText::new("END OF PRESENTATION").size(13.0_f32).color(Color32::GRAY));
                    }
                });

                ui.add_space(18.0_f32);
                Frame::new()
                    .fill(Color32::from_rgb(0x1D, 0x1D, 0x21))
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(Margin::same(16))
                    .show(ui, |ui| {
                        ui.label(RichText::new("PRESENTER NOTES").size(10.5_f32).color(Color32::GRAY));
                        ui.add(
                            egui::TextEdit::multiline(&mut state.deck.slides[idx].notes)
                                .desired_width(f32::INFINITY)
                                .desired_rows(4)
                                .text_color(Color32::WHITE),
                        );
                    });
            });
        return action;
    }

    // Toolbar
    egui::TopBottomPanel::top("stage_toolbar")
        .exact_height(46.0_f32)
        .show_separator_line(false)
        .frame(Frame::new().fill(p.toolbar).inner_margin(Margin::symmetric(12, 6)))
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                if ui.button("Home").clicked() { action = StageAction::Home; }
                if ui.selectable_label(state.show_nav, "View").clicked() { state.show_nav = !state.show_nav; }
                if ui.selectable_label(state.light_table, "Light Table").clicked() { state.light_table = !state.light_table; }
                ui.separator();
                if ui.button("+ Add Slide").clicked() {
                    let cur = state.deck.slides[state.deck.active_slide].clone();
                    state.deck.slides.push(SlideData {
                        title: "Slide Title".into(),
                        body: "Click to add slide content.".into(),
                        notes: String::new(),
                        layout: SlideLayout::TitleBody,
                        bg: cur.bg, ink: cur.ink, muted: cur.muted, accent: cur.accent,
                        show_title: true, show_body: true, show_number: true,
                        transition: TransitionKind::Dissolve, transition_duration: 0.8_f32,
                    });
                    state.deck.active_slide = state.deck.slides.len() - 1;
                    state.deck.dirty = true;
                }
                if ui.button("▶ Present").clicked() {
                    state.presenting = true;
                    state.present_start = ctx.input(|i| i.time);
                }
                ui.separator();
                if ui.button("Open…").clicked() {
                    if let Some(path) = rfd::FileDialog::new().add_filter("PowerPoint", &["pptx"]).pick_file() {
                        match ooxml::load_pptx(&path) {
                            Ok(deck) => { state.deck = deck; state.status = "Opened".into(); }
                            Err(e) => state.status = format!("Open failed: {e}"),
                        }
                    }
                }
                if ui.button("Save").clicked() {
                    let target = state.deck.file_path.clone().or_else(|| {
                        rfd::FileDialog::new().set_file_name(&state.deck.title).add_filter("PowerPoint", &["pptx"]).save_file()
                    });
                    if let Some(path) = target {
                        match ooxml::save_pptx(&state.deck, &path) {
                            Ok(()) => { state.deck.file_path = Some(path); state.deck.dirty = false; state.status = "Saved".into(); }
                            Err(e) => state.status = format!("Save failed: {e}"),
                        }
                    }
                }

                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    for (panel, label) in [
                        (StagePanel::Document, "Document"),
                        (StagePanel::Animate, "Animate"),
                        (StagePanel::Format, "Format"),
                    ] {
                        let active = state.show_inspector && state.panel == panel;
                        if ui.selectable_label(active, label).clicked() {
                            if active { state.show_inspector = false; }
                            else { state.show_inspector = true; state.panel = panel; }
                        }
                    }
                    if ui.button(theme.label()).clicked() { action = StageAction::ToggleTheme; }
                });
            });
            draw_bottom_line(ui, p);
        });

    // Slide navigator with right-click menu
    if state.show_nav && !state.light_table {
        egui::SidePanel::left("stage_nav")
            .exact_width(216.0_f32)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel).inner_margin(Margin::same(12)))
            .show(ctx, |ui| {
                ui.label(RichText::new(format!("SLIDES ({})", state.deck.slides.len())).size(10.5_f32).color(p.text_secondary).strong());
                ui.separator();

                let mut op: Option<(&str, usize)> = None;
                egui::ScrollArea::vertical().show(ui, |ui| {
                    for i in 0..state.deck.slides.len() {
                        let selected = i == state.deck.active_slide;
                        let s = &state.deck.slides[i];
                        ui.horizontal(|ui| {
                            ui.label(RichText::new(format!("{}", i + 1)).size(11.0_f32).color(p.text_secondary));
                            let stroke = if selected { Stroke::new(2.0_f32, p.accent) } else { Stroke::new(1.0_f32, p.hairline) };
                            let resp = Frame::new()
                                .fill(s.bg32())
                                .stroke(stroke)
                                .corner_radius(CornerRadius::same(4))
                                .inner_margin(Margin::same(8))
                                .show(ui, |ui| {
                                    ui.set_min_size(egui::vec2(150.0_f32, 84.0_f32));
                                    ui.label(RichText::new(&s.title).size(10.0_f32).color(s.ink32()).strong());
                                    ui.label(RichText::new(s.body.chars().take(28).collect::<String>()).size(8.0_f32).color(s.muted32()));
                                })
                                .response;
                            let hit = ui.interact(resp.rect, egui::Id::new(("slide_thumb", i)), egui::Sense::click());
                            if hit.clicked() { state.deck.active_slide = i; }
                            hit.context_menu(|ui| {
                                if ui.button("New Slide Below").clicked() { op = Some(("new", i)); ui.close_menu(); }
                                if ui.button("Duplicate Slide").clicked() { op = Some(("dup", i)); ui.close_menu(); }
                                ui.separator();
                                if ui.button("Move Up").clicked() && i > 0 { op = Some(("up", i)); ui.close_menu(); }
                                if ui.button("Move Down").clicked() && i + 1 < state.deck.slides.len() { op = Some(("down", i)); ui.close_menu(); }
                                ui.separator();
                                if ui.button("Present from Here").clicked() { op = Some(("present", i)); ui.close_menu(); }
                                if ui.button("Delete Slide").clicked() && state.deck.slides.len() > 1 { op = Some(("del", i)); ui.close_menu(); }
                            });
                        });
                        ui.add_space(6.0_f32);
                    }
                });

                if let Some((kind, i)) = op {
                    match kind {
                        "new" => {
                            let cur = state.deck.slides[i].clone();
                            state.deck.slides.insert(i + 1, SlideData {
                                title: "New Slide".into(), body: String::new(), notes: String::new(),
                                layout: SlideLayout::TitleBody,
                                bg: cur.bg, ink: cur.ink, muted: cur.muted, accent: cur.accent,
                                show_title: true, show_body: true, show_number: true,
                                transition: TransitionKind::Dissolve, transition_duration: 0.8_f32,
                            });
                            state.deck.active_slide = i + 1;
                        }
                        "dup" => {
                            let c = state.deck.slides[i].clone();
                            state.deck.slides.insert(i + 1, c);
                            state.deck.active_slide = i + 1;
                        }
                        "up" => { state.deck.slides.swap(i, i - 1); state.deck.active_slide = i - 1; }
                        "down" => { state.deck.slides.swap(i, i + 1); state.deck.active_slide = i + 1; }
                        "present" => { state.deck.active_slide = i; state.presenting = true; state.present_start = ctx.input(|inp| inp.time); }
                        "del" => { state.deck.slides.remove(i); state.deck.active_slide = i.saturating_sub(1); }
                        _ => {}
                    }
                    state.deck.dirty = true;
                }

                let r = ui.max_rect();
                ui.painter().line_segment([egui::pos2(r.right(), r.top()), egui::pos2(r.right(), r.bottom())], Stroke::new(1.0_f32, p.hairline));
            });
    }

    // Right inspector
    if state.show_inspector {
        egui::SidePanel::right("stage_inspector")
            .exact_width(280.0_f32)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new().fill(p.panel).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    let idx = state.deck.active_slide;
                    match state.panel {
                        StagePanel::Format => {
                            let s = &mut state.deck.slides[idx];
                            ui.label(RichText::new("SLIDE LAYOUT").size(10.5_f32).color(p.text_secondary).strong());
                            egui::ComboBox::from_id_salt("slide_layout")
                                .selected_text(s.layout.label())
                                .width(244.0_f32)
                                .show_ui(ui, |ui| {
                                    for l in [SlideLayout::TitleSubtitle, SlideLayout::TitleBody, SlideLayout::Section, SlideLayout::TwoColumn, SlideLayout::Blank] {
                                        ui.selectable_value(&mut s.layout, l, l.label());
                                    }
                                });
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("APPEARANCE").size(10.5_f32).color(p.text_secondary).strong());
                            ui.checkbox(&mut s.show_title, "Title");
                            ui.checkbox(&mut s.show_body, "Body");
                            ui.checkbox(&mut s.show_number, "Slide number");
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("BACKGROUND").size(10.5_f32).color(p.text_secondary).strong());
                            ui.horizontal(|ui| {
                                ui.color_edit_button_srgb(&mut s.bg);
                                ui.label(RichText::new("Fill").color(p.text));
                            });
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("SLIDE ACTIONS").size(10.5_f32).color(p.text_secondary).strong());
                            ui.horizontal(|ui| {
                                if ui.button("Duplicate").clicked() {
                                    let clone = state.deck.slides[idx].clone();
                                    state.deck.slides.insert(idx + 1, clone);
                                    state.deck.active_slide = idx + 1;
                                }
                                if ui.button("Delete").clicked() && state.deck.slides.len() > 1 {
                                    state.deck.slides.remove(idx);
                                    state.deck.active_slide = idx.saturating_sub(1);
                                }
                            });
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("PRESENTER NOTES").size(10.5_f32).color(p.text_secondary).strong());
                            ui.add(egui::TextEdit::multiline(&mut state.deck.slides[state.deck.active_slide].notes).desired_width(f32::INFINITY).desired_rows(4));
                        }
                        StagePanel::Animate => {
                            let s = &mut state.deck.slides[idx];
                            ui.label(RichText::new("TRANSITION").size(10.5_f32).color(p.text_secondary).strong());
                            for t in TransitionKind::ALL {
                                ui.selectable_value(&mut s.transition, t, t.label());
                            }
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("TIMING").size(10.5_f32).color(p.text_secondary).strong());
                            ui.add(egui::Slider::new(&mut s.transition_duration, 0.2_f32..=3.0_f32).suffix(" s").text("Duration"));
                        }
                        StagePanel::Document => {
                            ui.label(RichText::new("THEME").size(10.5_f32).color(p.text_secondary).strong());
                            for t in STAGE_THEMES {
                                if ui.button(t.name).clicked() {
                                    state.deck.theme_name = t.name.into();
                                    for sl in &mut state.deck.slides {
                                        sl.bg = t.bg; sl.ink = t.ink; sl.muted = t.muted; sl.accent = t.accent;
                                    }
                                }
                            }
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("SLIDE SIZE").size(10.5_f32).color(p.text_secondary).strong());
                            ui.horizontal(|ui| {
                                ui.selectable_value(&mut state.deck.widescreen, true, "16:9 Wide");
                                ui.selectable_value(&mut state.deck.widescreen, false, "4:3 Std");
                            });
                            ui.add_space(10.0_f32);
                            ui.label(RichText::new("SLIDESHOW SETTINGS").size(10.5_f32).color(p.text_secondary).strong());
                            ui.checkbox(&mut state.deck.auto_play, "Auto-play on open");
                            ui.checkbox(&mut state.deck.loop_show, "Loop slideshow");
                            if !state.status.is_empty() {
                                ui.add_space(6.0_f32);
                                ui.label(RichText::new(&state.status).size(11.0_f32).color(p.accent));
                            }
                        }
                    }
                });
                let r = ui.max_rect();
                ui.painter().line_segment([egui::pos2(r.left(), r.top()), egui::pos2(r.left(), r.bottom())], Stroke::new(1.0_f32, p.hairline));
            });
    }

    // Center slide canvas or Light Table
    egui::CentralPanel::default()
        .frame(Frame::new().fill(p.workspace).inner_margin(Margin::same(28)))
        .show(ctx, |ui| {
            if state.light_table {
                ui.label(RichText::new("Light Table — click a slide to edit").color(p.text_secondary));
                ui.add_space(12.0_f32);
                egui::ScrollArea::vertical().show(ui, |ui| {
                    ui.horizontal_wrapped(|ui| {
                        for i in 0..state.deck.slides.len() {
                            let s = state.deck.slides[i].clone();
                            let selected = i == state.deck.active_slide;
                            ui.vertical(|ui| {
                                let resp = Frame::new()
                                    .fill(s.bg32())
                                    .stroke(if selected { Stroke::new(2.5_f32, p.accent) } else { Stroke::new(1.0_f32, p.hairline) })
                                    .corner_radius(CornerRadius::same(6))
                                    .inner_margin(Margin::same(16))
                                    .show(ui, |ui| {
                                        ui.set_min_size(egui::vec2(220.0_f32, 124.0_f32));
                                        ui.label(RichText::new(&s.title).size(13.0_f32).color(s.ink32()).strong());
                                        ui.label(RichText::new(s.body.chars().take(60).collect::<String>()).size(10.0_f32).color(s.muted32()));
                                    })
                                    .response;
                                ui.label(RichText::new(format!("Slide {}", i + 1)).size(11.0_f32).color(p.text_secondary));
                                if ui.interact(resp.rect, egui::Id::new(("lt_slide", i)), egui::Sense::click()).clicked() {
                                    state.deck.active_slide = i;
                                    state.light_table = false;
                                }
                            });
                            ui.add_space(16.0_f32);
                        }
                    });
                });
            } else {
                ui.centered_and_justified(|ui| {
                    let s = &mut state.deck.slides[state.deck.active_slide];
                    let slide_w = 780.0_f32;
                    let slide_h = if state.deck.widescreen { 438.0_f32 } else { 585.0_f32 };
                    let ink = s.ink32();
                    let muted = s.muted32();
                    let accent = s.accent32();

                    Frame::new()
                        .fill(s.bg32())
                        .stroke(Stroke::new(1.0_f32, p.page_border))
                        .corner_radius(CornerRadius::same(4))
                        .inner_margin(Margin::same(48))
                        .show(ui, |ui| {
                            ui.set_min_size(egui::vec2(slide_w, slide_h));
                            ui.set_max_size(egui::vec2(slide_w, slide_h));
                            if s.show_title {
                                ui.add(
                                    egui::TextEdit::singleline(&mut s.title)
                                        .frame(false)
                                        .desired_width(f32::INFINITY)
                                        .font(egui::FontId::proportional(36.0_f32))
                                        .text_color(ink),
                                );
                            }
                            ui.add_space(12.0_f32);
                            let (bar_rect, _) = ui.allocate_exact_size(egui::vec2(64.0_f32, 4.0_f32), egui::Sense::hover());
                            ui.painter().rect_filled(bar_rect, 2.0_f32, accent);
                            ui.add_space(18.0_f32);
                            if s.show_body {
                                ui.add(
                                    egui::TextEdit::multiline(&mut s.body)
                                        .frame(false)
                                        .desired_width(f32::INFINITY)
                                        .desired_rows(6)
                                        .font(egui::FontId::proportional(19.0_f32))
                                        .text_color(muted),
                                );
                            }
                            if s.show_number {
                                ui.with_layout(Layout::bottom_up(Align::RIGHT), |ui| {
                                    ui.label(RichText::new(format!("{}", state.deck.active_slide + 1)).size(12.0_f32).color(muted));
                                });
                            }
                        });
                });
            }
        });

    action
}

fn draw_slide_card(ui: &mut egui::Ui, s: &SlideData, width: f32, large: bool) {
    let height = width * 9.0_f32 / 16.0_f32;
    Frame::new()
        .fill(s.bg32())
        .corner_radius(CornerRadius::same(6))
        .inner_margin(Margin::same(if large { 28 } else { 18 }))
        .show(ui, |ui| {
            ui.set_min_size(egui::vec2(width, height));
            ui.label(RichText::new(&s.title).size(if large { 28.0_f32 } else { 18.0_f32 }).color(s.ink32()).strong());
            ui.add_space(8.0_f32);
            ui.label(RichText::new(&s.body).size(if large { 15.0_f32 } else { 11.0_f32 }).color(s.muted32()));
        });
}
