const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let cfg = {};
let pollTimer = null;

// ---------- API ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || (opts.body ? "POST" : "GET"),
    headers: opts.raw ? { "Content-Type": opts.type } : { "Content-Type": "application/json" },
    body: opts.raw ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) { showLogin(); throw new Error("Please log in"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg, isErr = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = `toast${isErr ? " err" : ""}`;
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add("hidden"), isErr ? 7000 : 3500);
}

// ---------- Router ----------
async function route() {
  clearInterval(pollTimer);
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  try {
    if (m) await showProject(m[1]);
    else await showHome();
  } catch (e) {
    if (e.message !== "Please log in") toast(e.message, true);
  }
}
window.addEventListener("hashchange", route);

async function boot() {
  try {
    cfg = await api("/api/config");
  } catch { return; }
  const NAMES = { gemini: "Gemini", claude: "Claude", demo: "Template", pollinations: "Pollinations", fal: "fal.ai",
    local: "Pan & zoom", piper: "Piper", none: "Off" };
  const PAID = ["claude", "fal"];
  const pill = (label, v) => `<span class="pill ${v === "none" ? "" : "live"}" title="${PAID.includes(v) ? "Paid" : "Free"}">${label}: ${NAMES[v] || v}${PAID.includes(v) ? " $" : ""}</span>`;
  $("#providers").innerHTML = pill("Script", cfg.script) + pill("Images", cfg.image) + pill("Video", cfg.video) + pill("Voice", cfg.voice);
  $("#logout").classList.toggle("hidden", !cfg.passwordProtected);
  route();
}

$("#logout").onclick = async () => { await api("/api/logout", { body: {} }); showLogin(); };

// ---------- Login ----------
function showLogin() {
  clearInterval(pollTimer);
  app.innerHTML = `
    <form class="card login" id="login">
      <h2>Welcome back</h2>
      <p class="sub">This studio is private. Enter your password.</p>
      <input type="password" name="password" placeholder="Password" autofocus />
      <button class="btn" style="margin-top:14px;width:100%">Enter studio</button>
    </form>`;
  $("#login").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/login", { body: { password: e.target.password.value } });
      boot();
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Home ----------
const STYLE_CHIPS = ["Cinematic 35mm film", "Studio Ghibli-esque watercolor", "Pixar-style 3D animation", "Moody film noir", "Anime", "Claymation stop-motion", "Documentary handheld", "Retro 80s VHS"];

async function showHome() {
  const projects = await api("/api/projects");
  app.innerHTML = `
    <section class="hero">
      <form class="card" id="new">
        <h1>Make a short film<br/>from one idea.</h1>
        <p class="sub">Describe your story. Reel writes the script, storyboards each scene, generates the shots, and cuts them into a film.</p>
        <label for="idea">Your idea</label>
        <textarea id="idea" name="idea" rows="4" placeholder="A lonely lighthouse keeper discovers the light is the only thing keeping a sea creature asleep..." required></textarea>
        <div class="row">
          <div><label>Scenes</label>
            <select name="sceneCount">${[3, 4, 5, 6, 8, 10, 12].map((n) => `<option ${n === 5 ? "selected" : ""}>${n}</option>`).join("")}</select></div>
          <div><label>Tone</label>
            <select name="tone"><option value="">Any</option><option>Heartwarming</option><option>Suspenseful</option><option>Funny</option><option>Epic</option><option>Melancholic</option><option>Eerie</option></select></div>
          <div><label>&nbsp;</label><button class="btn" style="width:100%" id="go">Write my film ✦</button></div>
        </div>
        <label for="style">Visual style</label>
        <input id="style" name="style" placeholder="Leave blank to let the writer choose" />
        <div class="chips">${STYLE_CHIPS.map((c) => `<span class="chip">${c}</span>`).join("")}</div>
      </form>
      <div class="hero-art">
        <h2>How it works</h2>
        <div class="steps">
          <div>Idea → script, broken into scenes</div>
          <div>Edit the storyboard: prompts, narration, timing</div>
          <div>Generate a keyframe image for every scene</div>
          <div>Animate each image into a 5–10s clip</div>
          <div>Add voiceover and render one MP4</div>
        </div>
      </div>
    </section>
    <h2>Your films</h2>
    <p class="sub">${projects.length ? "Pick up where you left off." : "Nothing here yet. Your first film will appear here."}</p>
    <div class="grid">${projects.map((p) => `
      <a class="proj" href="#/p/${p.id}">
        <div class="thumb" style="${p.thumb ? `background-image:url('${p.thumb}')` : ""}"></div>
        <div class="meta"><b>${esc(p.title)}</b><span>${p.sceneCount} scenes${p.hasFilm ? " · film ready" : ""} · ${new Date(p.updatedAt).toLocaleDateString()}</span></div>
      </a>`).join("")}</div>`;

  app.querySelectorAll(".chip").forEach((c) => (c.onclick = () => ($("#style").value = c.textContent)));
  $("#new").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const body = { idea: f.idea.value, sceneCount: Number(f.sceneCount.value), tone: f.tone.value, style: f.style.value };
    app.innerHTML = `<div class="loading-screen"><div class="spinner"></div><div>Writing your script and storyboard…<br/><small>This can take up to a minute.</small></div></div>`;
    try {
      const p = await api("/api/projects", { body });
      location.hash = `#/p/${p.id}`;
    } catch (err) {
      toast(err.message, true);
      showHome();
    }
  };
}

// ---------- Project editor ----------
let current = null;

async function showProject(id) {
  current = await api(`/api/projects/${id}`);
  renderProject();
  pollTimer = setInterval(async () => {
    const busy = current.scenes.some((s) => Object.values(s.status).includes("working")) || current.render?.status === "working";
    if (!busy) return;
    try {
      const fresh = await api(`/api/projects/${id}`);
      const sameShape = fresh.scenes.map((s) => s.id).join() === current.scenes.map((s) => s.id).join();
      current = fresh;
      if (sameShape) updateLive(); else renderProject();
    } catch {}
  }, 2500);
}

function mediaHtml(s, i) {
  const st = s.status;
  const working = Object.entries(st).filter(([, v]) => v === "working").map(([k]) => k);
  const badges = ["image", "clip", "voice"].filter((k) => st[k] !== "idle")
    .map((k) => `<span class="badge ${st[k]}">${k}${st[k] === "working" ? "…" : st[k] === "error" ? " ✕" : " ✓"}</span>`).join("");
  let inner;
  if (s.clip) inner = `<video src="${s.clip}" ${s.image ? `poster="${s.image}"` : ""} controls loop playsinline preload="metadata"></video>`;
  else if (s.image) inner = `<img src="${s.image}" alt="">`;
  else inner = working.length ? "" : "No image yet";
  return `<span class="num">${i + 1}</span><span class="badges">${badges}</span>${inner}${working.length ? `<div class="spinner" style="position:relative;z-index:2"></div>` : ""}`;
}

const voHtml = (s) => (s.voice ? `<audio class="vo" src="${s.voice}" controls preload="none"></audio>` : "");

function sceneHtml(s, i) {
  const busy = (k) => (s.status[k] === "working" ? "disabled" : "");
  return `
  <article class="scene" data-id="${s.id}">
    <div class="media">${mediaHtml(s, i)}</div>
    <div class="vo-wrap">${voHtml(s)}</div>
    <div class="body">
      <input class="h" data-k="heading" value="${esc(s.heading)}" />
      <label>What happens</label><textarea data-k="action" rows="2">${esc(s.action)}</textarea>
      <label>Image prompt</label><textarea data-k="imagePrompt" rows="3">${esc(s.imagePrompt)}</textarea>
      <label>Camera / motion</label><input data-k="motionPrompt" value="${esc(s.motionPrompt)}" />
      <label>Narration</label><textarea data-k="narration" rows="2">${esc(s.narration)}</textarea>
      <label>Length</label>
      <select data-k="durationSeconds"><option value="5" ${s.durationSeconds < 10 ? "selected" : ""}>5 seconds</option><option value="10" ${s.durationSeconds >= 10 ? "selected" : ""}>10 seconds</option></select>
    </div>
    <div class="err">${s.error ? esc(s.error) : ""}</div>
    <div class="actions">
      <button class="btn small" data-act="image" ${busy("image")}>${s.image ? "↻ Image" : "Generate image"}</button>
      <button class="btn small ghost" data-act="clip" ${busy("clip")} ${s.image ? "" : "disabled"}>${s.clip ? "↻ Animate" : "Animate"}</button>
      <button class="btn small ghost" data-act="voice" ${busy("voice")} ${s.narration && cfg.voice !== "none" ? "" : "disabled"}>${s.voice ? "↻ Voice" : "Voice"}</button>
      <label class="btn small ghost" style="margin:0">Upload<input type="file" accept="image/*" hidden data-act="upload"></label>
      <span style="flex:1"></span>
      <button class="btn small ghost" data-act="left" ${i === 0 ? "disabled" : ""} title="Move earlier">←</button>
      <button class="btn small ghost" data-act="right" ${i === current.scenes.length - 1 ? "disabled" : ""} title="Move later">→</button>
      <button class="btn small danger" data-act="delete" title="Delete scene">✕</button>
    </div>
  </article>`;
}

function filmHtml() {
  const r = current.render || {};
  if (r.status === "working") return `<div class="card loading-screen"><div class="spinner"></div>Rendering your film…</div>`;
  if (r.status === "error") return `<div class="card" style="color:var(--err)">Render failed: ${esc(r.error)}</div>`;
  if (!current.film) return "";
  return `<video src="${current.film}" controls playsinline></video>
    <div class="player-bar"><a class="btn small ghost" href="${current.film}" download="${esc(current.title)}.mp4">⬇ Download MP4</a> Rendered from ${current.scenes.filter((s) => s.clip).length} clips</div>`;
}

function renderProject() {
  const p = current;
  const aiVideo = cfg.video === "fal";
  const hasVoice = cfg.voice !== "none";
  app.innerHTML = `
    <div class="editor-head">
      <div style="flex:1;min-width:280px">
        <a href="#/" class="sub" style="font-size:13px">← All films</a>
        <input class="title-input" data-pk="title" value="${esc(p.title)}" />
        <textarea class="logline" data-pk="logline" rows="2">${esc(p.logline)}</textarea>
      </div>
      <button class="btn danger small" id="del-proj">Delete film</button>
    </div>
    ${p.notice ? `<div class="notice">${esc(p.notice)} <button class="btn small ghost" id="dismiss">OK</button></div>` : ""}
    <details class="look card">
      <summary>Look, voice &amp; music</summary>
      <label>Visual style (added to every image prompt)</label><textarea data-pk="style" rows="2">${esc(p.style)}</textarea>
      <label>Characters</label><textarea data-pk="character" rows="2">${esc(p.character)}</textarea>
      <div class="row">
        <div><label>Narrator voice</label>
          ${cfg.voices.length
            ? `<select data-pk="voice">${cfg.voices.map((v) => `<option ${v === (p.voice || cfg.defaultVoice) ? "selected" : ""}>${v}</option>`).join("")}</select>`
            : `<div class="hint">${cfg.voice === "fal" ? "fal.ai voice" : "Run <code>npm run setup-voice</code> to add free voices"}</div>`}</div>
        <div><label>Background music</label>
          ${p.music
            ? `<audio src="${p.music}" controls style="width:100%;height:38px"></audio><button class="btn small ghost" id="music-remove" style="margin-top:6px">Remove music</button>`
            : `<label class="btn small ghost" style="margin:0;display:inline-block">Upload MP3/WAV<input type="file" accept="audio/*" hidden id="music-file"></label>
               <div class="hint">Free music: YouTube Audio Library, Pixabay Music, Free Music Archive</div>`}</div>
        <div><label>Music volume</label><input type="range" min="0" max="1" step="0.05" value="${p.musicVolume ?? 0.25}" data-pk="musicVolume" /></div>
      </div>
    </details>
    <div class="toolbar">
      <button class="btn small" data-all="image">① Generate all images</button>
      <button class="btn small ghost" data-all="clip">② Animate all${aiVideo ? " (AI, paid)" : " (pan &amp; zoom)"}</button>
      ${aiVideo ? `<button class="btn small ghost" data-all="clip-local" title="Free: slow pan/zoom made on your computer">② Animate all (free pan &amp; zoom)</button>` : ""}
      <button class="btn small ghost" data-all="voice" ${hasVoice ? "" : "disabled title='Run npm run setup-voice first'"}>③ Voiceovers</button>
      <span class="sep"></span>
      <button class="btn small" id="render">④ Render film</button>
    </div>
    <div class="scenes">
      ${p.scenes.map(sceneHtml).join("")}
      <button class="add-scene" id="add">+ Add scene</button>
    </div>
    <section class="film" id="film">${filmHtml()}</section>`;
  bindProject();
}

/** Update media, badges and buttons in place so typing isn't interrupted while jobs run. */
function updateLive() {
  current.scenes.forEach((s, i) => {
    const card = app.querySelector(`.scene[data-id="${s.id}"]`);
    if (!card) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = sceneHtml(s, i);
    const fresh = tmp.firstElementChild;
    const media = $(".media", card);
    const sig = JSON.stringify([s.image, s.clip, s.status]);
    if (media.dataset.sig !== sig) { media.innerHTML = mediaHtml(s, i); media.dataset.sig = sig; }
    $(".err", card).textContent = s.error || "";
    const vo = $(".vo-wrap", card);
    if (vo.dataset.src !== (s.voice || "")) { vo.innerHTML = voHtml(s); vo.dataset.src = s.voice || ""; }
    $(".actions", card).replaceWith($(".actions", fresh));
    bindSceneActions(card, s);
  });
  $("#film").innerHTML = filmHtml();
}

const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function bindProject() {
  const p = current;
  // Project fields
  app.querySelectorAll("[data-pk]").forEach((el) => {
    el.addEventListener("input", debounce(async () => {
      current = await api(`/api/projects/${p.id}`, { method: "PATCH", body: { [el.dataset.pk]: el.value } });
    }, 600));
  });
  $("#dismiss")?.addEventListener("click", async () => {
    current = await api(`/api/projects/${p.id}`, { method: "PATCH", body: { dismissNotice: true } });
    renderProject();
  });
  $("#music-file")?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    toast("Uploading music…");
    current = await api(`/api/projects/${p.id}/music`, { raw: true, type: file.type || "audio/mpeg", body: file, method: "POST" });
    renderProject();
    $("details.look").open = true;
  });
  $("#music-remove")?.addEventListener("click", async () => {
    current = await api(`/api/projects/${p.id}/music`, { method: "DELETE" });
    renderProject();
    $("details.look").open = true;
  });
  $("#del-proj").onclick = async () => {
    if (!confirm(`Delete "${p.title}" and all its media?`)) return;
    await api(`/api/projects/${p.id}`, { method: "DELETE" });
    location.hash = "#/";
  };
  $("#add").onclick = async () => {
    current = await api(`/api/projects/${p.id}/scenes`, { body: { imagePrompt: "", heading: "New scene" } });
    renderProject();
  };
  app.querySelectorAll("[data-all]").forEach((b) => (b.onclick = async () => {
    const kind = b.dataset.all;
    const step = kind.startsWith("clip") ? "clip" : kind;
    const missingImages = step === "clip" && current.scenes.some((s) => !s.image);
    current = await api(`/api/projects/${p.id}/generate-all`, {
      body: { steps: missingImages ? ["image", "clip"] : [step], mode: kind === "clip-local" ? "local" : "ai" },
    });
    const n = current.scenes.filter((s) => !s.image).length;
    toast(missingImages || step === "image"
      ? (cfg.image === "pollinations" ? `Making ${n || current.scenes.length} images. Free images arrive about one every 45 seconds; you can keep editing meanwhile.` : "Generating images…")
      : step === "clip" ? (cfg.video === "fal" ? "Animating scenes… AI video can take a few minutes per clip." : "Animating scenes…") : `Generating ${step}s…`);
    markWorking(missingImages ? "image" : step);
  }));
  $("#render").onclick = async () => {
    try {
      current = await api(`/api/projects/${p.id}/render`, { body: {} });
      $("#film").innerHTML = filmHtml();
      $("#film").scrollIntoView({ behavior: "smooth" });
    } catch (e) { toast(e.message, true); }
  };

  // Scene fields
  app.querySelectorAll(".scene").forEach((card) => {
    const s = current.scenes.find((x) => x.id === card.dataset.id);
    card.querySelectorAll("[data-k]").forEach((el) => {
      const save = async () => {
        const fresh = await api(`/api/projects/${p.id}/scenes/${s.id}`, { method: "PATCH", body: { [el.dataset.k]: el.value } });
        Object.assign(current, { scenes: fresh.scenes });
      };
      el.addEventListener("input", debounce(save, 700));
      el.addEventListener("change", save);
    });
    bindSceneActions(card, s);
  });
}

function markWorking(step) {
  // Optimistic UI so polling starts straight away.
  current.scenes.forEach((s) => { if (s.status[step] !== "done") s.status[step] = "working"; });
  updateLive();
}

function bindSceneActions(card, s) {
  const pid = current.id;
  card.querySelectorAll("[data-act]").forEach((el) => {
    const act = el.dataset.act;
    if (act === "upload") {
      el.onchange = async () => {
        const file = el.files[0];
        if (!file) return;
        current = await api(`/api/projects/${pid}/scenes/${s.id}/upload`, { raw: true, type: file.type, body: file, method: "POST" });
        updateLive();
      };
      return;
    }
    el.onclick = async () => {
      try {
        if (["image", "clip", "voice"].includes(act)) {
          const sc = current.scenes.find((x) => x.id === s.id);
          sc.status[act] = "working";
          updateLive();
          current = await api(`/api/projects/${pid}/scenes/${s.id}/${act}`, { body: { mode: "ai" } });
          current.scenes.find((x) => x.id === s.id).status[act] = "working";
          updateLive();
        } else if (act === "delete") {
          if (!confirm("Delete this scene?")) return;
          current = await api(`/api/projects/${pid}/scenes/${s.id}`, { method: "DELETE" });
          renderProject();
        } else if (act === "left" || act === "right") {
          const ids = current.scenes.map((x) => x.id);
          const i = ids.indexOf(s.id), j = act === "left" ? i - 1 : i + 1;
          [ids[i], ids[j]] = [ids[j], ids[i]];
          current = await api(`/api/projects/${pid}/reorder`, { body: { order: ids } });
          renderProject();
        }
      } catch (e) { toast(e.message, true); }
    };
  });
}

boot();
