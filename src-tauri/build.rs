fn main() {
    tauri_build::build();
    // Tauri embeds Common Controls v6 into binary targets only. The GNU unit-test
    // harness also imports TaskDialogIndirect and needs the identical resource.
    // Keep the application's generated icon/version/manifest resource intact.
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu") {
        let resource =
            std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("libresource.a");
        println!("cargo:rustc-link-arg={}", resource.display());
    }
}
