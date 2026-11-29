# Customization

Theme data is independent of rendering logic and stored as version 1 JSON. The visual editor previews edits immediately; named themes can be saved, duplicated, selected, reset, imported and exported. Settings retain the selected theme ID. Invalid version, types, colors, enums or out-of-range numeric values produce an error rather than replacing a working theme.

Three compositions are supported: `big-picture` uses a cinematic hero and landscape rails; `retro-console` emphasizes a side-oriented console composition and artwork; `compact` shortens the feature area and increases information density. They are layout changes as well as color choices.

## Fields

| Fields | Meaning |
| --- | --- |
| version, id, name | Schema version 1, stable ID and editable display name |
| accent, primary, background, surface, text | Six-digit hex design colors |
| font, fontSize | Installed Windows font family and base text size (12–30) |
| radius, opacity, blur | Corner radius 0–32px, panel opacity 0.5–1, background blur 0–40px |
| backgroundImage | Optional locally cached custom background |
| animations, animationSpeed | Motion enable and speed multiplier 0.25–3 |
| focusEffects, hoverEffects, shadows | Optional visual effects; accessible focus remains available |
| layout, navigation | Preset and top/left navigation placement |
| cardWidth, cardRatio, columns | Card width 160–480px, landscape/portrait/square and 2–10 grid columns |
| heroHeight, density | Hero 280–800px and spacing multiplier 0.65–1.5 |
| artworkFit | `cover` or `contain` |
| sections, hiddenSections | Ordered home sections and visibility, including collections |

An exported file is a theme, not a backup of your games. Paths to custom images refer to cached local files and are not embedded in JSON; transfer the image separately and choose it on another computer. Fonts must be installed locally. Background video and downloadable third-party theme code are deliberately excluded to keep offline behavior predictable.

Other preferences, including fullscreen, launch minimize/restore behavior, controller mappings, startup, monitor, demo visibility and library view, are stored separately in Settings. The application name is configurable without renaming the installed executable or data directory.
