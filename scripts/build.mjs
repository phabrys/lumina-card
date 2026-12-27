// Compile les sources TypeScript, les assemble puis les compacte en un seul module,
// dist/lumina-card.js, sans dépendance : c'est le fichier que charge HACS.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;

// 1. Compilation (tsc local si installé, sinon celui du système), dans un
// dossier vidé : un module supprimé de src/ n'y traîne pas
rmSync(join(root, "build"), { recursive: true, force: true });
const localTsc = join(root, "node_modules", ".bin", "tsc");
execFileSync(existsSync(localTsc) ? localTsc : "tsc", ["-p", join(root, "tsconfig.json")], {
  stdio: "inherit",
});

// 2. Assemblage dans l'ordre des dépendances
const ORDER = [
  "icons",
  "i18n",
  "dom",
  "styles",
  "hass",
  "config",
  "room",
  "format",
  "view-types",
  "panes",
  "view",
  "settings",
  "steps",
  "timers",
  "actions",
  "focus",
  "render",
  "render-settings",
  "card",
  "editor",
  "index",
];
// Un module absent d'ORDER manquerait au bundle sans que node --check le voie
const compiled = readdirSync(join(root, "build"))
  .filter((file) => file.endsWith(".js"))
  .map((file) => file.slice(0, -3));
const missing = compiled.filter((name) => !ORDER.includes(name));
if (missing.length) throw new Error(`Modules absents d'ORDER dans scripts/build.mjs : ${missing.join(", ")}`);
// Un module n'importe que ceux qui le précèdent : pas de cycle, et le bundle s'évalue dans l'ordre
for (const [index, name] of ORDER.entries()) {
  const source = readFileSync(join(root, "src", `${name}.ts`), "utf8");
  for (const [, dep] of source.matchAll(/from "\.\/([\w-]+)\.js"/g)) {
    if (ORDER.indexOf(dep) >= index) throw new Error(`${name}.ts importe ${dep}.ts, placé après lui dans ORDER`);
  }
}
const IMPORT = /^import\s[\s\S]*?\sfrom\s+["']\.\/[^"']+["'];?[ \t]*$/gm;
const EXPORT_LIST = /^export\s*\{[^}]*\};?[ \t]*$/gm;
const EXPORT_DECL = /^export\s+(?=(?:const|let|var|function|async\s+function|class)\b)/gm;

const parts = ORDER.map((name) => {
  const code = readFileSync(join(root, "build", `${name}.js`), "utf8")
    .replace(IMPORT, "")
    .replace(EXPORT_LIST, "")
    .replace(EXPORT_DECL, "")
    .replace(/__VERSION__/g, JSON.stringify(version))
    .trim();
  return `// --- ${name}.ts ---\n${code}`;
});

const banner = `/*! Lumina Card ${version} — https://github.com/phabrys/lumina-card — MIT
 * Icônes : Material Design Icons (Apache 2.0). Fichier généré, ne pas modifier :
 * les sources sont dans src/. */
`;
const bundle = parts.join("\n\n");

for (const leftover of [/^\s*import\s.+from\s/m, /^\s*export\s/m]) {
  if (leftover.test(bundle)) throw new Error(`Assemblage incomplet : ${leftover}`);
}

// 3. Compactage. La version d'esbuild est fixée dans package.json : la CI doit
// retrouver le même fichier, octet pour octet
const { code } = transformSync(bundle, { minify: true, format: "esm", target: "es2022", charset: "utf8" });

mkdirSync(join(root, "dist"), { recursive: true });
const out = join(root, "dist", "lumina-card.js");
writeFileSync(out, banner + code);
// Vérifie que le module est syntaxiquement valide (noms en double, etc.)
execFileSync(process.execPath, ["--check", out], { stdio: "inherit" });
console.log(`dist/lumina-card.js ${version} (${(Buffer.byteLength(banner + code) / 1024).toFixed(1)} Kio)`);
