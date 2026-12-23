//! The air of the weather, bit by bit as in JS: tests/weather-field.test.mjs flies the same lines and holds the same sums.
use gokyuzu_fdm::cloud_field::Place;
use gokyuzu_fdm::weather_field::{grip_of, WeatherField};

fn sum(kind: &str, seed: i32, y: f64) -> u32 {
    let mut f = WeatherField::new(kind, seed, vec![Place { x: 10000.0, z: -5000.0, r: 14000.0, y }]);
    let mut h: u32 = 2166136261;
    let mut add = |v: f64| { let b = v.to_bits(); h = (h ^ b as u32).wrapping_mul(16777619); h = (h ^ (b >> 32) as u32).wrapping_mul(16777619); };
    for i in 0..12000 {
        let t = i as f64;
        let (x, z, y) = (-90000.0 + t * 15.0, 60000.0 - t * 11.0, 150.0 + (i * 37 % 12900) as f64);
        let a = f.air_at(x, y, z, 100.0, t * 0.05);
        for v in [a.x, a.y, a.z, a.gx, a.gz, a.shake, a.cloud, a.rain, a.snow, a.ice] { add(v); }
        let w = f.wet_at(x, z, 100.0);
        add(w);
        add(grip_of(w));
    }
    h
}

#[test]
fn the_same_air_as_in_js() {
    let golden: Vec<(&str, i32, f64, u32)> = include_str!("weather_field.txt").lines().filter(|l| !l.is_empty()).map(|l| { let mut p = l.split(' '); (p.next().unwrap(), p.next().unwrap().parse().unwrap(), p.next().unwrap().parse().unwrap(), p.next().unwrap().parse().unwrap()) }).collect();
    assert_eq!(golden.len(), 11);
    for (kind, seed, y, want) in golden { assert_eq!(sum(kind, seed, y), want, "{kind} {seed} {y}"); }
}
