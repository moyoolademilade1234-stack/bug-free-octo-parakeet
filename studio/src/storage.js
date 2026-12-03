import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { PROJECTS_DIR, MEDIA_DIR } from "./config.js";

await fs.mkdir(PROJECTS_DIR, { recursive: true });
await fs.mkdir(MEDIA_DIR, { recursive: true });

export const newId = () => crypto.randomUUID().slice(0, 8);
const file = (id) => path.join(PROJECTS_DIR, `${id.replace(/[^a-z0-9-]/gi, "")}.json`);

// Serialise writes per project so concurrent generation jobs don't clobber each other.
const locks = new Map();
export async function updateProject(id, mutate) {
  const prev = locks.get(id) || Promise.resolve();
  const next = prev.then(async () => {
    const project = await getProject(id);
    if (!project) throw new Error("Project not found");
    await mutate(project);
    project.updatedAt = new Date().toISOString();
    await fs.writeFile(file(id), JSON.stringify(project, null, 2));
    return project;
  });
  locks.set(id, next.catch(() => {}));
  return next;
}

export async function saveProject(project) {
  project.updatedAt = new Date().toISOString();
  await fs.writeFile(file(project.id), JSON.stringify(project, null, 2));
  return project;
}

export async function getProject(id) {
  try {
    return JSON.parse(await fs.readFile(file(id), "utf8"));
  } catch {
    return null;
  }
}

export async function listProjects() {
  const names = (await fs.readdir(PROJECTS_DIR)).filter((n) => n.endsWith(".json"));
  const all = await Promise.all(names.map((n) => getProject(n.replace(/\.json$/, ""))));
  return all
    .filter(Boolean)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ id, title, logline, updatedAt, scenes, film }) => ({
      id, title, logline, updatedAt,
      sceneCount: scenes.length,
      thumb: scenes.find((s) => s.image)?.image || null,
      hasFilm: Boolean(film),
    }));
}

export async function deleteProject(id) {
  await fs.rm(file(id), { force: true });
  await fs.rm(path.join(MEDIA_DIR, id), { recursive: true, force: true });
}

export async function projectMediaDir(id) {
  const dir = path.join(MEDIA_DIR, id);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

// Media paths are stored as URLs relative to /media.
export const mediaUrl = (projectId, name) => `/media/${projectId}/${name}`;
export const mediaPath = (url) => path.join(MEDIA_DIR, url.replace(/^\/media\//, ""));
