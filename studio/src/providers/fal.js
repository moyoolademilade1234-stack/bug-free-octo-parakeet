import fs from "node:fs/promises";
import { config } from "../config.js";

const headers = () => ({ Authorization: `Key ${config.falKey}`, "Content-Type": "application/json" });

/** Submit a job to fal's queue and wait for the result. */
async function run(model, input, { timeoutMs = 15 * 60_000 } = {}) {
  const submit = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers: headers(), body: JSON.stringify(input) });
  if (!submit.ok) throw new Error(`fal ${model}: ${submit.status} ${await submit.text()}`);
  const { status_url, response_url } = await submit.json();
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await new Promise((r) => setTimeout(r, 2500));
    const s = await fetch(status_url, { headers: headers() });
    if (!s.ok) throw new Error(`fal status: ${s.status} ${await s.text()}`);
    const { status } = await s.json();
    if (status === "COMPLETED") break;
    if (status === "FAILED" || status === "ERROR") throw new Error(`fal ${model} job failed`);
  }
  const res = await fetch(response_url, { headers: headers() });
  if (!res.ok) throw new Error(`fal ${model}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function download(url, outPath) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed: ${r.status}`);
  await fs.writeFile(outPath, Buffer.from(await r.arrayBuffer()));
}

async function toDataUri(file, mime) {
  return `data:${mime};base64,${(await fs.readFile(file)).toString("base64")}`;
}

export async function falImage(prompt, outPath) {
  const out = await run(config.falImageModel, { prompt, image_size: "landscape_16_9", num_images: 1 });
  const url = out.images?.[0]?.url;
  if (!url) throw new Error("fal returned no image");
  await download(url, outPath);
}

export async function falVideo(imagePath, prompt, seconds, outPath) {
  const out = await run(config.falVideoModel, {
    prompt,
    image_url: await toDataUri(imagePath, "image/jpeg"),
    duration: seconds >= 10 ? "10" : "5",
  });
  const url = out.video?.url;
  if (!url) throw new Error("fal returned no video");
  await download(url, outPath);
}

export async function falVoice(text, outPath) {
  const out = await run(config.falTtsModel, { text, voice: config.falVoice });
  const url = out.audio?.url;
  if (!url) throw new Error("fal returned no audio");
  await download(url, outPath);
}
