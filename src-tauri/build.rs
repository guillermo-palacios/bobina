fn main() {
    // Van dentro del programa, y Tauri no avisa a Cargo cuando cambian.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
