import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import ffmpegStatic from "ffmpeg-static";

// Prefer a system ffmpeg (usually has more filters, e.g. text), else the bundled one.
const systemFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 ? "ffmpeg" : null;
const FFMPEG = process.env.FFMPEG_PATH || systemFfmpeg || ffmpegStatic;
const hasDrawtext = /drawtext/.test(spawnSync(FFMPEG, ["-hide_banner", "-filters"]).stdout?.toString() || "");
export const W = 1280, H = 720, FPS = 30;

const FONT_CANDIDATES = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  "/Library/Fonts/Arial Bold.ttf",
  "C:/Windows/Fonts/arialbd.ttf",
];
export const FONT = hasDrawtext ? FONT_CANDIDATES.find((f) => fs.existsSync(f)) || null : null;

export function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${err.slice(-800)}`))));
  });
}

/** Slow "Ken Burns" push-in on a still image: a free, local way to animate a scene. */
export async function kenBurns(imagePath, outPath, seconds = 5, variant = 0) {
  const frames = Math.round(seconds * FPS);
  const moves = [
    `x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`,
    `x='0':y='ih/2-(ih/zoom/2)'`,
    `x='iw-iw/zoom':y='ih/2-(ih/zoom/2)'`,
  ];
  await ffmpeg([
    "-loop", "1", "-i", imagePath,
    "-vf",
    `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},` +
      `zoompan=z='min(zoom+0.0009,1.18)':${moves[variant % moves.length]}:d=${frames}:s=${W}x${H}:fps=${FPS},format=yuv420p`,
    "-frames:v", String(frames), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", outPath,
  ]);
}

/** Normalise one scene clip (any size/fps, with or without audio) and lay the voiceover on it. */
export async function normaliseClip(videoPath, voicePath, outPath, minSeconds) {
  const args = ["-i", videoPath];
  if (voicePath) args.push("-i", voicePath);
  else args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
  // Hold the last frame if the voiceover is longer than the clip.
  const pad = minSeconds ? `,tpad=stop_mode=clone:stop_duration=${Math.max(0, minSeconds)}` : "";
  args.push(
    "-filter_complex",
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},format=yuv420p${pad}[v];` +
      `[1:a]aresample=44100,aformat=channel_layouts=stereo,apad[a]`,
    "-map", "[v]", "-map", "[a]",
    ...(minSeconds ? ["-t", String(minSeconds)] : ["-shortest"]),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "160k", outPath,
  );
  await ffmpeg(args);
}

export async function concatClips(listFile, outPath) {
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", "-movflags", "+faststart", outPath]);
}

export function probeDuration(file) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-i", file]);
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", () => {
      const m = err.match(/Duration: (\d+):(\d+):([\d.]+)/);
      resolve(m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0);
    });
    p.on("error", () => resolve(0));
  });
}
