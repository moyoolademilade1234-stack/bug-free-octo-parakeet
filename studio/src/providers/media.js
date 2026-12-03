import fs from "node:fs/promises";
import { config } from "../config.js";
import { ffmpeg, kenBurns, FONT, W, H } from "../ffmpeg.js";
import { falImage, falVideo, falVoice } from "./fal.js";
import { pollinationsImage, piperVoice, listVoices } from "./free.js";

const PALETTES = [
  ["0x1b2a49", "0xc96f53"], ["0x0f3d3e", "0xe2b659"], ["0x2d1b4e", "0xd15a7c"],
  ["0x102a43", "0x3fb8af"], ["0x3a2618", "0xe09f3e"], ["0x1d1d2b", "0x7b6cf6"],
];

/** Offline title card: works with no internet at all. */
async function titleCard(prompt, outPath, index, heading) {
  const [a, b] = PALETTES[index % PALETTES.length];
  const base = ["-f", "lavfi", "-i", `gradients=s=${W}x${H}:c0=${a}:c1=${b}:x0=0:y0=0:x1=${W}:y1=${H}:d=1`, "-frames:v", "1", "-q:v", "3"];
  if (FONT) {
    // Captions go through text files so no ffmpeg escaping is needed.
    const titleFile = `${outPath}.title.txt`, subFile = `${outPath}.sub.txt`;
    await fs.writeFile(titleFile, heading || `Scene ${index + 1}`);
    await fs.writeFile(subFile, prompt.length > 80 ? prompt.slice(0, 77) + "..." : prompt);
    try {
      await ffmpeg([...base, "-vf",
        `drawtext=fontfile=${FONT}:textfile=${titleFile}:fontcolor=white:fontsize=64:x=(w-tw)/2:y=h/2-60,` +
        `drawtext=fontfile=${FONT}:textfile=${subFile}:fontcolor=white@0.75:fontsize=24:x=(w-tw)/2:y=h/2+30`, outPath]);
      return;
    } catch { /* fall back to a plain gradient */ } finally {
      await Promise.all([fs.rm(titleFile, { force: true }), fs.rm(subFile, { force: true })]);
    }
  }
  await ffmpeg([...base, outPath]);
}

export const providers = () => ({
  script: config.scriptProvider,
  image: config.imageProvider,
  video: config.videoProvider,
  voice: config.voiceProvider,
  voices: config.voiceProvider === "piper" ? listVoices() : [],
  defaultVoice: config.defaultVoice,
});

export async function generateImage({ prompt, outPath, index, heading, seed, mode }) {
  if (mode === "card" || config.imageProvider === "demo") return titleCard(prompt, outPath, index, heading);
  if (config.imageProvider === "fal") return falImage(prompt, outPath);
  return pollinationsImage(prompt, outPath, seed);
}

/** mode "local" always uses the free pan & zoom, even when an AI video provider is configured. */
export async function generateClip({ imagePath, prompt, seconds, outPath, index, mode }) {
  if (config.videoProvider === "fal" && mode !== "local") return falVideo(imagePath, prompt, seconds, outPath);
  return kenBurns(imagePath, outPath, seconds, index);
}

export async function generateVoice({ text, outPath, voice }) {
  if (config.voiceProvider === "fal") return falVoice(text, outPath);
  if (config.voiceProvider === "piper") return piperVoice(text, outPath, voice);
  throw new Error("Voiceover isn't set up. Run `npm run setup-voice` in the studio folder, then restart.");
}
