# Compact distribution — Playframe 0.5.1

The previous installer included approximately 119 MiB of compressed upstream
development sources. Those files are now separate corresponding-source downloads;
the installer retains all nine emulator engines, both runtime variants, readable
runtime code, licenses and source directions. Game and BIOS files remain excluded.
All 18 WASM files are verified byte-for-byte identical to 0.5.0.

The source ZIP excludes generated binaries, source downloads, abandoned mobile/site
projects and test screenshots. It contains readable app/runtime code, patches, pinned
manifests, licenses, build scripts and tests. SOURCE-BUILD.txt explains restoring the
generated engines and signed PresentMon binary before building. No features are
removed. The larger NSIS compression dictionary affects installation, not app RAM.

Run python scripts/finalize-release.py after npm run package. The prepared
release/github-upload folder contains current artifacts, checksums and publishing
directions. All original engine source archives are preserved in seven independently
extractable ZIPs below 25 MiB each. Extract them together; Restore-RetroArch.ps1 joins
the split RetroArch archive and verifies its pinned hash. Packaging verifies every
reconstructed archive against the original bytes.

Publish the application source and all corresponding-source companions with the
binary release. They are optional downloads for players, not optional publishing
assets. This retains equivalent source access while keeping the app download small.
Sources retained locally in third_party/emulation-sources are not discarded.

GitHub's current limits: 25 MiB for browser repository uploads, 100 MiB per file via
Git, and under 2 GiB per Release asset. Use source files in the repository and Releases
for executable downloads. Official documentation:
https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github
https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
