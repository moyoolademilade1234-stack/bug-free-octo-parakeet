import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { config } from "../config.js";
import { geminiScript } from "./gemini.js";

const SceneSchema = z.object({
  heading: z.string().describe("Short scene title, e.g. 'The Lighthouse at Dusk'"),
  action: z.string().describe("What happens on screen, 1-3 sentences"),
  narration: z.string().describe("Voiceover or dialogue line for this scene; may be empty"),
  imagePrompt: z.string().describe("Detailed prompt for the scene's keyframe still. Restate the character and style descriptions so every frame stays consistent."),
  motionPrompt: z.string().describe("Camera and subject motion for animating the still, e.g. 'slow dolly in, hair blowing in wind'"),
  durationSeconds: z.number().describe("5 or 10"),
});

const ScriptSchema = z.object({
  title: z.string(),
  logline: z.string().describe("One-sentence summary of the film"),
  style: z.string().describe("Shared visual style: medium, lighting, palette, lens, mood"),
  character: z.string().describe("Physical description of the main character(s), reused in every image prompt"),
  scenes: z.array(SceneSchema),
});

const SYSTEM = `You are a screenwriter and storyboard artist for very short AI-generated films.
Turn the user's idea into a tight short film with a clear beginning, middle and end.
Each scene becomes one AI-generated still that is then animated into a 5-10 second clip,
so every scene must be a single, visually clear moment: one location, one main action, no cuts inside a scene.
Image prompts must be self-contained (an image model sees only that prompt), concrete, and visual.
Narration should be short enough to speak within the scene's duration (about 2.5 words per second).`;

const buildPrompt = ({ idea, sceneCount, style, tone }) => [
    `Idea: ${idea}`,
    `Number of scenes: exactly ${sceneCount}`,
    style ? `Visual style: ${style}` : "Visual style: choose one that suits the idea",
    tone ? `Tone: ${tone}` : "",
  ].filter(Boolean).join("\n");

let client;
async function claudeScript(opts) {
  client ||= new Anthropic();
  const prompt = buildPrompt(opts);
  const response = await client.beta.messages.create({
    model: config.claudeModel,
    max_tokens: 16000,
    // If Claude declines, the API retries the request on a fallback model automatically.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: zodOutputFormat(ScriptSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error(`Claude declined to write this script${response.stop_details?.explanation ? `: ${response.stop_details.explanation}` : "."}`);
  }
  if (response.stop_reason === "max_tokens") throw new Error("Script was too long; try fewer scenes.");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return ScriptSchema.parse(JSON.parse(text));
}

/** Offline fallback: builds a simple three-act structure from the idea so the app works with no API keys. */
function demoScript({ idea, sceneCount, style }) {
  const beats = [
    ["Opening", "We meet the world and the hero.", "Every story starts somewhere quiet."],
    ["The Spark", "Something unexpected changes everything.", "Then, without warning, everything changed."],
    ["The Journey", "The hero sets out, determined.", "There was no turning back now."],
    ["The Obstacle", "A challenge blocks the way.", "The path grew harder with every step."],
    ["The Turn", "A moment of courage or insight.", "And in that moment, they understood."],
    ["The Climax", "Everything comes to a head.", "This was the moment it had all led to."],
    ["The Resolution", "Calm returns; something has changed.", "Nothing would ever be quite the same."],
    ["Closing Image", "A final, lingering shot.", ""],
  ];
  const n = Math.max(2, Math.min(12, sceneCount));
  const pick = Array.from({ length: n }, (_, i) => beats[Math.round((i * (beats.length - 1)) / (n - 1))]);
  const look = style || "cinematic, soft natural light, shallow depth of field, 35mm film grain";
  const words = idea.trim().split(/\s+/);
  return {
    title: words.slice(0, 5).map((w) => w[0].toUpperCase() + w.slice(1)).join(" "),
    logline: idea.trim(),
    style: look,
    character: "the main character from the idea",
    scenes: pick.map(([heading, action, narration]) => ({
      heading,
      action: `${action} (${idea.trim()})`,
      narration,
      imagePrompt: `${idea.trim()}. ${heading}: ${action} ${look}.`,
      motionPrompt: "slow cinematic push in",
      durationSeconds: 5,
    })),
  };
}

/** Returns { script, notice } — notice explains when the free template writer was used instead. */
export async function writeScript(opts) {
  if (config.scriptProvider === "demo") return { script: demoScript(opts), notice: null };
  try {
    const script = config.scriptProvider === "gemini"
      ? ScriptSchema.parse(await geminiScript(SYSTEM, buildPrompt(opts)))
      : await claudeScript(opts);
    script.scenes = script.scenes.slice(0, 12);
    return { script, notice: null };
  } catch (e) {
    console.warn(`[script] ${e.message} — using the template writer instead`);
    return { script: demoScript(opts), notice: `${e.message}. Used the simple template writer instead; edit the scenes or try again later.` };
  }
}
