"""Restore checksum-pinned release inputs on the GitHub Windows build runner."""
from pathlib import Path
import concurrent.futures
import hashlib
import json
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / "third_party/emulation-sources"

def download(item):
    destination, url, checksum = item
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and hashlib.sha256(destination.read_bytes()).hexdigest() == checksum:
        return
    temporary = destination.with_suffix(destination.suffix + ".download")
    request = urllib.request.Request(url, headers={"User-Agent": "Playframe-release-builder"})
    with urllib.request.urlopen(request, timeout=120) as response, temporary.open("wb") as output:
        while chunk := response.read(1024 * 1024):
            output.write(chunk)
    if hashlib.sha256(temporary.read_bytes()).hexdigest() != checksum:
        raise ValueError(f"Checksum mismatch for {destination.name}")
    temporary.replace(destination)
    print(f"Verified {destination.name}", flush=True)

def main():
    jobs = []
    for manifest in ("manifest.json", "submodules.json"):
        for item in json.loads((SOURCES / manifest).read_text(encoding="utf-8")):
            name = item["component"]
            if not name.endswith(".tar.gz"):
                name += ".tar.gz"
            if Path(name).name != name:
                raise ValueError("Invalid source archive name")
            jobs.append((SOURCES / name, item["url"], item["sha256"]))
    jobs.append((
        ROOT / "third_party/presentmon/PresentMon.exe",
        "https://github.com/GameTechDev/PresentMon/releases/download/v2.3.0/PresentMon-2.3.0-x64.exe",
        "690533cf5c2591ef571a3037aa4c205c8e75860ef3f56927bf3a98acf7198485",
    ))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        list(executor.map(download, jobs))

if __name__ == "__main__":
    main()
