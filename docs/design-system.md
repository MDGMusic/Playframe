# Playframe design system

The name is a configurable working title. This document establishes the visual foundation before screen implementation. The actual TypeScript theme model is the canonical field-level schema; the rules below describe its intended behavior.

## Visual principles

Make the artwork the dominant visual object. Use negative space and typography to establish hierarchy, with few borders and minimal visual noise. Avoid status panels, decorative metrics, translucent surfaces everywhere, or a grid of interchangeable utility cards. Use local generated artwork only as artwork, never as a flattened interface background.

Every screen has a clear primary action, a visible way back, and controls large enough to read from a couch. Focus must remain legible over both dark and light cover art. Hover is a secondary cue and must never be necessary to discover an action.

## Foundation tokens

| Role | Default direction |
| --- | --- |
| Canvas | Near-black charcoal, approximately `#101211` |
| Raised surface | Slightly lighter charcoal, approximately `#1B1E1B` |
| Primary text | Warm ivory, approximately `#F3F2EA` |
| Secondary text | Muted warm gray, approximately `#A5AAA2` |
| Accent | Restrained acid-lime, approximately `#D5F46A` |
| Action text | Near black on the accent |
| Divider | Low-contrast white or gray, used sparingly |
| Focus | A 3px accent outline, offset to remain distinguishable from artwork |
| Error | Warm red with explicit explanatory text |

Colors are variables, not scattered component literals. Validate custom colors and preserve usable text contrast on filled actions. Do not rely solely on hue for error or selection state.

Use a local/system sans-serif stack such as Segoe UI Variable, Segoe UI, sans-serif. Base interface text is approximately 18px at a typical desktop viewport; metadata may be 13–16px, section headings 22–28px, and hero titles fluidly 48–88px. Apply font scaling consistently. Use medium weight for labels and strong weight for game titles; reserve uppercase tracking for short category/eyebrow labels.

Use a 4px spacing base with common steps of 8, 12, 16, 24, 32, 48, and 64px. Default gutters should scale with viewport width. Cards use modest corner rounding, around 6–12px; compact controls may use 4–8px. Do not make every element a pill. Settings can alter density and roundness without changing the hierarchy.

## Composition

| Preset | Composition | Artwork behavior |
| --- | --- | --- |
| Big Picture | Quiet horizontal navigation; spacious cinematic hero; horizontal continue/recent and favorite rails | Large landscape hero, portrait or landscape cards; strong gradient only where necessary for text |
| Retro Console | Persistent collection/source emphasis; selected title dominates the main view; console-style horizontal browsing | Larger selected cover and reduced surrounding information |
| Compact | Smaller hero or title area; dense useful library; faster access to games and applications | Smaller cards/list rows with metadata; no dependency on cinematic empty space |

Navigation placement is configurable. Main destinations are Home, Library, Apps, and Settings, with search and window controls always reachable. Keep source/category filters separate from these destinations.

The home hero adapts to the most recently played or selected real library item. An empty library instead explains how to discover or add titles, while retaining a finished composition. Never display made-up playtime or installed games to fill space.

Cards support portrait `2:3`, landscape `16:9`, and square artwork as theme/layout choices. The default card width is roughly 180–260px depending on viewport and density. Library columns are configurable, bounded to sensible limits. Artwork uses `object-fit` rules, lazy loading for offscreen images, and an intentional readable fallback.

At narrow/windowed widths, let rails scroll and grids reduce column count. Preserve minimum control sizes and allow the settings content area to scroll. At 1920×1080 and 2560×1440, protect the hero title from navigation and preserve cover labels. Test at a smaller window and a non-16:9 ratio as well. Do not equate browser viewport testing with native mixed-DPI hardware verification.

## Interaction and motion

Buttons have distinct default, hover, focus, pressed, busy, and disabled states. Primary actions use accent fill; secondary actions use quiet surfaces. Destructive removal is a separate explicit action and removes only the frontend record. Never silently uninstall a game.

Use approximately 120–180ms for hover/focus feedback and 180–260ms for screen/menu transitions, with a decelerating curve such as `cubic-bezier(.2,.8,.2,1)`. Card focus may scale to about 1.025; reserve surrounding space so it does not clip. Avoid perpetual background motion. Respect reduced motion, animation disable, speed settings, window inactivity, and minimization.

Mouse, keyboard, and controller invoke the same application actions. Tab order follows visible order. Arrow/D-pad/stick navigation moves spatially to a visible eligible control, scrolling it into view. A/Enter selects, B/Escape returns or dismisses, and shoulder buttons move between main destinations. F11 or Alt+Enter toggles native fullscreen. A controller disconnect leaves keyboard and mouse operational.

Dialogs use semantic dialog behavior, initial focus, focus containment, Escape/back dismissal, and focus restoration. Inputs retain ordinary editing keys. Do not hijack arrow keys from text input or native slider/select interaction. Persist only intentional preferences, not transient hover/focus state.

## Theme model and editor

Theme files are structured JSON with an explicit format version and a user-visible name. Keep theme data separate from library records and native launch preferences. Supported appearance and layout values must be finite, bounded, and validated before application. Reject incompatible versions and malformed types with a recoverable error; do not partially corrupt the active theme.

Provide live visual editing for supported color, typography, roundness, density, motion, card, hero, navigation, and section choices. Support save, duplicate, import, export, and restore defaults. Every exposed setting must map to actual behavior. Features with no implementation must be omitted or clearly identified as unavailable, rather than represented by decorative controls.

Section order and visibility are data. A section with no content can offer a concise empty state or remain hidden, according to the user's preference. Custom collections and categories filter actual records. Imported themes cannot execute code or replace launch targets.

## Verification standard

For each implemented screen, capture and inspect screenshots, correct overflow and hierarchy defects, and verify primary/back/focus paths. Keep screenshots of the finished home, library, game detail, apps, settings, and meaningful preset differences. Record actual test commands and results separately. Controller behavior on physical hardware, mixed-monitor DPI transitions, installer behavior, and executable handoffs require explicit native evidence; mark them unverified when unavailable.
# Final gaming direction

The delivered default composition supersedes the initial understated exploration: portrait artwork on the left, a selected-title launch panel on the right, and an angled quick-launch rail below. Navigation begins with Home / Library / Apps; the product logo/name is absent from the header.

The default palette uses midnight blue `#0a0f1d`, cyan `#64e9ff`, electric blue `#478dff` and restrained violet gradient endpoints. Rajdhani is bundled locally under its SIL Open Font License for condensed display type; body text follows the selected installed font. Selecting another typeface also updates display headings.

Primary controls use two cut corners, gradient fills and inset focus borders. The selected cover has a white inner frame, colored corner brackets and a short responsive scale transition. Custom range controls retain native keyboard/controller semantics while replacing the browser appearance with segmented tracks, a live gradient progress fill and angular handles. Toggles, tabs, presets, forms and dialogs use the same surface/edge language.

`src/gaming.css` owns this shared visual layer, `src/ConsoleHome.tsx` owns the actual home interactions, and `src/console-home.css` supplies the base console composition. Theme tokens continue to control fonts, colors, effects and supported layouts. Reduced-motion and simple-focus settings preserve accessible feedback.

