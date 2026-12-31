use crate::app::settings::{AppSettings, load_settings};
use crate::decode::as_shot::as_shot;
use crate::decode::formats::is_raw_file;
use crate::decode::image_loader::load_base_image_from_bytes;
use crate::library::file_ops::read_file_mapped;
use crate::render::adjustment_utils::{base_look, default_adjustments};
use crate::render::color_space::{luminance, working_to_srgb};
use crate::render::image_processing::{apply_exposure, apply_srgb_to_linear, downscale_f32_image};
use crate::render::options::resolve_render_options;
use glam::Vec3;
use image::DynamicImage;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::Path;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, Default)]
pub struct Grade {
    brightness: f64,
    contrast: f64,
    temperature: f64,
    tint: f64,
    saturation: f64,
    blacks: f64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Look {
    Natural,
    Pearl,
    French,
    Airy,
    Cream,
    Film,
    Forest,
    Sunset,
    Mono,
    Reference(Grade),
}

impl Look {
    fn grade(self) -> Grade {
        let (brightness, contrast, temperature, tint, saturation, blacks) = match self {
            Self::Natural => (0., 2., 1., 0., 0., 0.),
            Self::Pearl => (0.16, -5., -2., 2., -7., 4.),
            Self::French => (-0.06, 12., 6., 2., -10., 5.),
            Self::Airy => (0.19, -9., -4., 0., -11., 8.),
            Self::Cream => (0.10, -8., 7., 1., -9., 6.),
            Self::Film => (-0.04, 9., 3., -3., -13., 10.),
            Self::Forest => (0.02, 6., -3., -4., -5., 2.),
            Self::Sunset => (0.03, 4., 12., 3., 4., 1.),
            Self::Mono => (0., 14., 0., 0., -100., -3.),
            Self::Reference(grade) => return grade,
        };
        Grade {
            brightness,
            contrast,
            temperature,
            tint,
            saturation,
            blacks,
        }
    }
}

struct Sample {
    dark: f64,
    mid: f64,
    bright: f64,
    warmth: f64,
    magenta: f64,
    chroma: f64,
}

fn sample(image: &DynamicImage, is_raw: bool, exposure: f32) -> Sample {
    let preview = downscale_f32_image(image, 512, 512);
    let linear = if is_raw {
        preview
    } else {
        apply_srgb_to_linear(preview)
    };
    let preview = apply_exposure(linear, exposure).into_rgb32f();
    let mut bins = [0u32; 256];
    let mut color = Vec3::ZERO;
    let mut weight = 0.;
    let to_srgb = working_to_srgb();
    for pixel in preview.pixels() {
        let y = luminance(&pixel.0).clamp(0., 1.);
        bins[(y * 255.).round() as usize] += 1;
        let rgb = (to_srgb * Vec3::from_array(pixel.0)).clamp(Vec3::ZERO, Vec3::ONE);
        let rgb = rgb / rgb.max_element().max(0.001);
        let [r, g, b] = rgb.to_array();
        let w = y * (1. - y);
        color += Vec3::new(
            r - b,
            (r + b) * 0.5 - g,
            rgb.max_element() - rgb.min_element(),
        ) * w;
        weight += w;
    }
    let percentile = |p: f64| {
        let mut remaining = (p * f64::from(preview.width() * preview.height())).ceil() as u32;
        let index = bins
            .iter()
            .position(|&n| {
                remaining = remaining.saturating_sub(n);
                remaining == 0
            })
            .unwrap_or(255);
        (index as f64 + 0.5) / 256.
    };
    let [warmth, magenta, chroma] = (color / weight.max(1.)).as_dvec3().to_array();
    Sample {
        dark: percentile(0.1),
        mid: percentile(0.5),
        bright: percentile(0.99),
        warmth,
        magenta,
        chroma,
    }
}

pub fn adjustments(
    image: &DynamicImage,
    is_raw: bool,
    exposure: f32,
    look: Look,
    strength: u8,
) -> Value {
    let s = sample(image, is_raw, exposure);
    let grade = look.grade();
    let k = f64::from(strength.min(100)) / 100.;
    let pressure = ((s.bright - 0.63) / 0.36).clamp(0., 1.);
    let lift = ((0.07 - s.dark) / 0.07).clamp(0., 1.);
    let ev = (s.mid.clamp(0.21, 0.42) / s.mid).log2() * 0.38;
    let headroom = (0.97 / s.bright).log2().max(0.);
    let monochrome = grade.saturation <= -100. && strength >= 100;
    let brightness = grade.brightness.clamp(-0.5, 0.5);
    json!({
        "exposure": ev.clamp(-0.10, headroom.min(0.45)) * k,
        "brightness": (brightness + (0.09 - brightness.max(0.) * 0.6) * pressure) * k,
        "contrast": grade.contrast.clamp(-25., 25.) * k,
        "highlights": -pressure * 22. * k,
        "whites": -pressure * 5. * k,
        "shadows": lift * 18. * k,
        "blacks": grade.blacks.clamp(-15., 15.) * k,
        "clarity": -4. * k,
        "temperature": grade.temperature.clamp(-20., 20.) * k,
        "tint": grade.tint.clamp(-15., 15.) * k,
        "monochromeEnabled": monochrome,
        "saturation": if monochrome { 0. } else { grade.saturation.clamp(-100., 35.) * k },
        "activeTools": {"basic":true, "whiteBalance":true, "colorPresence":true, "presence":true}
    })
}

fn read_sample(path: &str, settings: &AppSettings) -> Result<Sample, String> {
    let bytes = read_file_mapped(Path::new(path)).map_err(|e| e.to_string())?;
    let image = load_base_image_from_bytes(&bytes, path, true, settings, None)
        .map_err(|e| e.to_string())?;
    let is_raw = is_raw_file(path);
    let base = base_look(
        &default_adjustments(Path::new(path)),
        is_raw,
        as_shot(path),
        resolve_render_options(settings, is_raw),
    );
    Ok(sample(&image, is_raw, base.exposure))
}

#[tauri::command]
pub async fn portrait_reference(
    before: String,
    after: String,
    app_handle: tauri::AppHandle,
) -> Result<Grade, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let settings = load_settings(app_handle).unwrap_or_default();
        let a = read_sample(&before, &settings)?;
        let b = read_sample(&after, &settings)?;
        Ok(Grade {
            brightness: (b.mid / a.mid).log2().clamp(-0.5, 0.5) * 0.7,
            contrast: ((b.bright - b.dark) - (a.bright - a.dark)) * 65.,
            blacks: (b.dark - a.dark) * 95.,
            temperature: (b.warmth - a.warmth) * 60.,
            tint: (b.magenta - a.magenta) * 65.,
            saturation: if b.chroma < 0.01 && a.chroma > 0.04 {
                -100.
            } else {
                ((b.chroma + 0.03) / (a.chroma + 0.03) - 1.).clamp(-1., 0.6) * 75.
            },
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
