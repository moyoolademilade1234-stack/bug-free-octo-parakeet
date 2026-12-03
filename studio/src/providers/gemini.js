import { config } from "../config.js";

// Gemini's structured-output schema (OpenAPI subset).
const str = { type: "STRING" };
const SCHEMA = {
  type: "OBJECT",
  properties: {
    title: str, logline: str, style: str, character: str,
    scenes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { heading: str, action: str, narration: str, imagePrompt: str, motionPrompt: str, durationSeconds: { type: "INTEGER" } },
        required: ["heading", "action", "narration", "imagePrompt", "motionPrompt", "durationSeconds"],
      },
    },
  },
  required: ["title", "logline", "style", "character", "scenes"],
};

export async function geminiScript(system, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.9 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error?.message || `HTTP ${res.status}`;
    const err = new Error(res.status === 429 ? `Gemini free limit reached for now (${msg})` : `Gemini: ${msg}`);
    err.retryable = res.status === 429 || res.status >= 500;
    throw err;
  }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!text) throw new Error(`Gemini returned no script (${data.candidates?.[0]?.finishReason || "empty"})`);
  return JSON.parse(text);
}
