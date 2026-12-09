//! Подготовка страниц GitHub Pages из `docs/*/README.md`: `cargo run --bin prepare-pages`.

fn main() {
    let root = std::env::current_dir().expect("текущая папка");
    match trademind::tools::prepare_pages(&root) {
        Ok(lines) => lines.iter().for_each(|line| println!("{line}")),
        Err(error) => {
            eprintln!("{error}");
            std::process::exit(1);
        }
    }
}
