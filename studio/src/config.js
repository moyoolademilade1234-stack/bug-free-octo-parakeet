import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || "data");
export const MEDIA_DIR = path.join(DATA_DIR, "media");
export const PROJECTS_DIR = path.join(DATA_DIR, "projects");

export const config = {
  port: Number(process.env.PORT || 3000),
  password: process.env.APP_PASSWORD || "",
  sessionSecret: process.env.SESSION_SECRET || process.env.APP_PASSWORD || "dev-secret",
  // Script writing: Claude when a key/sign-in is available, otherwise the offline template writer.
  scriptProvider: process.env.SCRIPT_PROVIDER || (process.env.ANTHROPIC_API_KEY ? "claude" : "demo"),
  claudeModel: process.env.CLAUDE_MODEL || "claude-opus-5-5",
  // Images / video / voice: fal.ai when FAL_KEY is set, otherwise free local "demo" mode.
  mediaProvider: process.env.MEDIA_PROVIDER || (process.env.FAL_KEY ? "fal" : "demo"),
  falKey: process.env.FAL_KEY || "",
  falImageModel: process.env.FAL_IMAGE_MODEL || "fal-ai/flux/dev",
  falVideoModel: process.env.FAL_VIDEO_MODEL || "fal-ai/kling-video/v2.1/standard/image-to-video",
  falTtsModel: process.env.FAL_TTS_MODEL || "fal-ai/elevenlabs/tts/turbo-v2.5",
  falVoice: process.env.FAL_VOICE || "Rachel",
};
