// Installs Piper (free, offline text-to-speech) into studio/.piper and downloads voices into studio/voices.
// Usage:  npm run setup-voice                      (default voices)
//         npm run setup-voice -- en_GB-alan-medium (any voice from https://huggingface.co/rhasspy/piper-voices)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VENV = path.join(ROOT, ".piper");
const VOICES = path.join(ROOT, "voices");
const venvPy = process.platform === "win32" ? path.join(VENV, "Scripts", "python.exe") : path.join(VENV, "bin", "python");
const voices = process.argv.slice(2).length ? process.argv.slice(2) : ["en_US-lessac-medium", "en_US-ryan-high", "en_GB-alba-medium"];

const run = (cmd, args) => {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) { console.error(`\nFailed: ${cmd} ${args.join(" ")}`); process.exit(1); }
};

if (!fs.existsSync(venvPy)) {
  const python = ["python3", "python", "py"].find((c) => spawnSync(c, ["--version"]).status === 0);
  if (!python) {
    console.error("Python 3.9+ is required for Piper. Install it from https://www.python.org/downloads/ and run this again.");
    process.exit(1);
  }
  run(python, ["-m", "venv", VENV]);
}
run(venvPy, ["-m", "pip", "install", "--upgrade", "--quiet", "piper-tts"]);
fs.mkdirSync(VOICES, { recursive: true });
run(venvPy, ["-m", "piper.download_voices", "--data-dir", VOICES, ...voices]);
console.log(`\nDone. Voices in ${VOICES}:`);
for (const f of fs.readdirSync(VOICES).filter((f) => f.endsWith(".onnx"))) console.log(`  - ${f.replace(/\.onnx$/, "")}`);
console.log("Restart the studio (npm start) to use them.");
