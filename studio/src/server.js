import express from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { config, ROOT, MEDIA_DIR } from "./config.js";
import {
  newId, getProject, saveProject, updateProject, listProjects, deleteProject,
  projectMediaDir, mediaUrl, mediaPath,
} from "./storage.js";
import { writeScript } from "./providers/script.js";
import { generateImage, generateClip, generateVoice, providers } from "./providers/media.js";
import { normaliseClip, concatClips, probeDuration, ffmpeg } from "./ffmpeg.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

// ---------- Simple password protection (personal use) ----------
const token = () => crypto.createHmac("sha256", config.sessionSecret).update("studio-session").digest("hex");
const getCookie = (req, name) =>
  (req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).find(([k]) => k === name)?.[1];

app.post("/api/login", (req, res) => {
  const given = Buffer.from(String(req.body?.password || ""));
  const want = Buffer.from(config.password);
  if (!config.password || (given.length === want.length && crypto.timingSafeEqual(given, want))) {
    res.setHeader("Set-Cookie", `studio=${token()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 30}`);
    return res.json({ ok: true });
  }
  res.status(401).json({ error: "Wrong password" });
});
app.post("/api/logout", (_req, res) => {
  res.setHeader("Set-Cookie", "studio=; HttpOnly; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.use((req, res, next) => {
  if (!config.password || getCookie(req, "studio") === token()) return next();
  if (req.path.startsWith("/api/") || req.path.startsWith("/media/")) return res.status(401).json({ error: "login" });
  next(); // static UI loads and shows the login screen
});

app.use("/media", express.static(MEDIA_DIR));
app.use(express.static(path.join(ROOT, "public")));

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: e.message });
});

// ---------- Projects ----------
app.get("/api/config", (_req, res) => res.json({ ...providers(), passwordProtected: Boolean(config.password) }));

app.get("/api/projects", wrap(async (_req, res) => res.json(await listProjects())));

const blankScene = (s = {}) => ({
  id: newId(),
  heading: s.heading || "New scene",
  action: s.action || "",
  narration: s.narration || "",
  imagePrompt: s.imagePrompt || "",
  motionPrompt: s.motionPrompt || "slow cinematic push in",
  durationSeconds: s.durationSeconds >= 10 ? 10 : 5,
  image: null, clip: null, voice: null,
  status: { image: "idle", clip: "idle", voice: "idle" },
  error: null,
});

app.post("/api/projects", wrap(async (req, res) => {
  const idea = String(req.body?.idea || "").trim();
  if (!idea) return res.status(400).json({ error: "Describe your film idea first." });
  const sceneCount = Math.max(2, Math.min(12, Number(req.body?.sceneCount) || 5));
  const { script, notice } = await writeScript({ idea, sceneCount, style: req.body?.style, tone: req.body?.tone });
  const project = {
    id: newId(),
    idea,
    title: script.title,
    logline: script.logline,
    style: script.style,
    character: script.character,
    scenes: script.scenes.map(blankScene),
    voice: config.defaultVoice,
    music: null,
    musicVolume: 0.25,
    notice,
    film: null,
    render: { status: "idle", error: null },
    createdAt: new Date().toISOString(),
  };
  await saveProject(project);
  res.json(project);
}));

app.get("/api/projects/:id", wrap(async (req, res) => {
  const p = await getProject(req.params.id);
  p ? res.json(p) : res.status(404).json({ error: "Not found" });
}));

app.patch("/api/projects/:id", wrap(async (req, res) => {
  const p = await updateProject(req.params.id, (p) => {
    for (const k of ["title", "logline", "style", "character", "voice"]) if (typeof req.body[k] === "string") p[k] = req.body[k];
    if (req.body.musicVolume !== undefined) p.musicVolume = Math.max(0, Math.min(1, Number(req.body.musicVolume) || 0));
    if (req.body.dismissNotice) p.notice = null;
  });
  res.json(p);
}));

app.delete("/api/projects/:id", wrap(async (req, res) => {
  await deleteProject(req.params.id);
  res.json({ ok: true });
}));

// ---------- Scenes ----------
const findScene = (p, sid) => {
  const s = p.scenes.find((s) => s.id === sid);
  if (!s) throw new Error("Scene not found");
  return s;
};

app.post("/api/projects/:id/scenes", wrap(async (req, res) => {
  res.json(await updateProject(req.params.id, (p) => {
    const at = Number.isInteger(req.body?.index) ? req.body.index : p.scenes.length;
    p.scenes.splice(at, 0, blankScene(req.body));
  }));
}));

app.patch("/api/projects/:id/scenes/:sid", wrap(async (req, res) => {
  res.json(await updateProject(req.params.id, (p) => {
    const s = findScene(p, req.params.sid);
    for (const k of ["heading", "action", "narration", "imagePrompt", "motionPrompt"])
      if (typeof req.body[k] === "string") s[k] = req.body[k];
    if (req.body.durationSeconds) s.durationSeconds = Number(req.body.durationSeconds) >= 10 ? 10 : 5;
  }));
}));

app.delete("/api/projects/:id/scenes/:sid", wrap(async (req, res) => {
  res.json(await updateProject(req.params.id, (p) => {
    p.scenes = p.scenes.filter((s) => s.id !== req.params.sid);
  }));
}));

app.post("/api/projects/:id/reorder", wrap(async (req, res) => {
  res.json(await updateProject(req.params.id, (p) => {
    const order = req.body?.order || [];
    p.scenes.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }));
}));

// Upload your own keyframe image (raw body).
app.post("/api/projects/:id/scenes/:sid/upload", express.raw({ type: "image/*", limit: "20mb" }), wrap(async (req, res) => {
  const dir = await projectMediaDir(req.params.id);
  const ext = (req.headers["content-type"] || "").includes("png") ? "png" : "jpg";
  const name = `${req.params.sid}-img-${Date.now()}.${ext}`;
  await fs.writeFile(path.join(dir, name), req.body);
  res.json(await updateProject(req.params.id, (p) => {
    const s = findScene(p, req.params.sid);
    s.image = mediaUrl(p.id, name);
    s.clip = null;
    s.status.image = "done";
  }));
}));

// Background music for the whole film (raw audio body).
app.post("/api/projects/:id/music", express.raw({ type: "audio/*", limit: "50mb" }), wrap(async (req, res) => {
  const dir = await projectMediaDir(req.params.id);
  const ext = { "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac" }[req.headers["content-type"]] || "mp3";
  const name = `music-${Date.now()}.${ext}`;
  await fs.writeFile(path.join(dir, name), req.body);
  res.json(await updateProject(req.params.id, (p) => { p.music = mediaUrl(p.id, name); }));
}));
app.delete("/api/projects/:id/music", wrap(async (req, res) => {
  res.json(await updateProject(req.params.id, (p) => { p.music = null; }));
}));

// ---------- Generation (runs in the background; the UI polls the project) ----------
const STEPS = {
  async image(p, s, index, opts) {
    const dir = await projectMediaDir(p.id);
    const name = `${s.id}-img-${Date.now()}.jpg`;
    const prompt = [s.imagePrompt || s.action, p.style && `Style: ${p.style}`].filter(Boolean).join(". ");
    const seed = Math.floor(Math.random() * 1e9);
    await generateImage({ prompt, outPath: path.join(dir, name), index, heading: s.heading, seed, mode: opts.imageMode });
    return { image: mediaUrl(p.id, name), clip: null };
  },
  async clip(p, s, index, opts) {
    if (!s.image) throw new Error("Generate the image first");
    const dir = await projectMediaDir(p.id);
    const name = `${s.id}-clip-${Date.now()}.mp4`;
    await generateClip({
      imagePath: mediaPath(s.image), prompt: s.motionPrompt || s.action,
      seconds: s.durationSeconds, outPath: path.join(dir, name), index, mode: opts.mode,
    });
    return { clip: mediaUrl(p.id, name) };
  },
  async voice(p, s) {
    if (!s.narration.trim()) return { voice: null };
    const dir = await projectMediaDir(p.id);
    const name = `${s.id}-voice-${Date.now()}.${config.voiceProvider === "fal" ? "mp3" : "wav"}`;
    await generateVoice({ text: s.narration, outPath: path.join(dir, name), voice: p.voice });
    return { voice: mediaUrl(p.id, name) };
  },
};

async function runStep(projectId, sceneId, step, opts = {}) {
  const p = await updateProject(projectId, (p) => {
    const s = findScene(p, sceneId);
    s.status[step] = "working";
    s.error = null;
  });
  const index = p.scenes.findIndex((s) => s.id === sceneId);
  try {
    const result = await STEPS[step](p, p.scenes[index], index, opts);
    await updateProject(projectId, (p) => {
      const s = findScene(p, sceneId);
      Object.assign(s, result);
      s.status[step] = "done";
      if (result.clip === null) s.status.clip = "idle";
    });
  } catch (e) {
    console.error(`[${step}] ${e.message}`);
    await updateProject(projectId, (p) => {
      const s = p.scenes.find((s) => s.id === sceneId);
      if (s) { s.status[step] = "error"; s.error = e.message; }
    }).catch(() => {});
    throw e;
  }
}

app.post("/api/projects/:id/scenes/:sid/:step", wrap(async (req, res) => {
  if (!STEPS[req.params.step]) return res.status(404).json({ error: "Unknown step" });
  runStep(req.params.id, req.params.sid, req.params.step, req.body || {}).catch(() => {});
  res.json(await getProject(req.params.id));
}));

app.post("/api/projects/:id/generate-all", wrap(async (req, res) => {
  const steps = (req.body?.steps || ["image", "clip"]).filter((s) => STEPS[s]);
  const p = await getProject(req.params.id);
  (async () => {
    // Scenes run in parallel (2 at a time); steps within a scene run in order.
    const queue = [...p.scenes];
    const worker = async () => {
      for (let s; (s = queue.shift()); ) {
        for (const step of steps) {
          const cur = findScene(await getProject(p.id), s.id);
          if (step === "image" && cur.image && !req.body?.overwrite) continue;
          if (step === "clip" && cur.clip && !req.body?.overwrite) continue;
          if (step === "voice" && (cur.voice || !cur.narration.trim()) && !req.body?.overwrite) continue;
          try { await runStep(p.id, s.id, step, req.body || {}); } catch { break; }
        }
      }
    };
    await Promise.all([worker(), worker()]);
  })().catch(console.error);
  res.json(p);
}));

// ---------- Final film ----------
app.post("/api/projects/:id/render", wrap(async (req, res) => {
  const p = await getProject(req.params.id);
  const ready = p.scenes.filter((s) => s.clip);
  if (!ready.length) return res.status(400).json({ error: "No clips yet. Generate at least one scene clip." });
  await updateProject(p.id, (p) => { p.render = { status: "working", error: null }; });
  (async () => {
    const dir = await projectMediaDir(p.id);
    const parts = [];
    try {
      for (const [i, s] of ready.entries()) {
        const out = path.join(dir, `part-${i}.mp4`);
        const voice = s.voice ? mediaPath(s.voice) : null;
        const clipLen = await probeDuration(mediaPath(s.clip));
        const voiceLen = voice ? await probeDuration(voice) : 0;
        await normaliseClip(mediaPath(s.clip), voice, out, Math.max(clipLen, voiceLen + 0.4) || null);
        parts.push(out);
      }
      const list = path.join(dir, "parts.txt");
      await fs.writeFile(list, parts.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
      const name = `film-${Date.now()}.mp4`;
      const joined = path.join(dir, p.music ? "joined.mp4" : name);
      await concatClips(list, joined);
      if (p.music) {
        // Loop the music under the whole film, ducked low, with a 2s fade-out at the end.
        const len = await probeDuration(joined);
        const vol = p.musicVolume ?? 0.25;
        await ffmpeg([
          "-i", joined, "-stream_loop", "-1", "-i", mediaPath(p.music),
          "-filter_complex",
          `[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=${vol},afade=t=in:d=1,afade=t=out:st=${Math.max(0, len - 2)}:d=2[m];` +
            `[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`,
          "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", String(len),
          "-movflags", "+faststart", path.join(dir, name),
        ]);
        await fs.rm(joined, { force: true });
      }
      await updateProject(p.id, (p) => { p.film = mediaUrl(p.id, name); p.render = { status: "done", error: null }; });
    } catch (e) {
      console.error(e);
      await updateProject(p.id, (p) => { p.render = { status: "error", error: e.message }; });
    } finally {
      await Promise.all(parts.map((f) => fs.rm(f, { force: true })));
    }
  })();
  res.json(await getProject(p.id));
}));

app.listen(config.port, () => {
  console.log(`Short Film Studio running at http://localhost:${config.port}`);
  const pr = providers();
  console.log(`  script: ${pr.script}   images: ${pr.image}   video: ${pr.video}   voice: ${pr.voice}${pr.voices.length ? ` (${pr.voices.join(", ")})` : ""}`);
  if (!config.password) console.log("  (no APP_PASSWORD set: anyone who can reach this port can use it)");
});
