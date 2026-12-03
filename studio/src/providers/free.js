import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { config, PIPER_PYTHON, VOICES_DIR } from "../config.js";

// ---------- Pollinations.ai: free text-to-image, no account needed ----------
let chain = Promise.resolve(); // one request at a time: the free tier is rate-limited per IP
let lastRequestAt = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Without a token Pollinations allows about one image every 45 seconds.
const minGapMs = () => (config.pollinationsToken ? 0 : 46_000);

export function pollinationsImage(prompt, outPath, seed) {
  const job = chain.then(async () => {
    const params = new URLSearchParams({
      width: "1280", height: "720", nologo: "true", model: config.pollinationsModel, seed: String(seed),
    });
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?${params}`;
    const headers = config.pollinationsToken ? { Authorization: `Bearer ${config.pollinationsToken}` } : {};
    let lastErr;
    for (let attempt = 0; attempt < 6; attempt++) {
      const wait = lastRequestAt + minGapMs() - Date.now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = Date.now();
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(180_000) });
        const type = res.headers.get("content-type") || "";
        if (res.ok && type.startsWith("image/")) {
          await fsp.writeFile(outPath, Buffer.from(await res.arrayBuffer()));
          return;
        }
        const body = await res.text();
        lastErr = new Error(`Pollinations: HTTP ${res.status} ${body.slice(0, 200)}`);
        const limited = res.status === 429 || res.status === 402 || /FREE_LIMIT|rate/i.test(body);
        if (!limited && res.status < 500) break;
        const retryAfter = Number(body.match(/Retry after (\d+)s/i)?.[1] || res.headers.get("retry-after") || 0);
        if (retryAfter) lastRequestAt = Date.now() + retryAfter * 1000 + 2000 - minGapMs();
        else await sleep(5000 * (attempt + 1));
      } catch (e) {
        lastErr = new Error(`Pollinations: ${e.name === "TimeoutError" ? "timed out" : e.message}`);
        await sleep(5000 * (attempt + 1));
      }
    }
    throw lastErr;
  });
  chain = job.catch(() => {});
  return job;
}

// ---------- Piper: free offline text-to-speech ----------
export function listVoices() {
  if (!fs.existsSync(VOICES_DIR)) return [];
  return fs.readdirSync(VOICES_DIR).filter((f) => f.endsWith(".onnx")).map((f) => f.replace(/\.onnx$/, "")).sort();
}

export function piperVoice(text, outPath, voice) {
  const voices = listVoices();
  if (!PIPER_PYTHON) throw new Error("Piper isn't installed. Run `npm run setup-voice` in the studio folder.");
  const name = voices.includes(voice) ? voice : voices.includes(config.defaultVoice) ? config.defaultVoice : voices[0];
  if (!name) throw new Error("No Piper voices downloaded. Run `npm run setup-voice`.");
  return new Promise((resolve, reject) => {
    const p = spawn(PIPER_PYTHON, ["-m", "piper", "-m", path.join(VOICES_DIR, `${name}.onnx`), "-f", outPath]);
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Piper failed: ${err.slice(-300)}`))));
    p.stdin.end(text);
  });
}
