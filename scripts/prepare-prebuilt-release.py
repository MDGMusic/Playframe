"""Verify the already-tested Windows artifacts transferred through Git blobs."""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]

def main():
    folder = ROOT / "release/prebuilt"
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    output = ROOT / "release/github-upload"
    output.mkdir(parents=True, exist_ok=True)
    if "--checksums" in sys.argv:
        report = []
        for file in sorted(output.iterdir()):
            if file.suffix in {".exe", ".zip"}:
                assert file.stat().st_size < 100 * 1024 * 1024
                report.append({"name": file.name, "bytes": file.stat().st_size,
                               "MiB": round(file.stat().st_size / 1048576, 2),
                               "sha256": hashlib.sha256(file.read_bytes()).hexdigest()})
        assert len(report) == 10, "Expected installer, portable, source and seven source companions"
        (output / "sizes-and-checksums.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf-8")
        (output / "UPLOAD-GUIDE.md").write_text(
            "# Playframe downloads\n\nInstall the Windows x64 setup executable, or extract the complete portable ZIP. "
            "The build is unsigned. No ROMs or BIOS files are included.\n\n"
            "The application source ZIP and all seven emulator-source companions provide the corresponding sources. "
            "Keep them available with the binaries. See SOURCE-BUILD.txt inside the application source ZIP for rebuilding.\n\n"
            "sizes-and-checksums.json lists each downloadable archive's exact size and SHA-256.\n", encoding="utf-8")
        return
    allowed = {"Playframe_0.6.0_x64-setup.exe", "Playframe-portable-windows-x64.zip"}
    assert {item["name"] for item in manifest["assets"]} == allowed
    for item in manifest["assets"]:
        destination = output / item["name"]
        with destination.open("wb") as target:
            for part in item["parts"]:
                assert Path(part["name"]).name == part["name"]
                data = (folder / part["name"]).read_bytes()
                assert len(data) == part["bytes"]
                assert hashlib.sha256(data).hexdigest() == part["sha256"]
                target.write(data)
        assert destination.stat().st_size == item["bytes"]
        assert hashlib.sha256(destination.read_bytes()).hexdigest() == item["sha256"]
        print(f"Verified original artifact: {destination.name}", flush=True)
    with ZipFile(output / "Playframe-portable-windows-x64.zip") as archive:
        assert archive.testzip() is None
        binary = archive.read("Playframe/Playframe.exe")
        assert binary[:2] == b"MZ"
        offset = struct.unpack_from("<I", binary, 0x3C)[0]
        assert binary[offset:offset+4] == b"PE\0\0"
        assert struct.unpack_from("<H", binary, offset+4)[0] == 0x8664
        assert struct.unpack_from("<H", binary, offset+24+68)[0] == 2
        assert archive.read("Playframe/WebView2Loader.dll") == (ROOT / "src-tauri/resources/WebView2Loader.dll").read_bytes()
        assert hashlib.sha256(archive.read("Playframe/presentmon/PresentMon.exe")).hexdigest() == "690533cf5c2591ef571a3037aa4c205c8e75860ef3f56927bf3a98acf7198485"

if __name__ == "__main__":
    main()
