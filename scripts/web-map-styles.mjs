// Writes the app's basemap styles (light and dark) for the web viewer page,
// so the browser map looks like the app. Run after changing basemap.ts:
//   node scripts/web-map-styles.mjs
// Node 22 strips the TypeScript types; only the "@/" JSON import needs a
// real path.
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "buds-style-"));
try {
  copyFileSync(join(root, "src/services/map/libertyBase.json"), join(dir, "libertyBase.json"));
  const src = readFileSync(join(root, "src/services/map/basemap.ts"), "utf8").replace(
    /import libertyBase from "@\/services\/map\/libertyBase\.json";/,
    'import libertyBase from "./libertyBase.json" with { type: "json" };',
  );
  writeFileSync(join(dir, "basemap.ts"), src);
  const { basemapStyle } = await import(pathToFileURL(join(dir, "basemap.ts")).href);
  for (const scheme of ["dark", "light"]) {
    writeFileSync(join(root, `web/invite/watch/style-${scheme}.json`), JSON.stringify(basemapStyle(scheme)));
  }
  console.log("wrote web/invite/watch/style-{dark,light}.json");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
