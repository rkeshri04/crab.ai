// Writes manifest.json, the list of the model's files and their sizes, into the model folder.
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "turbo-q4f16-v1";
const folder = fileURLToPath(new URL(`../../.speech-model/${VERSION}/`, import.meta.url));

const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
  .map((entry) => join(entry.parentPath, entry.name))
  .map((file) => ({ path: relative(folder, file).split(sep).join("/"), size: statSync(file).size }))
  .filter((file) => file.path !== "manifest.json")
  .sort((a, b) => (a.path < b.path ? -1 : 1));

writeFileSync(join(folder, "manifest.json"), `${JSON.stringify({ version: VERSION, files }, null, 2)}\n`);
console.log(files.map((file) => `${file.size}\t${file.path}`).join("\n"));
