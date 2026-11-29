PresentMon 2.3.0 command-line x64 component

Official binary: https://github.com/GameTechDev/PresentMon/releases/download/v2.3.0/PresentMon-2.3.0-x64.exe
Official source and command-line documentation: https://github.com/GameTechDev/PresentMon/tree/v2.3.0
SHA-256: 690533cf5c2591ef571a3037aa4c205c8e75860ef3f56927bf3a98acf7198485
Authenticode signature verified valid when acquired on 2026-11-17.

Playframe uses only the ETW command-line capture, scoped to an explicitly chosen PID,
with a unique session name. Standalone captures have a 60-second deadline; an explicitly
pinned live HUD captures until hidden, game exit or app quit. No injection features or automatic
elevation are enabled. LICENSE.txt and THIRD_PARTY.txt accompany this component.

For source archive builds, download the official asset above into this directory as
PresentMon.exe and verify its SHA-256 before running npm run package. The source ZIP
omits executable binaries; installer and portable releases include this component.
