import { config } from "../config.js";
import fs from "node:fs/promises";
import { ffmpeg, kenBurns, FONT, W, H } from "../ffmpeg.js";
import { falImage, falVideo, falVoice } from "./fal.js";

const PALETTES = [
  ["0x1b2a49", "0xc96f53"], ["0x0f3d3e", "0xe2b659"], ["0x2d1b4e", "0xd15a7c"],
  ["0x102a43", "0x3fb8af"], ["0x3a2618", "0xe09f3e"], ["0x1d1d2b", "0x7b6cf6"],
];

/** Demo keyframe: a gradient card with the scene title, so the whole pipeline works offline. */
async function demoImage(prompt, outPath, index, heading) {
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

export const mediaProviderName = () => config.mediaProvider;

export async function generateImage({ prompt, outPath, index, heading }) {
  if (config.mediaProvider === "fal") return falImage(prompt, outPath);
  return demoImage(prompt, outPath, index, heading);
}

/** mode: "ai" uses the AI video model; "local" always uses a free Ken Burns move. */
export async function generateClip({ imagePath, prompt, seconds, outPath, index, mode }) {
  if (config.mediaProvider === "fal" && mode !== "local") return falVideo(imagePath, prompt, seconds, outPath);
  return kenBurns(imagePath, outPath, seconds, index);
}

export async function generateVoice({ text, outPath }) {
  if (config.mediaProvider === "fal") return falVoice(text, outPath);
  throw new Error("Voiceover needs an AI provider (set FAL_KEY). Scenes without voiceover play silently.");
}
