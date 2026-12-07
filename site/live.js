// Refreshes the pre-rendered numbers and project list straight from the GitHub API,
// so the page is current even between builds. On any failure the built page stays as is.
import { buildModel, renderProjects, renderUpdated } from "./render.js";

const CACHE_KEY = "gh-live-v2";
const CACHE_MS = 10 * 60 * 1000; // unauthenticated API: 60 requests per hour per visitor

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function loadLive(cfg, built) {
  const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
  if (cached && Date.now() - cached.at < CACHE_MS) return cached;

  const repos = await getJson(`https://api.github.com/users/${cfg.user}/repos?type=owner&per_page=100`);
  // Images come only from the build (GraphQL needs a token); numbers are refreshed here.
  const extras = structuredClone(built.extras);
  await Promise.all(Object.keys(built.extras).map(async (name) => {
    try {
      const list = (await getJson(`https://api.github.com/repos/${cfg.user}/${name}/releases?per_page=100`))
        .filter((r) => !r.draft);
      if (!list.length) return;
      const latest = list.find((r) => !r.prerelease) || list[0];
      const downloads = list.reduce((s, r) => s + r.assets.reduce((a, x) => a + x.download_count, 0), 0);
      // Only the first 100 releases are counted here; the build counts all of them.
      Object.assign(extras[name], {
        downloads: Math.max(downloads, built.extras[name].downloads || 0), tag: latest.tag_name, date: latest.published_at,
      });
    } catch { /* keep the built value */ }
  }));
  const live = { at: Date.now(), repos, extras };
  sessionStorage.setItem(CACHE_KEY, JSON.stringify(live));
  return live;
}

try {
  const [cfg, built] = await Promise.all([
    fetch("projects.json").then((r) => r.json()),
    fetch("data.json").then((r) => r.json()),
  ]);
  const live = await loadLive(cfg, built);
  const model = buildModel(live.repos, live.extras, cfg);
  // Re-render the section only if the set of projects changed; otherwise just update the numbers,
  // so images are not reloaded.
  const section = document.getElementById("projects");
  if (section.querySelector(".projects")?.dataset.layout !== model.layout) section.innerHTML = renderProjects(model);
  for (const el of document.querySelectorAll("[data-stat]")) {
    const value = model.stats[el.dataset.stat];
    if (value) el.textContent = value;
  }
  const updated = document.getElementById("updated");
  if (updated) updated.textContent = renderUpdated(new Date(live.at).toISOString(), true);
} catch (err) {
  console.info("Live GitHub refresh skipped:", err.message);
}
