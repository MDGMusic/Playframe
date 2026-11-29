# WebView2 loader

`WebView2Loader.dll` is the unmodified Microsoft x64 WebView2 loader distributed by the `webview2-com-sys` 0.39.1 Rust dependency. GNU Windows builds dynamically import this loader, so the installer places it alongside the application executable. The Evergreen WebView2 browser runtime is installed separately by the Tauri installer when needed.

The loader is a redistributable runtime component, not the WebView2 browser itself. See Microsoft's WebView2 distribution guidance: https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution

For ARM64 builds replace this component with the dependency's ARM64 loader and rebuild the installer; the current package targets x64.
