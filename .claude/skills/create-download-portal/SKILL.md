---
name: create-download-portal
description: Use when the user wants a download website for their project (outside the stores) — creates in the site/ subfolder a portal served by a Cloudflare Worker that reads the repository's GitHub Releases. Windows, Android and Linux only.
---

# Create a download portal

> Package-manager commands below are written as `<pm-…>` tokens (`<pm-run> <script>`, `<pm-exec> <bin>`…): resolve them
> with the table in `CLAUDE.md` (§ Package manager) before running them.

You create, in the current project, a `site/` subfolder containing a download portal. The files stay in the
repository's **GitHub Releases**; the site is served by **Cloudflare** (a Worker with static assets). The portal is the
project's only distribution channel (no store), so it must be clear to someone who is not a developer.

The template lives in the `templates/` folder next to this `SKILL.md` file.

## Rules never to break

- If a `site/` folder already exists in the project, **stop and ask** what to do. Never overwrite it.
- **Never** run `wrangler deploy` or any other deployment: only explain the command to the user.
- **Never** write a token or a secret into a file. `GITHUB_TOKEN` is an optional Wrangler secret that the user adds
  themselves.
- The site is always public. It does not block anyone, even for an adults-only project.
- Supported platforms: Windows, Android, Linux. No macOS or iOS.
- The generated site is **English only**: write every text you add or adapt (description, installation steps) in English.

## Procedure

1. **Read the project**: the `README`, the project name and description, and `git remote get-url origin` to find the
   GitHub `owner/repository`. If there is no GitHub remote, ask the user for the repository name.
2. **Check `site/`**: if it exists, apply the rule above.
3. **Ask the three questions** (one at a time):
   1. The target audience: all audiences, or adults only (18+)?
   2. The site's domain name (for example `download.example.com`)?
   3. The logo: first look for the application's logo in the project; if you cannot find it, ask where it is.
4. **Copy the template** into `site/` and replace the tokens of the table below in every file. Escape the values you
   were given: in `public/site.json`, the quotes, backslashes and line breaks of a title or description must be escaped
   so the JSON stays valid; in `public/index.html`, the HTML special characters (`<`, `>`, `&`) must be escaped too.
   Re-read `site.json` after the replacement to check that it is valid. The domain is written without `https://` or a
   path (for example `download.example.com`): clean up the user's answer if needed.
5. **Copy the logo** into `site/public/`, keeping its extension (for example `site/public/logo.png`), and put that
   file name in `__LOGO_FILE__`. It also serves as the favicon.
6. **Derive the theme from the logo**: look at the logo image, pick a main color and an accent color, and replace the
   four variables of the `:root` block of `site/public/style.css` (`--color-primary`, `--color-accent`, `--color-bg`,
   `--color-text`). Choose a light or dark background depending on the logo and check a contrast of at least 4.5:1
   between `--color-text` and `--color-bg`.
7. **Adapt the installation instructions** of `site/public/index.html` to the project (file name, specifics) without
   removing the explanations about Windows SmartScreen, Android's unknown sources and running a file on Linux.
8. **Explain the next steps to the user**, without running them:
   - test locally: `cd site` then `<pm-exec> wrangler dev`
   - deploy, once it is ready: `<pm-exec> wrangler deploy`
   - optional, to raise the GitHub API rate limit: `<pm-exec> wrangler secret put GITHUB_TOKEN`
   - the domain must be managed by their Cloudflare account.
9. **Remind the user**, if the project is adults-only, to read the terms of use of GitHub (which hosts the Releases)
   and of Cloudflare (which serves the site) before publishing.

## Token table

| Token | Replace with |
| - | - |
| `__OWNER__` | Owner of the GitHub repository (`src/config.js`, `public/site.json`) |
| `__REPO__` | Name of the GitHub repository (`src/config.js`, `public/site.json`) |
| `__DOMAIN__` | Domain name given by the user (`wrangler.jsonc`) |
| `__WORKER_NAME__` | Repository name in lowercase, spaces replaced by hyphens, followed by `-portal` (`wrangler.jsonc`) |
| `__LOGO_FILE__` | File name of the logo copied into `site/public/` (`index.html`, `site.json`) |
| `__PROJECT_TITLE__` | Displayed project name (`index.html`, `site.json`) |
| `__DESCRIPTION__` | Short project description, in English (`site.json`) |
| `__ADULT_ONLY__` | `true` for an 18+ project, otherwise `false`, without quotes (`site.json`) |

## What the generated portal does

- The Worker exposes `/api/releases` (latest stable release and earlier ones, 5-minute cache) and permanent links
  `/download/windows`, `/download/android`, `/download/linux`.
- The page offers a button for the detected system, the list of platforms, the release notes, the installation
  instructions, the SHA-256 checksums and the older versions.
- For an 18+ project, an "18+" badge and the notice "This software is for adults only." are displayed.
- The whole site is in English only (page text, dates, file sizes): never translate or localize it.
