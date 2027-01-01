# GameDoctor

[![Tests](https://github.com/refonzy/gamedoctor/actions/workflows/test.yml/badge.svg)](https://github.com/refonzy/gamedoctor/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/refonzy/gamedoctor)](https://github.com/refonzy/gamedoctor/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A small tool for inspecting Three.js and WebGL game projects before you ship them. Find missing asset paths, expensive geometry and oversized textures without uploading your project.

**[Open the browser demo →](https://gamedoctor-demo.caringbluebell10.chatgpt.site)** · [Download v0.1.0](https://github.com/refonzy/gamedoctor/releases/latest) · [Issues](https://github.com/refonzy/gamedoctor/issues)

## Try it

The browser version is the quickest way to get started. Select **Try example** to see a report on synthetic test assets, or select your own game folder. Files remain in your browser; GameDoctor doesn't run the game's source code. The browser audit is static and does not measure FPS.

For the command-line version, use Node.js 18 or later. No npm dependencies are required.

```sh
git clone https://github.com/refonzy/gamedoctor.git
cd gamedoctor
node src/cli.mjs examples/audit-fixture --out ./gamedoctor-report
```

Open `gamedoctor-report/report.html`. The example intentionally flags two issues: an unresolved image path and a texture wider than 4096 pixels. Replace `examples/audit-fixture` with your own project folder to audit it.

![Annotated quickstart using the included test project](docs/quickstart.svg)

## What it checks

| Check | Output |
| --- | --- |
| Local asset and script references | Possible missing paths and filename case mismatches |
| glTF / GLB 2.0 | External resources and estimated stored triangles |
| PNG / JPEG / WebP | Dimensions, disk size and approximate RGBA8 memory |
| Source and asset sizes | Largest files and configurable size warnings |
| Optional runtime probe | Frame cadence, slow frames and supported JS heap / renderer information |

## CLI and budgets

```sh
node src/cli.mjs /path/to/game --out ./gamedoctor-report
node src/cli.mjs /path/to/game --model-mb 8 --texture-side 2048 --triangles 100000
```

Use `--fail-on error` or `--fail-on warning` in CI. Exit codes: 0 for completion without matching findings, 1 for command failure, 2 for matching findings. Run `node src/cli.mjs --help` for all options.

## Runtime measurements

Import the optional [browser probe](src/probe.mjs) into a running game and call it from a developer menu after the scene loads:

```js
import { measureGame, downloadMeasurement } from './probe.mjs';

async function diagnose() {
  const result = await measureGame({ seconds: 15, renderer });
  downloadMeasurement(result);
}
```

The Three.js renderer is optional. Keep the game tab visible while measuring. Import the exported JSON into the browser demo, or pass it to the CLI:

```sh
node src/cli.mjs /path/to/game --runtime ./gamedoctor-runtime.json
```

Frame cadence is not GPU execution time. JS heap statistics are optional and do not measure total process or GPU memory. The runtime probe has automated timing tests; real-device validation and user feedback are welcome.

## Known limitations

- Asset paths are detected heuristically. Bundlers, aliases, public folders and dynamically generated URLs can produce false positives or missed references.
- glTF estimates describe stored geometry, not mesh instances or actual draw calls. This is not a complete glTF validator.
- Texture sizes come from headers. RGBA8 estimates exclude mipmaps, GPU compression and duplicate copies.
- Symlinks and common cache/dependency folders are skipped. Large source files can be skipped and reported.
- The browser's individual-file picker does not preserve folder paths, so reference checks require the full-folder picker.

## Contributing

Reproducible bugs are particularly useful. If you find one, attach a minimal example or a sanitized report to a [GitHub issue](https://github.com/refonzy/gamedoctor/issues/new/choose). Please don't post proprietary project files.

Run tests locally:

```sh
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Feedback on the scanner's path handling and support for more asset formats is welcome. AI coding assistance was used to build the initial implementation; contributions and reported behavior are reviewed on their merits.

MIT licensed.
