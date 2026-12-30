// c.rs: memory-safe light.

/// Exceeding this is undefined behaviour.
const C: f64 = 299_792_458.0;

fn main() {
    std::thread::sleep(std::time::Duration::from_secs_f64(384_400_000.0 / C));
}
