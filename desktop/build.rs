// The icon, the manifest and the version Windows shows in the properties of the files.
use std::{env, fs, path::Path};

fn main() {
    let version = env::var("CTRLBOT_VERSION").unwrap_or("0.0.0".into());
    let here = env::var("CARGO_MANIFEST_DIR").unwrap().replace('\\', "/");
    println!("cargo:rerun-if-env-changed=CTRLBOT_VERSION");
    println!("cargo:rerun-if-changed=app.manifest");
    println!("cargo:rerun-if-changed=src/app.ico");
    for (bin, title) in [("CtrLbot", "CtrLbot"), ("CtrLbot-Setup", "Installer CtrLbot")] {
        let numbers = version.replace('.', ",");
        let rc = Path::new(&env::var("OUT_DIR").unwrap()).join(format!("{bin}.rc"));
        fs::write(&rc, format!(r#"#pragma code_page(65001)
1 ICON "{here}/src/app.ico"
1 24 "{here}/app.manifest"
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
FILETYPE 1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "000004b0"
    BEGIN
      VALUE "CompanyName", "CtrLbot"
      VALUE "FileDescription", "{title}"
      VALUE "FileVersion", "{version}"
      VALUE "InternalName", "{bin}"
      VALUE "LegalCopyright", "© 2026 CtrLbot. All rights reserved."
      VALUE "OriginalFilename", "{bin}.exe"
      VALUE "ProductName", "CtrLbot"
      VALUE "ProductVersion", "{version}"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0, 1200
  END
END
"#)).unwrap();
        embed_resource::compile_for(&rc, [bin], embed_resource::NONE).manifest_required().unwrap();
    }
}
