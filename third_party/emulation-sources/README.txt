Console Deck bundled emulation
=============================

Runtime: EmulatorJS 4.2.3, based on RetroArch/WebAssembly.
Upstream: https://github.com/EmulatorJS/EmulatorJS/tree/v4.2.3
The distribution includes each component's license, readable JS glue, core
WebAssembly binaries, upstream source snapshots, and the build framework.
Individual components retain their own licenses; see licenses/ and each
source archive. In particular, Snes9x and PicoDrive have noncommercial terms.
No ROM games or console BIOS files are included.

manifest.json records upstream source revisions, download URLs and SHA-256
checksums. submodules.json records additional pinned dependencies. Core
snapshots use each fork's last commit preceding its published build report;
bit-for-bit core reproduction has not been established. The pinned original
runtime/core release is EmulatorJS 4.2.3, SHA-256:
07d451bc06fa3ad04ab30d9b94eb63ac34ad0babee52d60357b002bde8f3850b

To inspect or rebuild the upstream engines, extract the source snapshots,
restore submodules at the manifest revisions, and follow the included build
framework and upstream https://emulatorjs.org/docs/dev/building-cores/.
Console Deck modifications are available in the accompanying source package:
third_party/emulation-patches and scripts/vendor-builtin.py.
The readable JS loader loads local unpacked cores, avoids the archive worker's
string evaluation, disables remote updates/fallbacks, and catches an optional
wake-lock permission rejection. The core WebAssembly binaries are unchanged.
