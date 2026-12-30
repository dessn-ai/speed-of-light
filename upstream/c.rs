// c.rs: memory-safe light.

/// Exceeding this is undefined behaviour.
const C: f64 = 299_792_458.0;

fn main() {
    let metres = std::env::args().nth(1).map_or(384_400_000.0, |m| m.parse().unwrap());
    std::thread::sleep(std::time::Duration::from_secs_f64(metres / C));
}
