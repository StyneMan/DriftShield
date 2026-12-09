// Finishes the CommonJS build in dist/cjs (see tsup.config.ts for why it exists):
// - marks the folder as CommonJS inside this "type": "module" package,
// - renames tsup's .d.cts declarations to .d.ts so tools that ignore "exports" find them.
import { readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = join("dist", "cjs");
writeFileSync(join(dir, "package.json"), `${JSON.stringify({ type: "commonjs" })}\n`);
for (const file of readdirSync(dir)) {
  if (file.endsWith(".d.cts"))
    renameSync(join(dir, file), join(dir, file.replace(/\.d\.cts$/, ".d.ts")));
}
