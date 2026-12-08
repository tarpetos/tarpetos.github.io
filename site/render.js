// Shared by scripts/build.mjs (pre-render at build time) and live.js (refresh in the browser).
// Turns GitHub API data plus projects.json into the HTML of the "Open-source projects" section
// and the values of the <span data-stat="key"> placeholders.

const LANG_COLORS = {
  Rust: "#dea584", Python: "#3572a5", "C#": "#178600", Shell: "#89e051", PowerShell: "#3e7bd2",
  TypeScript: "#3178c6", JavaScript: "#f1e05a", "C++": "#f34b7d", C: "#7a7a7a", Go: "#00add8",
  Kotlin: "#a97bff", Swift: "#f05138", HTML: "#e34c26",
};

const ICON = {
  fork: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.3a1.3 1.3 0 1 0-2.5 0 1.3 1.3 0 0 0 2.5 0zm0 2.4v.6c0 .4.3.7.7.7h4.6c.4 0 .7-.3.7-.7v-.6a2.8 2.8 0 1 1 1.5 0v.6c0 1.2-1 2.2-2.2 2.2H8.8v1.8a2.8 2.8 0 1 1-1.5 0V8.5H5.7c-1.2 0-2.2-1-2.2-2.2v-.6a2.8 2.8 0 1 1 1.5 0zm7.5-2.4a1.3 1.3 0 1 0-2.5 0 1.3 1.3 0 0 0 2.5 0zM8 11.5a1.3 1.3 0 1 0 0 2.5 1.3 1.3 0 0 0 0-2.5z"/></svg>',
  tag: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 2.5C1 1.7 1.7 1 2.5 1h4.4c.4 0 .8.2 1.1.4l6.6 6.6c.6.6.6 1.5 0 2.1l-4.4 4.4c-.6.6-1.5.6-2.1 0L1.4 7.9C1.2 7.7 1 7.3 1 6.9zm3.5 3a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/></svg>',
};

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// 600 -> "600", 1364 -> "1.3k+", 10844 -> "10k+"
export function short(n) {
  if (n < 1000) return String(n);
  if (n < 10000) return (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, "") + "k+";
  return Math.floor(n / 1000) + "k+";
}

// Only the apps: update manifests, checksums and macOS updates (.app.tar.gz) are not downloads of the app.
const notApp = /(\.json|\.txt|\.sig|\.app\.tar\.gz)$/i;
export function appDownloads(releases) {
  return releases.reduce((s, r) => s + r.assets.reduce((a, x) => a + (notApp.test(x.name) ? 0 : x.download_count), 0), 0);
}

const exact = (n) => n.toLocaleString("en-US");
const monthYear = (iso) => {
  const d = new Date(iso);
  return String(d.getUTCMonth() + 1).padStart(2, "0") + "." + d.getUTCFullYear();
};
const prettyDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// repos: GET /users/{user}/repos items.
// extras: { repoName: { downloads, tag, date, image } } from the releases API and GraphQL.
export function buildModel(repos, extras, cfg, now = new Date()) {
  const visible = repos.filter((r) => !r.fork && !r.private && !r.archived && !cfg.hide.includes(r.name));
  const byName = new Map(visible.map((r) => [r.name, r]));
  const activeMs = cfg.activeDays * 86400e3;

  const project = (r, extra = {}) => {
    const x = extras[r.name] || {};
    const active = now - new Date(r.pushed_at) < activeMs;
    return {
      repo: r.name,
      name: extra.name || r.name,
      tagline: extra.tagline || r.description || "",
      bullets: extra.bullets || [],
      url: r.html_url,
      homepage: r.homepage || "",
      image: x.image || "",
      stars: r.stargazers_count,
      forks: r.forks_count,
      language: r.language || "",
      topics: (r.topics || []).filter((t) => t !== cfg.showTopic),
      downloads: x.downloads || 0,
      tag: x.tag || "",
      releaseDate: x.date || "",
      period: monthYear(r.created_at) + " – " + (active ? "now" : monthYear(r.pushed_at)),
      pushed: r.pushed_at,
    };
  };

  const featured = cfg.featured.filter((f) => byName.has(f.repo)).map((f) => project(byName.get(f.repo), f));
  const featuredNames = new Set(featured.map((p) => p.repo));
  // Any other repo that gets popular joins the featured list on its own.
  for (const r of visible) {
    if (!featuredNames.has(r.name) && r.stargazers_count >= cfg.promoteStars) {
      featured.push(project(r));
      featuredNames.add(r.name);
    }
  }
  // Smaller repos are opt-in: they appear once they carry the cfg.showTopic topic on GitHub.
  const others = visible
    .filter((r) => !featuredNames.has(r.name) && (r.topics || []).includes(cfg.showTopic))
    .sort((a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at))
    .map((r) => project(r));

  const stats = {};
  for (const p of [...featured, ...others]) {
    stats[`${p.repo}.stars`] = short(p.stars);
    stats[`${p.repo}.forks`] = short(p.forks);
    stats[`${p.repo}.downloads`] = short(p.downloads);
    stats[`${p.repo}.starsExact`] = exact(p.stars);
    stats[`${p.repo}.forksExact`] = exact(p.forks);
    stats[`${p.repo}.downloadsExact`] = exact(p.downloads);
    stats[`${p.repo}.tag`] = p.tag;
  }
  stats["total.stars"] = short(visible.reduce((s, r) => s + r.stargazers_count, 0));
  stats["total.repos"] = String(visible.length);
  // Which projects are shown, in order: live.js re-renders the section only when this changes.
  const layout = [...featured, ...others].map((p) => p.repo + (p.image ? "+img" : "")).join(",");
  return { featured, others, stats, layout, user: cfg.user };
}

const stat = (key, value) => `<span data-stat="${esc(key)}">${esc(value)}</span>`;

function lang(p) {
  if (!p.language) return "";
  const color = LANG_COLORS[p.language] || "var(--muted)";
  return `<span class="lang"><i style="background:${color}"></i>${esc(p.language)}</span>`;
}

function metaRow(p) {
  const parts = [`<span title="GitHub stars"><span class="emoji" aria-hidden="true">⭐</span>${stat(`${p.repo}.starsExact`, exact(p.stars))}</span>`];
  if (p.forks) parts.push(`<span title="Forks">${ICON.fork}${stat(`${p.repo}.forksExact`, exact(p.forks))}</span>`);
  if (p.downloads) parts.push(`<span title="Release downloads"><span class="emoji" aria-hidden="true">⬇️</span>${stat(`${p.repo}.downloadsExact`, exact(p.downloads))}</span>`);
  if (p.tag) parts.push(`<span title="Latest release">${ICON.tag}${stat(`${p.repo}.tag`, p.tag)}</span>`);
  if (p.language) parts.push(lang(p));
  return `<div class="meta">${parts.join("")}</div>`;
}

function featuredHtml(p) {
  const links = [`<a href="${esc(p.url)}">Source on GitHub</a>`];
  if (p.homepage) links.unshift(`<a href="${esc(p.homepage)}">Website</a>`);
  const bullets = p.bullets.length ? `<ul>${p.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : "";
  const image = p.image
    ? `<a class="shot" href="${esc(p.homepage || p.url)}" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" width="1280" height="640" loading="lazy" decoding="async"></a>`
    : "";
  return `<article class="project${p.image ? " has-shot" : ""}">
  ${image}
  <div class="project-body">
    <div class="entry-head">
      <h3><a href="${esc(p.url)}">${esc(p.name)}</a></h3>
      <span class="when">${esc(p.period)}</span>
    </div>
    ${p.tagline ? `<p class="tagline">${esc(p.tagline)}</p>` : ""}
    ${metaRow(p)}
    ${bullets}
    <div class="links">${links.join("")}</div>
  </div>
</article>`;
}

function cardHtml(p) {
  const topics = p.topics.slice(0, 4).map((t) => `<span class="chip">${esc(t)}</span>`).join("");
  const desc = p.tagline ? `<p>${esc(p.tagline)}</p>` : "";
  return `<a class="card" href="${esc(p.url)}">
  <strong>${esc(p.name)}</strong>
  ${desc}
  ${topics ? `<div class="chips">${topics}</div>` : ""}
  <div class="meta">${lang(p)}${p.stars ? `<span><span class="emoji" aria-hidden="true">⭐</span>${stat(`${p.repo}.starsExact`, exact(p.stars))}</span>` : ""}<span>updated ${esc(prettyDate(p.pushed))}</span></div>
</a>`;
}

export function renderProjects(model) {
  let html = model.featured.map(featuredHtml).join("\n");
  if (model.others.length) {
    html += `\n<h3 class="sub">More on GitHub</h3>\n<div class="cards">${model.others.map(cardHtml).join("\n")}</div>`;
  }
  return `<div class="projects" data-layout="${esc(model.layout)}">\n${html}\n</div>`;
}

export function renderUpdated(iso, live = false) {
  return live ? "Project stats live from GitHub" : `Project stats from GitHub, ${esc(prettyDate(iso))}`;
}
