//! Layout matching prototype: given the walls visible around the player at zone entry
//! (minimap), pick the exile-decoder start image (`<zone> <N>.jpg`) it matches best.
//!
//! `layout-match synth <campaign-areas.json> <campaign-maps dir>`
//!     Builds fake minimaps from each decoder image (crop around the start square, random
//!     scale/rotation/offset, dropped and noise points) and reports top-1 accuracy.
//! `layout-match query <campaign-areas.json> <campaign-maps dir> <zone key> <minimap.png> [cx cy]`
//!     Scores a real minimap screenshot (player at image centre, or at cx,cy) against the zone.

use image::{GenericImageView, RgbImage};
use std::path::Path;

const W: usize = 150; // working grid (decoder images are 600x600 -> /4)
const CAP: f32 = 12.0;

struct Grid {
    dt: Vec<f32>,
}

impl Grid {
    fn at(&self, x: f32, y: f32) -> f32 {
        let (xi, yi) = (x.round() as isize, y.round() as isize);
        if xi < 0 || yi < 0 || xi >= W as isize || yi >= W as isize {
            return CAP;
        }
        self.dt[yi as usize * W + xi as usize]
    }
}

fn distance_transform(edges: &[bool]) -> Vec<f32> {
    let mut d: Vec<f32> = edges.iter().map(|&e| if e { 0.0 } else { CAP }).collect();
    let (a, b) = (1.0f32, 1.4142f32);
    for y in 0..W {
        for x in 0..W {
            let i = y * W + x;
            let mut v = d[i];
            if x > 0 { v = v.min(d[i - 1] + a); }
            if y > 0 {
                v = v.min(d[i - W] + a);
                if x > 0 { v = v.min(d[i - W - 1] + b); }
                if x + 1 < W { v = v.min(d[i - W + 1] + b); }
            }
            d[i] = v;
        }
    }
    for y in (0..W).rev() {
        for x in (0..W).rev() {
            let i = y * W + x;
            let mut v = d[i];
            if x + 1 < W { v = v.min(d[i + 1] + a); }
            if y + 1 < W {
                v = v.min(d[i + W] + a);
                if x + 1 < W { v = v.min(d[i + W + 1] + b); }
                if x > 0 { v = v.min(d[i + W - 1] + b); }
            }
            d[i] = v;
        }
    }
    d.iter().map(|v| v.min(CAP)).collect()
}

struct Layout {
    name: String,
    points: Vec<(f32, f32)>,
    grid: Grid,
    start: (f32, f32),
}

fn is_wall(p: [u8; 3]) -> bool {
    let [r, g, b] = p.map(i32::from);
    let max = r.max(g).max(b);
    max > 140 && !(g < 60 && r > 60 && b > 60) // white or green walls, not purple markers
}

fn is_start(p: [u8; 3]) -> bool {
    let [r, g, b] = p.map(i32::from);
    g < 30 && (30..120).contains(&r) && (30..120).contains(&b) && (r - b).abs() < 35
}

fn load_layout(path: &Path) -> Option<Layout> {
    let img = image::open(path).ok()?.to_rgb8();
    let (iw, ih) = img.dimensions();
    let (fx, fy) = (iw as f32 / W as f32, ih as f32 / W as f32);
    let mut edges = vec![false; W * W];
    let (mut sx, mut sy, mut sn) = (0f64, 0f64, 0f64);
    for (x, y, p) in img.enumerate_pixels() {
        let (gx, gy) = (((x as f32) / fx) as usize, ((y as f32) / fy) as usize);
        if gx >= W || gy >= W { continue; }
        if is_wall(p.0) { edges[gy * W + gx] = true; }
        if is_start(p.0) { sx += gx as f64; sy += gy as f64; sn += 1.0; }
    }
    if sn < 20.0 { return None; }
    let points = (0..W * W).filter(|&i| edges[i]).map(|i| ((i % W) as f32, (i / W) as f32)).collect();
    Some(Layout {
        name: path.file_name()?.to_string_lossy().into_owned(),
        points,
        grid: Grid { dt: distance_transform(&edges) },
        start: ((sx / sn) as f32, (sy / sn) as f32),
    })
}

/// Decoder start images of an area: `exile-decoder-<id> <N>.jpg` (no `_k` suffix).
fn decoders(area: &serde_json::Value) -> Vec<String> {
    area["maps"].as_array().into_iter().flatten().filter_map(|m| m.as_str()).filter(|m| {
        m.strip_suffix(".jpg").and_then(|s| s.rsplit_once(' ')).is_some_and(|(_, n)| n.chars().all(|c| c.is_ascii_digit()))
    }).map(str::to_owned).collect()
}

/// Best pose score of query points (player-centred minimap pixels) against a layout.
fn score(query: &[(f32, f32)], layout: &Layout) -> f32 {
    let mut best = (f32::MAX, 0.0, 0.0, 0.0, 0.0);
    let pose = |s: f32, th: f32, tx: f32, ty: f32| -> f32 {
        let (c, si) = (th.cos(), th.sin());
        let mut sum = 0.0;
        for &(x, y) in query {
            let (u, v) = (s * (c * x - si * y), s * (si * x + c * y));
            sum += layout.grid.at(layout.start.0 + tx + u, layout.start.1 + ty + v);
        }
        sum / query.len() as f32
    };
    for si in 0..10 {
        let s = 0.8 + si as f32 * 0.05;
        for ti in -4..=4 {
            let th = (ti as f32 * 2.5).to_radians();
            for ty in (-8..=8).step_by(2) {
                for tx in (-8..=8).step_by(2) {
                    let v = pose(s, th, tx as f32, ty as f32);
                    if v < best.0 { best = (v, s, th, tx as f32, ty as f32); }
                }
            }
        }
    }
    // refine translation
    let (_, s, th, bx, by) = best;
    for dy in -1..=1 {
        for dx in -1..=1 {
            let v = pose(s, th, bx + dx as f32, by + dy as f32);
            if v < best.0 { best = (v, s, th, bx + dx as f32, by + dy as f32); }
        }
    }
    // reverse term: layout walls inside the visible radius should be explained by the query
    let (fwd, s, th, tx, ty) = best;
    let (c, si) = (th.cos(), th.sin());
    let mut occ = vec![false; W * W];
    let mut reach = 0f32;
    for &(x, y) in query {
        let (u, v) = (s * (c * x - si * y), s * (si * x + c * y));
        reach = reach.max((u * u + v * v).sqrt());
        let (px, py) = ((layout.start.0 + tx + u).round(), (layout.start.1 + ty + v).round());
        if px >= 0.0 && py >= 0.0 && (px as usize) < W && (py as usize) < W { occ[py as usize * W + px as usize] = true; }
    }
    let qgrid = Grid { dt: distance_transform(&occ) };
    let (cx, cy) = (layout.start.0 + tx, layout.start.1 + ty);
    let inside: Vec<_> = layout.points.iter().filter(|&&(x, y)| ((x - cx).powi(2) + (y - cy).powi(2)).sqrt() < reach * 0.85).collect();
    let rev = if inside.is_empty() { CAP } else { inside.iter().map(|&&(x, y)| qgrid.at(x, y)).sum::<f32>() / inside.len() as f32 };
    fwd + rev
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17;
        (self.0 >> 11) as f32 / (1u64 << 53) as f32
    }
    fn range(&mut self, a: f32, b: f32) -> f32 { a + (b - a) * self.next() }
}

fn synth(layout: &Layout, radius: f32, rng: &mut Rng) -> Vec<(f32, f32)> {
    let s0 = rng.range(0.85, 1.2);
    let th0 = rng.range(-8.0, 8.0).to_radians();
    let hard = std::env::var_os("HARD").is_some();
    let off = if hard { 8.0 } else { 4.0 };
    let (ox, oy) = (rng.range(-off, off), rng.range(-off, off));
    let (px, py) = (layout.start.0 + ox, layout.start.1 + oy);
    let (c, s) = ((-th0).cos(), (-th0).sin());
    let mut out = Vec::new();
    for &(x, y) in &layout.points {
        let (dx, dy) = (x - px, y - py);
        if (dx * dx + dy * dy).sqrt() > radius || rng.next() < if hard { 0.5 } else { 0.25 } { continue; }
        let (u, v) = ((c * dx - s * dy) / s0, (s * dx + c * dy) / s0);
        out.push((u + rng.range(-1.0, 1.0), v + rng.range(-1.0, 1.0)));
    }
    for _ in 0..out.len() / if hard { 3 } else { 10 } {
        let (a, r) = (rng.range(0.0, std::f32::consts::TAU), radius / s0 * rng.next().sqrt());
        out.push((a.cos() * r, a.sin() * r));
    }
    out
}

fn subsample(points: Vec<(f32, f32)>, max: usize) -> Vec<(f32, f32)> {
    if points.len() <= max { return points; }
    let step = points.len() as f32 / max as f32;
    (0..max).map(|i| points[(i as f32 * step) as usize]).collect()
}

/// Query points from a real minimap screenshot: bright, low-saturation or explicit wall pixels.
fn minimap_points(img: &RgbImage, cx: f32, cy: f32, scale: f32) -> Vec<(f32, f32)> {
    let mut pts = Vec::new();
    for (x, y, p) in img.enumerate_pixels() {
        let [r, g, b] = p.0.map(i32::from);
        let (max, min) = (r.max(g).max(b), r.min(g).min(b));
        if max > 150 && max - min < 60 {
            pts.push(((x as f32 - cx) / scale, (y as f32 - cy) / scale));
        }
    }
    pts
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let areas: serde_json::Value = serde_json::from_slice(&std::fs::read(&args[2]).expect("areas")).expect("json");
    let maps = Path::new(&args[3]);
    let zone_layouts = |key: &str| -> Vec<Layout> {
        decoders(&areas[key]).iter().filter_map(|f| load_layout(&maps.join(f))).collect()
    };
    match args[1].as_str() {
        "synth" => {
            let mut rng = Rng(0x9e3779b97f4a7c15);
            let (mut total, mut ok) = (0, 0);
            let mut by_radius = std::collections::BTreeMap::<u32, (u32, u32)>::new();
            for (key, _) in areas.as_object().unwrap() {
                let layouts = zone_layouts(key);
                if layouts.len() < 2 { continue; }
                let mut zone_ok = 0;
                let mut zone_total = 0;
                for (truth, layout) in layouts.iter().enumerate() {
                    for radius in [20.0, 30.0, 40.0] {
                        for _ in 0..3 {
                            let q = subsample(synth(layout, radius, &mut rng), 250);
                            if q.len() < 15 { continue; }
                            let scores: Vec<f32> = layouts.iter().map(|l| score(&q, l)).collect();
                            let best = scores.iter().enumerate().min_by(|a, b| a.1.total_cmp(b.1)).unwrap().0;
                            let hit = best == truth;
                            total += 1; zone_total += 1;
                            if hit { ok += 1; zone_ok += 1; }
                            let e = by_radius.entry(radius as u32).or_default();
                            e.1 += 1; if hit { e.0 += 1; }
                        }
                    }
                }
                println!("{key:<28} {} layouts  {zone_ok}/{zone_total}", layouts.len());
            }
            for (r, (h, n)) in by_radius { println!("radius {r:>3}px/150: {h}/{n} = {:.0}%", h as f32 * 100.0 / n as f32); }
            println!("TOTAL {ok}/{total} = {:.1}%", ok as f32 * 100.0 / total as f32);
        }
        "query" => {
            let layouts = zone_layouts(&args[4]);
            let img = image::open(&args[5]).expect("minimap");
            let (w, h) = img.dimensions();
            let (cx, cy) = match (args.get(6), args.get(7)) {
                (Some(x), Some(y)) => (x.parse().unwrap(), y.parse().unwrap()),
                _ => (w as f32 / 2.0, h as f32 / 2.0),
            };
            let img = img.to_rgb8();
            for scale in [1.0f32, 1.5, 2.0, 3.0, 4.0] {
                let q = subsample(minimap_points(&img, cx, cy, scale), 300);
                let mut scores: Vec<(f32, &str)> = layouts.iter().map(|l| (score(&q, l), l.name.as_str())).collect();
                scores.sort_by(|a, b| a.0.total_cmp(&b.0));
                println!("scale {scale}: {:?}", scores.iter().map(|(s, n)| format!("{n}={s:.2}")).collect::<Vec<_>>());
            }
        }
        _ => eprintln!("usage: layout-match synth|query ..."),
    }
}
