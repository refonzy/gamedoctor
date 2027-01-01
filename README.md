# GameDoctor

**Local diagnostics for Three.js and browser games.** Catch missing asset references, heavy models, huge textures and frame pacing issues before sharing a build.

GameDoctor is an early, dependency-free Node.js tool. Everything runs locally. No account, API key, telemetry or upload is needed. It reports findings and suggested actions rather than modifying your assets.

## Quick start

![Annotated three-step GameDoctor quickstart](docs/quickstart.svg)

1. Run the scanner on your game folder.
2. Open the generated HTML report.
3. Review flagged paths, geometry and texture budgets; add the optional runtime probe for real frame timing.


Requires Node.js 18 or later. Download the source, unzip, then open a terminal in the GameDoctor folder.

```bash
node src/cli.mjs "/path/to/your/game" --out ./gamedoctor-report
```

Open `gamedoctor-report/report.html` in a browser. The JSON file is useful for automation. Run `node src/cli.mjs --help` to see the options.

Example budgets (change these for your game):

```bash
node src/cli.mjs ./my-game --model-mb 8 --texture-mb 3 --texture-side 2048 --triangles 100000 --out ./gamedoctor-report
```

CI checks: add `--fail-on error` or `--fail-on warning`. Exit status 2 indicates matching findings, 1 means the command failed and 0 means it completed without matching findings.

## What it checks

- Potentially missing literal asset and script paths; capitalization mismatches.
- glTF/GLB 2.0 JSON inspection, external resources and stored triangle estimates.
- Largest models, images, audio and code files.
- PNG/JPEG/WebP image-header dimensions and approximate RGBA8 texture size.
- Configurable thresholds, offline HTML and JSON reports.
- Optional runtime probe: average FPS, median/P95/P99 frame interval, long frames, optional JS heap, sampled Three.js renderer counters.

## Runtime probe

Copy `src/probe.mjs` into your project and import it from your existing game code. With your Three.js renderer already initialized:

```js
import { measureGame, downloadMeasurement } from './probe.mjs';

// Call from a button or developer menu after the scene has loaded.
async function diagnose() {
  const result = await measureGame({ seconds: 15, renderer });
  console.log(result);
  downloadMeasurement(result);
}
```

Keep playing with the game tab visible during the sample. Browser frame cadence includes display refresh limits; it is not GPU execution time. JS heap data is optional, browser-dependent, and **not total RAM or GPU memory**. Renderer counters are sampled snapshots. The renderer argument is optional.

Merge the saved measurement into the local report:

```bash
node src/cli.mjs ./my-game --runtime ./gamedoctor-runtime.json --out ./gamedoctor-report
```

Try the animated canvas example from the project root with `python3 -m http.server 8080`, then open `http://localhost:8080/examples/runtime-demo.html`. Python is only needed for this optional demonstration; the scanner itself uses Node.js alone.

## Limitations

The source detector is a heuristic, not a JavaScript parser, package resolver or complete glTF validator. Bundler aliases, generated URLs, lazy assets and public-root conventions can lead to false positives or missed paths. Triangle counts represent stored geometry rather than instances rendered in a frame. Image dimensions are parsed from supported headers, not decoded pixels; RGBA8 estimates do not include mipmaps, duplicate copies or compression. Symlinks and common dependency/cache folders are skipped. Large source files and scan limits are reported. Use the results as review leads; measure on real hardware.

## Sample report

The repository includes a synthetic fixture with intentional issues. Generate a report with:

```bash
node src/cli.mjs examples/audit-fixture --out ./gamedoctor-report
```

## Development

```bash
npm test
```

Tests include malformed GLB, missing resources, path casing, skipped symlinks, image headers, safe HTML output, timing statistics, simulated browser timing and CLI outputs/exit codes. No npm dependencies are needed. The workflow runs the tests on push and pull request.

## License and contributions

MIT. Please report reproducible issues with a small fixture, Node version, expected behavior and actual output. Remove private paths, secrets and proprietary game files before posting reports. Useful contributions include robust bundler resolution, texture-header support, more asset format inspection, and additional automated tests.

This is an initial release candidate.
