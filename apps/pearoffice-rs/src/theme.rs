// Pre-2026 calm iWork-inspired visual system in pure Rust (eframe/egui).
// Fixes strong_text_color contrast, hairlines, and integrated titlebar syncing.

use eframe::egui::{self, Color32, CornerRadius, Frame, Margin, Stroke, Visuals};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AppKind {
    Write,
    Stage,
    Tables,
}

impl AppKind {
    pub fn name(self) -> &'static str {
        match self {
            AppKind::Write => "Write",
            AppKind::Stage => "Stage",
            AppKind::Tables => "Tables",
        }
    }

    pub fn subtitle(self) -> &'static str {
        match self {
            AppKind::Write => "Documents",
            AppKind::Stage => "Presentations",
            AppKind::Tables => "Spreadsheets",
        }
    }

    pub fn accent(self, dark: bool) -> Color32 {
        match (self, dark) {
            (AppKind::Write, false) => Color32::from_rgb(0x0A, 0x66, 0xD6),
            (AppKind::Write, true) => Color32::from_rgb(0x4C, 0x9D, 0xFF),
            (AppKind::Stage, false) => Color32::from_rgb(0xB8, 0x6A, 0x00),
            (AppKind::Stage, true) => Color32::from_rgb(0xF5, 0xA6, 0x23),
            (AppKind::Tables, false) => Color32::from_rgb(0x1F, 0x7A, 0x44),
            (AppKind::Tables, true) => Color32::from_rgb(0x4C, 0xD0, 0x80),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ThemeMode {
    Light,
    Dark,
}

impl ThemeMode {
    pub fn is_dark(self) -> bool {
        self == ThemeMode::Dark
    }

    pub fn toggle(self) -> Self {
        match self {
            ThemeMode::Light => ThemeMode::Dark,
            ThemeMode::Dark => ThemeMode::Light,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            ThemeMode::Light => "Light",
            ThemeMode::Dark => "Dark",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Palette {
    pub workspace: Color32,
    pub toolbar: Color32,
    pub panel: Color32,
    pub panel_subtle: Color32,
    pub control: Color32,
    pub control_hover: Color32,
    pub text: Color32,
    pub text_secondary: Color32,
    pub hairline: Color32,
    pub accent: Color32,
    pub on_accent: Color32,
    pub page: Color32,
    pub page_ink: Color32,
    pub page_border: Color32,
}

pub fn palette(app: AppKind, mode: ThemeMode) -> Palette {
    let dark = mode.is_dark();
    let accent = app.accent(dark);
    if dark {
        Palette {
            workspace: Color32::from_rgb(0x1A, 0x1A, 0x1D),
            toolbar: Color32::from_rgb(0x25, 0x25, 0x29),
            panel: Color32::from_rgb(0x23, 0x23, 0x27),
            panel_subtle: Color32::from_rgb(0x1E, 0x1E, 0x22),
            control: Color32::from_rgb(0x32, 0x32, 0x38),
            control_hover: Color32::from_rgb(0x3E, 0x3E, 0x45),
            text: Color32::from_rgb(0xF2, 0xF2, 0xF5),
            text_secondary: Color32::from_rgb(0xA6, 0xA6, 0xAE),
            hairline: Color32::from_rgb(0x38, 0x38, 0x3F),
            accent,
            on_accent: Color32::from_rgb(0x10, 0x11, 0x14),
            page: Color32::WHITE,
            page_ink: Color32::from_rgb(0x1D, 0x1D, 0x1F),
            page_border: Color32::from_rgb(0x45, 0x45, 0x4C),
        }
    } else {
        Palette {
            workspace: Color32::from_rgb(0xEA, 0xEA, 0xED),
            toolbar: Color32::from_rgb(0xF6, 0xF6, 0xF8),
            panel: Color32::from_rgb(0xF5, 0xF5, 0xF7),
            panel_subtle: Color32::from_rgb(0xEC, 0xEC, 0xF0),
            control: Color32::WHITE,
            control_hover: Color32::from_rgb(0xEF, 0xEF, 0xF3),
            text: Color32::from_rgb(0x1D, 0x1D, 0x1F),
            text_secondary: Color32::from_rgb(0x5E, 0x5F, 0x66),
            hairline: Color32::from_rgb(0xD4, 0xD4, 0xDA),
            accent,
            on_accent: Color32::WHITE,
            page: Color32::WHITE,
            page_ink: Color32::from_rgb(0x1D, 0x1D, 0x1F),
            page_border: Color32::from_rgb(0xCF, 0xCF, 0xD6),
        }
    }
}

pub fn apply_theme(ctx: &egui::Context, p: Palette, mode: ThemeMode) {
    let mut v = if mode.is_dark() {
        Visuals::dark()
    } else {
        Visuals::light()
    };

    v.dark_mode = mode.is_dark();
    v.panel_fill = p.panel;
    v.window_fill = p.panel;
    v.extreme_bg_color = p.control;
    v.faint_bg_color = p.panel_subtle;
    v.override_text_color = Some(p.text);
    v.selection.bg_fill = p.accent;
    v.selection.stroke = Stroke::new(1.0_f32, p.accent);
    v.window_corner_radius = CornerRadius::same(10);
    v.window_stroke = Stroke::new(1.0_f32, p.hairline);
    v.menu_corner_radius = CornerRadius::same(8);

    v.widgets.inactive.bg_fill = p.control;
    v.widgets.inactive.weak_bg_fill = p.control;
    v.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, p.hairline);
    v.widgets.inactive.corner_radius = CornerRadius::same(6);
    v.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, p.text);

    v.widgets.hovered.bg_fill = p.control_hover;
    v.widgets.hovered.weak_bg_fill = p.control_hover;
    v.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, p.hairline);
    v.widgets.hovered.corner_radius = CornerRadius::same(6);
    v.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, p.text);

    v.widgets.active.bg_fill = p.accent;
    v.widgets.active.weak_bg_fill = p.accent;
    v.widgets.active.bg_stroke = Stroke::new(1.0_f32, p.accent);
    v.widgets.active.corner_radius = CornerRadius::same(6);
    v.widgets.active.fg_stroke = Stroke::new(1.0_f32, p.on_accent);

    v.widgets.open.bg_fill = p.control_hover;
    v.widgets.open.bg_stroke = Stroke::new(1.0_f32, p.accent);
    v.widgets.open.fg_stroke = Stroke::new(1.0_f32, p.text);

    v.widgets.noninteractive.bg_fill = p.panel;
    v.widgets.noninteractive.bg_stroke = Stroke::new(1.0_f32, p.hairline);
    v.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, p.text);

    ctx.set_visuals(v);

    let mut style = (*ctx.style()).clone();
    style.spacing.item_spacing = egui::vec2(8.0_f32, 6.0_f32);
    style.spacing.button_padding = egui::vec2(10.0_f32, 5.0_f32);
    style.spacing.window_margin = Margin::same(12);
    style.spacing.interact_size.y = 26.0_f32;
    style.spacing.menu_margin = Margin::same(6);
    ctx.set_style(style);
}

/// Renders a crisp integrated titlebar that syncs with the app's Light/Dark toolbar color.
/// Supports dragging the window, double-clicking to maximize, and Minimize/Maximize/Close buttons.
pub fn render_titlebar(ctx: &egui::Context, title: &str, p: Palette, app_dot: Color32) {
    egui::TopBottomPanel::top("custom_titlebar")
        .exact_height(32.0_f32)
        .show_separator_line(false)
        .frame(
            Frame::new()
                .fill(p.toolbar)
                .inner_margin(Margin::symmetric(12, 0)),
        )
        .show(ctx, |ui| {
            let rect = ui.max_rect();
            let drag_resp = ui.interact(
                rect,
                egui::Id::new("titlebar_drag"),
                egui::Sense::click_and_drag(),
            );
            if drag_resp.drag_started_by(egui::PointerButton::Primary) {
                ctx.send_viewport_cmd(egui::ViewportCommand::StartDrag);
            }
            if drag_resp.double_clicked() {
                let maxed = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
                ctx.send_viewport_cmd(egui::ViewportCommand::Maximized(!maxed));
            }

            ui.horizontal_centered(|ui| {
                // Subtle colored app badge dot
                let (dot_rect, _) = ui.allocate_exact_size(egui::vec2(10.0_f32, 10.0_f32), egui::Sense::hover());
                ui.painter().circle_filled(dot_rect.center(), 4.5_f32, app_dot);
                ui.add_space(4.0_f32);
                ui.label(egui::RichText::new(title).size(12.0_f32).color(p.text_secondary).strong());

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let close_btn = egui::Button::new(
                        egui::RichText::new("✕").size(11.5_f32).color(p.text_secondary),
                    )
                    .fill(Color32::TRANSPARENT)
                    .stroke(Stroke::NONE)
                    .min_size(egui::vec2(34.0_f32, 26.0_f32));
                    if ui.add(close_btn).on_hover_text("Close").clicked() {
                        ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                    }

                    let max_btn = egui::Button::new(
                        egui::RichText::new("☐").size(11.5_f32).color(p.text_secondary),
                    )
                    .fill(Color32::TRANSPARENT)
                    .stroke(Stroke::NONE)
                    .min_size(egui::vec2(34.0_f32, 26.0_f32));
                    if ui.add(max_btn).on_hover_text("Maximize / Restore").clicked() {
                        let maxed = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
                        ctx.send_viewport_cmd(egui::ViewportCommand::Maximized(!maxed));
                    }

                    let min_btn = egui::Button::new(
                        egui::RichText::new("—").size(11.5_f32).color(p.text_secondary),
                    )
                    .fill(Color32::TRANSPARENT)
                    .stroke(Stroke::NONE)
                    .min_size(egui::vec2(34.0_f32, 26.0_f32));
                    if ui.add(min_btn).on_hover_text("Minimize").clicked() {
                        ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(true));
                    }
                });
            });

            // Subtle 1px hairline at bottom
            let y = rect.bottom();
            ui.painter().line_segment(
                [egui::pos2(rect.left(), y), egui::pos2(rect.right(), y)],
                Stroke::new(1.0_f32, p.hairline),
            );
        });
}
