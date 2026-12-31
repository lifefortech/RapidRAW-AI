use crate::app::settings::{AppSettings, load_settings};
use crate::decode::as_shot::as_shot;
use crate::decode::formats::is_raw_file;
use crate::decode::image_loader::load_base_image_from_bytes;
use crate::library::file_ops::read_file_mapped;
use crate::render::adjustment_utils::{base_look, default_adjustments};
use crate::render::color_space::{luminance, srgb_transfer, working_to_srgb};
use crate::render::image_processing::{
    apply_exposure, apply_srgb_to_linear, downscale_f32_image, smoothstep,
};
use crate::render::options::resolve_render_options;
use glam::Vec3;
use image::{DynamicImage, Rgb32FImage};
use ndarray::Array4;
use ort::{session::Session, value::Tensor};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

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
            Self::Natural => (0.09, 4., 0., 0., -2., 0.),
            Self::Pearl => (0.17, -3., -2., 0.5, -6., 3.),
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

const DETECTOR_SIZE: usize = 640;

static FACE_METER: LazyLock<Option<Mutex<Session>>> = LazyLock::new(|| {
    let model = PathBuf::from(std::env::var_os("ORT_DYLIB_PATH")?)
        .with_file_name("face_detection_yunet_2023mar.onnx");
    if !model.is_file() {
        return None;
    }
    match crate::ai::models::load_session(&model) {
        Ok(session) => Some(Mutex::new(session)),
        Err(error) => {
            log::warn!("Portrait metering unavailable: {error}");
            None
        }
    }
});

fn meter_faces(image: &Rgb32FImage, session: &Mutex<Session>) -> anyhow::Result<Option<f64>> {
    let (width, height) = image.dimensions();
    if width.min(height) < 16 || width.max(height) as usize > DETECTOR_SIZE {
        return Ok(None);
    }
    let mut input = Array4::<f32>::zeros((1, 3, DETECTOR_SIZE, DETECTOR_SIZE));
    let to_srgb = working_to_srgb();
    let transfer = srgb_transfer();
    for (x, y, pixel) in image.enumerate_pixels() {
        let rgb = (to_srgb * Vec3::from_array(pixel.0)).clamp(Vec3::ZERO, Vec3::ONE);
        for c in 0..3 {
            input[[0, c, y as usize, x as usize]] = transfer.encode(rgb[2 - c]) * 255.;
        }
    }
    let input = Tensor::from_array(input)?;
    let mut session = session.lock().unwrap();
    let outputs = session.run(ort::inputs![&input])?;
    let mut proposals = Vec::new();
    for stride in [8, 16, 32] {
        let tensor = |name: &str| -> anyhow::Result<&[f32]> {
            let output = outputs
                .get(format!("{name}_{stride}"))
                .ok_or_else(|| anyhow::anyhow!("Unexpected YuNet outputs"))?;
            Ok(output.try_extract_tensor::<f32>()?.1)
        };
        let cols = DETECTOR_SIZE / stride;
        let scale = stride as f32;
        let scores = tensor("cls")?.iter().zip(tensor("obj")?);
        for (index, ((&class, &object), bbox)) in
            scores.zip(tensor("bbox")?.as_chunks::<4>().0).enumerate()
        {
            let score = class.clamp(0., 1.) * object.clamp(0., 1.);
            if score < 0.78 * 0.78 {
                continue;
            }
            let cx = ((index % cols) as f32 + bbox[0]) * scale;
            let cy = ((index / cols) as f32 + bbox[1]) * scale;
            let w = bbox[2].exp() * scale;
            let h = bbox[3].exp() * scale;
            if w.min(h) >= 16.
                && cx >= 0.
                && cy >= 0.
                && cx < image.width() as f32
                && cy < image.height() as f32
            {
                proposals.push((score, cx, cy, w, h));
            }
        }
    }
    drop(outputs);
    drop(session);
    proposals.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
    let mut regions: Vec<(f32, f32, f32, f32)> = Vec::new();
    let mut readings = Vec::new();
    for (_, x, y, w, h) in proposals {
        if regions.iter().any(|&(cx, cy, width, height)| {
            (x - cx).abs() < width * 0.5 && (y - cy).abs() < height * 0.5
        }) {
            continue;
        }
        let mut samples = Vec::with_capacity(49);
        for j in -3..=3 {
            for i in -3..=3 {
                let px = (x + i as f32 * w * 0.088).round();
                let py = (y + j as f32 * h * 0.09).round();
                if px >= 0.
                    && py >= 0.
                    && let Some(pixel) = image.get_pixel_checked(px as u32, py as u32)
                {
                    samples.push(luminance(&pixel.0));
                }
            }
        }
        if samples.len() < 25 {
            continue;
        }
        samples.sort_unstable_by(f32::total_cmp);
        readings.push(samples[samples.len() * 3 / 5] as f64);
        regions.push((x, y, w, h));
    }
    if readings.is_empty() {
        return Ok(None);
    }
    log::info!("Portrait metering: {} face(s)", readings.len());
    let avg = readings.iter().sum::<f64>() / readings.len() as f64;
    let brightest = readings.into_iter().fold(0., f64::max);
    Ok(Some(0.6 * avg + 0.4 * brightest))
}

struct Sample {
    neutral: Vec3,
    faces: Option<f64>,
    dark: f64,
    mid: f64,
    bright: f64,
    warmth: f64,
    magenta: f64,
    chroma: f64,
}

fn sample(image: &DynamicImage, is_raw: bool, exposure: f32, portrait: bool) -> Sample {
    let preview = downscale_f32_image(image, 512, 512);
    let linear = if is_raw {
        preview
    } else {
        apply_srgb_to_linear(preview)
    };
    let preview = apply_exposure(linear, exposure).into_rgb32f();
    let mut bins = [0u32; 256];
    let mut neutral = Vec3::ZERO;
    let mut color = Vec3::ZERO;
    let mut weight = 0.;
    let to_srgb = working_to_srgb();
    for pixel in preview.pixels() {
        let y = luminance(&pixel.0).clamp(0., 1.);
        bins[(y * 255.).round() as usize] += 1;
        let rgb = (to_srgb * Vec3::from_array(pixel.0)).clamp(Vec3::ZERO, Vec3::ONE);
        let peak = rgb.max_element();
        let rgb = rgb / peak.max(0.001);
        let [r, g, b] = rgb.to_array();
        if portrait {
            let neutral_weight = smoothstep(0.45, 0.67, y)
                * (1. - smoothstep(0.24, 0.42, 1. - rgb.min_element()))
                * (1. - smoothstep(0.94, 1., peak));
            neutral += Vec3::new(r - b, (r + b) * 0.5 - g, 1.) * neutral_weight;
        }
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
    let confidence = smoothstep(
        0.002,
        0.018,
        neutral.z / (preview.width() * preview.height()) as f32,
    );
    let faces = if portrait && let Some(detector) = FACE_METER.as_ref() {
        meter_faces(&preview, detector).unwrap_or_else(|err| {
            log::warn!("Portrait metering failed: {err}");
            None
        })
    } else {
        None
    };
    Sample {
        neutral: neutral * (confidence / neutral.z.max(1.)),
        faces,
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
    has_white_balance: bool,
) -> Value {
    let portrait = matches!(look, Look::Natural | Look::Pearl);
    let s = sample(image, is_raw, exposure, portrait);
    let mut grade = look.grade();
    if portrait && !has_white_balance {
        let cast = s.neutral.x as f64;
        grade.temperature -= (cast.signum() * (cast.abs() - 0.035).max(0.) * 55.).clamp(-15., 15.);
        grade.tint -= (s.neutral.y as f64 * 50.).clamp(-4., 4.);
    }
    let k = f64::from(strength.min(100)) / 100.;
    let pressure = ((s.bright - 0.63) / 0.36).clamp(0., 1.);
    let lift = ((0.07 - s.dark) / 0.07).clamp(0., 1.);
    let scene_ev = (s.mid.clamp(0.21, 0.42) / s.mid).log2() * 0.38;
    let (ev, fill) = match s.faces {
        Some(level) => {
            let level = level.max(0.01);
            let face_ev = (level.clamp(0.24, 0.48) / level).log2().clamp(-0.5, 1.);
            (0.25 * scene_ev + 0.38 * face_ev, face_ev)
        }
        None => (scene_ev, 0.),
    };
    let headroom = (0.97 / s.bright).log2().max(0.);
    let monochrome = grade.saturation <= -100. && strength >= 100;
    let brightness = (grade.brightness + 0.12 * fill).clamp(-0.5, 0.5);
    let clarity = match look {
        Look::Natural => 2.,
        Look::Pearl => -2.,
        _ => -4.,
    };
    json!({
        "exposure": ev.clamp(-0.10, headroom.min(0.45)) * k,
        "brightness": (brightness + (0.09 - brightness.max(0.) * 0.6) * pressure) * k,
        "contrast": grade.contrast.clamp(-25., 25.) * k,
        "highlights": -pressure * 22. * k,
        "whites": -pressure * 5. * k,
        "shadows": (lift * if portrait { 13. } else { 18. } + fill.max(0.) * 12.) * k,
        "blacks": grade.blacks.clamp(-15., 15.) * k,
        "clarity": clarity * k,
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
    Ok(sample(&image, is_raw, base.exposure, false))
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
