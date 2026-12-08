// Builds _site/ from site/: fetches the GitHub repos, releases and images, pre-renders the projects
// section and the live numbers into index.html, and writes data.json for the browser.
// Usage: GITHUB_TOKEN=... node scripts/build.mjs   (without a token: lower rate limits, no project images)
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { buildModel, renderProjects, renderUpdated, short } from "../site/render.js";

const root = new URL("..", import.meta.url);
const src = new URL("site/", root);
const out = new URL("_site/", root);
const cfg = JSON.parse(await readFile(new URL("projects.json", src), "utf8"));

const headers = { Accept: "application/vnd.github+json", "User-Agent": "cv-site-build" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function getAll(path) {
  const items = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`, { headers });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${await res.text()}`);
    const batch = await res.json();
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

async function hashDir(dir) {
  const hash = createHash("sha256");
  const files = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && !e.parentPath.includes("generated") && !e.name.endsWith(".pdf"))
    .map((e) => new URL(e.name, new URL(e.parentPath.endsWith("/") ? `file://${e.parentPath}` : `file://${e.parentPath}/`)))
    .sort((a, b) => a.href.localeCompare(b.href));
  for (const f of files) hash.update(f.pathname.slice(dir.pathname.length)).update(await readFile(f));
  return hash.digest("hex");
}

const repos = await getAll(`/users/${cfg.user}/repos?type=owner`);
const wanted = new Set([
  ...cfg.featured.map((f) => f.repo),
  ...repos.filter((r) => r.stargazers_count >= cfg.promoteStars).map((r) => r.name),
]);
// Per featured repo: release downloads and latest tag, plus the social preview image (GraphQL only).
const extras = {};
for (const name of wanted) {
  extras[name] = {};
  const list = (await getAll(`/repos/${cfg.user}/${name}/releases`)).filter((r) => !r.draft);
  if (!list.length) continue;
  const latest = list.find((r) => !r.prerelease) || list[0];
  Object.assign(extras[name], {
    downloads: list.reduce((s, r) => s + r.assets.reduce((a, x) => a + x.download_count, 0), 0),
    tag: latest.tag_name,
    date: latest.published_at,
  });
}
if (headers.Authorization) { // GraphQL needs a token
  const query = `{ ${[...wanted].map((name, i) =>
    `r${i}: repository(owner: ${JSON.stringify(cfg.user)}, name: ${JSON.stringify(name)}) { name usesCustomOpenGraphImage openGraphImageUrl }`).join(" ")} }`;
  const res = await fetch("https://api.github.com/graphql", { method: "POST", headers, body: JSON.stringify({ query }) });
  if (!res.ok) throw new Error(`graphql: HTTP ${res.status} ${await res.text()}`);
  for (const repo of Object.values((await res.json()).data || {})) {
    if (repo?.usesCustomOpenGraphImage) extras[repo.name].image = repo.openGraphImageUrl;
  }
} else {
  console.warn("No GITHUB_TOKEN: project images skipped");
}

// LaTeX: the PDF gets the same projects and numbers as the web page.
const tex = (s) => String(s).replace(/[\\&%$#_{}~^]/g, (c) => ({
  "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
})[c] ?? "\\" + c).replace(/ ?– ?/g, "--");

// The PDF rounds coarser than the web page (150 -> "150+"), so it changes, and gets rebuilt,
// only when a number crosses a step, not on every new star or fork.
const approx = (n) => (n < 100 ? String(n) : n < 1000 ? Math.floor(n / 10) * 10 + "+" : short(n));

function renderLatex(model, cfg) {
  const values = {};
  for (const p of [...model.featured, ...model.others]) {
    values[`${p.repo}.stars`] = approx(p.stars);
    values[`${p.repo}.forks`] = approx(p.forks);
    values[`${p.repo}.downloads`] = approx(p.downloads);
  }
  values["total.stars"] = model.stats["total.stars"];
  values["total.repos"] = model.stats["total.repos"];
  const stats = Object.entries(values)
    .map(([k, v]) => `\\expandafter\\def\\csname ghstat:${k}\\endcsname{${tex(v)}}`).join("\n");
  const entries = model.featured.map((p) => {
    const items = [];
    if (p.stars >= cfg.promoteStars) {
      const parts = [`${approx(p.stars)} GitHub stars`];
      if (p.forks) parts.push(`${approx(p.forks)} forks`);
      if (p.downloads) parts.push(`${approx(p.downloads)} downloads`);
      const list = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0];
      items.push(`\\textbf{${tex(list)}.}`);
    }
    items.push(...p.bullets.map(tex));
    if (!items.length && p.tagline) items.push(tex(p.tagline));
    const short_url = p.url.replace(/^https:\/\//, "");
    return `\\cventry{${tex(p.period)}}{${tex(p.name)}}{${tex(p.bullets.length ? p.tagline : "")}}` +
      `{\\href{${p.url}}{${tex(short_url)}}}{}{\n\\begin{itemize}\n` +
      items.map((i) => `  \\item ${i}`).join("\n") + `\n\\end{itemize}}`;
  }).join("\n");
  return { stats: `% Generated by scripts/build.mjs\n${stats}\n`, projects: `% Generated by scripts/build.mjs\n${entries}\n` };
}

const generated = new Date().toISOString();
const model = buildModel(repos, extras, cfg);
let html = await readFile(new URL("index.html", src), "utf8");
html = html
  .replace(/<!--projects-->[\s\S]*?<!--\/projects-->/, `<!--projects-->\n${renderProjects(model)}\n<!--/projects-->`)
  .replace(/<!--updated-->[\s\S]*?<!--\/updated-->/, `<!--updated-->${renderUpdated(generated)}<!--/updated-->`)
  .replace(/(<span data-stat="([^"]+)">)[^<]*(<\/span>)/g, (m, open, key, close) =>
    key in model.stats ? open + model.stats[key] + close : m);

const latex = renderLatex(model, cfg);
const texOut = new URL("cv/generated/", root);
await mkdir(texOut, { recursive: true });
await writeFile(new URL("stats.tex", texOut), latex.stats);
await writeFile(new URL("projects.tex", texOut), latex.projects);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(src, out, { recursive: true });
await writeFile(new URL("index.html", out), html);
await writeFile(new URL("data.json", out), JSON.stringify({ generated, extras }));
// Everything a scheduled run would change in the published files, apart from numbers that the
// page refreshes in the browser anyway. The workflow redeploys only when this differs from the live one.
const fingerprint = createHash("sha256").update(JSON.stringify({
  sources: await Promise.all(["site/", "cv/", "scripts/"].map((d) => hashDir(new URL(d, root)))),
  pdf: latex,
  layout: model.layout,
  images: model.featured.map((p) => p.image),
  periods: [...model.featured, ...model.others].map((p) => p.period),
})).digest("hex");
await writeFile(new URL("fingerprint.txt", out), fingerprint + "\n");
console.log("Fingerprint", fingerprint);
console.log(`Built _site: ${model.featured.length} featured, ${model.others.length} other projects`, model.stats);
