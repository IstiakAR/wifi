# WiFi Manager

A desktop WiFi manager for Linux using `nmcli`.

## Downloads

Pre-built executables are available in [Releases](https://github.com/IstiakAR/wifi/releases).


Choose the package that matches your distribution:

| Distribution | Package |
|--------------|---------|
| Debian / Ubuntu | `wifi_*.deb` |
| Fedora / RHEL | `wifi-*.rpm` |
| Arch Linux | `wifi` |
| Any Linux (fallback) | `wifi-x86_64.AppImage` |

### Dependencies

Before running the binary, install the required runtime libraries:

- `gtk3`
- `webkit2gtk-4.1`

Examples:

**Arch Linux**
```bash
sudo pacman -S gtk3 webkit2gtk-4.1
```

**Fedora**
```bash
sudo dnf install gtk3 webkit2gtk4.1
```

**Ubuntu/Debian**
```bash
sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0
```

## Building from Source

```bash
npm install
npm run tauri:build
```

The executable will be in `src-tauri/target/release/`.

### Prerequisites

- Node.js 18+
- Rust toolchain
- Tauri system dependencies (webkit2gtk, etc.) — see [Tauri docs](https://v2.tauri.app/start/prerequisites/)

## Development

```bash
npm install
npm run tauri:dev
```
