import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || "data");
export const MEDIA_DIR = path.join(DATA_DIR, "media");
export const PROJECTS_DIR = path.join(DATA_DIR, "projects");
export const VOICES_DIR = path.resolve(ROOT, process.env.PIPER_VOICES_DIR || "voices");

// Piper (free offline voices) is installed into studio/.piper by `npm run setup-voice`.
const venvPython = process.platform === "win32"
  ? path.join(ROOT, ".piper", "Scripts", "python.exe")
  : path.join(ROOT, ".piper", "bin", "python");
export const PIPER_PYTHON = process.env.PIPER_PYTHON || (fs.existsSync(venvPython) ? venvPython : null);

const env = (k) => (process.env[k] || "").trim();

// Everything defaults to free providers. Paid ones are only used when chosen explicitly.
export const config = {
  port: Number(env("PORT") || 3000),
  password: env("APP_PASSWORD"),
  sessionSecret: env("SESSION_SECRET") || env("APP_PASSWORD") || "dev-secret",

  scriptProvider: env("SCRIPT_PROVIDER") ||
    (env("GEMINI_API_KEY") ? "gemini" : env("ANTHROPIC_API_KEY") ? "claude" : "demo"),
  geminiKey: env("GEMINI_API_KEY"),
  geminiModel: env("GEMINI_MODEL") || "gemini-flash-latest",
  claudeModel: env("CLAUDE_MODEL") || "claude-opus-5-5",

  imageProvider: env("IMAGE_PROVIDER") || "pollinations", // pollinations | demo | fal
  pollinationsModel: env("POLLINATIONS_MODEL") || "flux",
  pollinationsToken: env("POLLINATIONS_TOKEN"), // optional free token for higher limits

  videoProvider: env("VIDEO_PROVIDER") || "local", // local (free pan & zoom) | fal
  voiceProvider: env("VOICE_PROVIDER") || (PIPER_PYTHON ? "piper" : "none"), // piper | fal | none
  defaultVoice: env("PIPER_VOICE") || "en_US-lessac-medium",

  falKey: env("FAL_KEY"),
  falImageModel: env("FAL_IMAGE_MODEL") || "fal-ai/flux/dev",
  falVideoModel: env("FAL_VIDEO_MODEL") || "fal-ai/kling-video/v2.1/standard/image-to-video",
  falTtsModel: env("FAL_TTS_MODEL") || "fal-ai/elevenlabs/tts/turbo-v2.5",
  falVoice: env("FAL_VOICE") || "Rachel",
};

for (const [part, key] of [["imageProvider", "fal"], ["videoProvider", "fal"], ["voiceProvider", "fal"]]) {
  if (config[part] === key && !config.falKey) {
    console.warn(`${part}=fal but FAL_KEY is empty; falling back to the free option.`);
    config[part] = part === "imageProvider" ? "pollinations" : part === "videoProvider" ? "local" : (PIPER_PYTHON ? "piper" : "none");
  }
}
