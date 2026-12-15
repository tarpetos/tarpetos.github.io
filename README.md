# tarpetos.github.io

CV site of Taras Hevlich, data engineer and Python backend developer.

- Web: https://hevlich.com/ (mirror of https://tarpetos.github.io/)
- PDF: https://tarpetos.github.io/Taras_Hevlich_CV.pdf

The project section and the numbers on both the page and the PDF come from GitHub, so they stay
current without editing the CV.

## How it works

1. On every push to `master` and every hour, GitHub Actions runs `scripts/build.mjs`.
   It fetches repos, releases and preview images from the GitHub API, pre-renders the page into
   `_site/` and writes `cv/generated/*.tex` for the PDF.
2. A push always publishes. A scheduled run compares `_site/fingerprint.txt` with the live one and
   publishes only if something visible changed: the PDF rounds its numbers (150 forks -> "150+",
   1,411 stars -> "1.4k+"), so it changes only when a number crosses a step. Most hourly runs
   therefore stop after a few seconds.
3. To publish, the workflow compiles `cv/Taras_Hevlich_CV.tex` to PDF and deploys `_site/` with it to GitHub Pages.
4. In the browser, `site/live.js` asks the GitHub API for fresh numbers on every visit
   (cached for 10 minutes) and updates them in place. If the API is unavailable, the built page stays as is.

`site/render.js` renders the project section for both the build and the browser, so they always match.

## What comes from GitHub

- **Featured projects** (Mimvox, Fractique): stars, forks, downloads of the apps (not update manifests, checksums or macOS updates), latest release,
  language and the "11.2026 – now" period. "now" changes to an end date after 120 days without a push.
- **Project images**: each repo's social preview image (repo Settings → Social preview).
- **Key numbers** in the header and summary: any `<span data-stat="...">` in `site/index.html`,
  for example `mimvox.stars`, `mimvox.downloads`, `total.stars`. In the PDF the same values are
  available as `\ghstat{mimvox.stars}`.
- **New popular repos**: a repo that reaches 50 stars joins the featured projects on its own.
- **More on GitHub**: smaller repos are opt-in. Add the `portfolio` topic to a repo and it appears as a card;
  the section is hidden while no repo has the topic.

## Editing

| What | Where |
| --- | --- |
| Featured projects, their text, hidden repos, thresholds | `site/projects.json` |
| Everything else on the web page | `site/index.html` |
| Site icon | `site/icon.svg`, `site/icon.png` |
| Services, terms and privacy pages | `site/business.html`, `site/terms.html`, `site/privacy.html`, `site/page.css` |
| Everything else in the PDF | `cv/Taras_Hevlich_CV.tex` |

## Build locally

```bash
GITHUB_TOKEN=$(gh auth token) node scripts/build.mjs
python3 -m http.server -d _site
```

The token is optional; without it the build skips project images. Compiling the PDF locally needs
TeX Live with `moderncv`, and the build has to run first because the `.tex` file reads `cv/generated/`.

## Notes

- Do not add a CNAME file: a custom domain on this user site would also move the project sites
  (tarpetos.github.io/mimvox/, /fractique/) under it. hevlich.com is served by a proxy instead.
- GitHub pauses scheduled workflows after 60 days without commits. A commit or a manual run
  (Actions → Publish CV → Run workflow) turns the schedule back on.
