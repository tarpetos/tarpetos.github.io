# tarpetos.github.io

Personal CV site, published by GitHub Pages at https://tarpetos.github.io/ (served at https://hevlich.com/).

On every push to `master` and every 6 hours, GitHub Actions runs `scripts/build.mjs`, which fetches
current data from the GitHub API and writes both the pre-rendered page (`_site/`) and `cv/generated/*.tex`.
Then it compiles `cv/Taras_Hevlich_CV.tex` to PDF and publishes `_site/` with the PDF.
In the browser, `site/live.js` refreshes the same numbers straight from the GitHub API.

What comes from GitHub:
- the "Open-Source Projects" section of both the page and the PDF;
- project images: the repo's social preview image (Settings → Social preview), fetched with GraphQL at build time;
- stars, forks, release downloads, latest release and the "11.2026 – now" period of each project;
- the numbers in `<span data-stat="repo.key">` placeholders (`stars`, `forks`, `downloads`, plus `total.stars`, `total.repos`);
- "More on GitHub": public repos with the `portfolio` topic on GitHub (opt-in; the section is hidden while none have it);
- any repo that reaches `promoteStars` (50) stars joins the featured projects on its own.

Edit:
- `site/projects.json`: featured projects with their hand-written text, hidden repos, star count that promotes a repo to featured;
- `site/index.html`: the rest of the CV text;
- `cv/Taras_Hevlich_CV.tex`: the rest of the PDF text. Its "Open-Source Projects" section and the
  `\ghstat{mimvox.stars}`-style numbers come from `cv/generated/`, so run the build before compiling it.

Build locally: `node scripts/build.mjs`, then serve `_site/` (for example `python3 -m http.server -d _site`).

Do not add a CNAME file to this repo: a custom domain on the user site would also move the
Mimvox and Fractique project sites (tarpetos.github.io/mimvox/, /fractique/) under it.
