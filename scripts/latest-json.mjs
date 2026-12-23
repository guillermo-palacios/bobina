/**
 * Escribe `latest.json`, lo que consulta la app para saber si hay una versión nueva.
 * Uso: node scripts/latest-json.mjs <carpeta con el instalador y su firma>
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder] = process.argv.slice(2);
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const installer = readdirSync(folder).find((name) => name.endsWith(`_${version}_x64-setup.exe`));
if (!installer) throw new Error(`No hay instalador de la versión ${version} en ${folder}`);

const latest = {
  version,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature: readFileSync(join(folder, `${installer}.sig`), "utf8").trim(),
      url: `https://github.com/guillermo-palacios/bobina/releases/download/v${version}/${installer}`,
    },
  },
};
writeFileSync(join(folder, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);
console.log(`latest.json: ${version}, ${installer}`);
