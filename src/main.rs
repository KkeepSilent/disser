#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    std::process::exit(trademind::cli::run(&args).await);
}
