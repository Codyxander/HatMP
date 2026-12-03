import { detectVisitorPlatform, formatSize } from "./lib.js";

const LABELS = { windows: "Windows", android: "Android", linux: "Linux" };
const $ = (id) => document.getElementById(id);

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function assetLink(asset) {
  return el("a", `${asset.name} (${formatSize(asset.size)})`, { href: asset.url });
}

function showFallback(site) {
  const link = el("a", "releases page on GitHub", {
    href: `https://github.com/${site.repo}/releases`,
  });
  const box = $("fallback");
  box.textContent = "Downloads are not available right now. See the ";
  box.append(link, ".");
  box.hidden = false;
  $("download-main").replaceChildren();
}

function renderMain(latest) {
  const platform = detectVisitorPlatform(navigator.userAgent);
  const main = $("download-main");
  main.replaceChildren();
  const asset = platform && latest.assets.find((a) => a.platform === platform);
  if (asset) {
    const button = el("a", `Download for ${LABELS[platform]}`, { href: asset.url, class: "button" });
    button.append(el("span", `Version ${latest.tag} · ${formatSize(asset.size)}`, { class: "button-detail" }));
    main.append(button);
  } else if (platform) {
    main.append(el("p", `No ${LABELS[platform]} version is available right now.`));
  } else {
    main.append(el("p", "Choose your platform below."));
  }
}

function renderPlatforms(latest) {
  const list = $("platform-list");
  for (const platform of Object.keys(LABELS)) {
    const item = el("li", null);
    item.append(el("strong", `${LABELS[platform]}: `));
    const assets = latest.assets.filter((a) => a.platform === platform);
    if (assets.length === 0) {
      item.classList.add("unavailable");
      item.append("unavailable");
    } else {
      assets.forEach((asset, i) => {
        if (i > 0) item.append(" · ");
        item.append(assetLink(asset));
      });
    }
    list.append(item);
  }
}

function renderChecksums(latest) {
  const list = $("checksums");
  const withHash = latest.assets.filter((a) => a.sha256);
  if (withHash.length === 0) {
    list.append(el("li", "No checksum is published for this version."));
    return;
  }
  for (const asset of withHash) {
    const item = el("li", `${asset.name}: `);
    item.append(el("code", asset.sha256));
    list.append(item);
  }
}

function renderHistory(previous) {
  const box = $("history");
  if (previous.length === 0) {
    box.append(el("p", "No older versions."));
    return;
  }
  for (const release of previous) {
    const details = el("details", null);
    const date = release.date ? new Date(release.date).toLocaleDateString("en-US") : "";
    details.append(el("summary", `${release.tag} ${date}`.trim()));
    const list = el("ul", null);
    for (const asset of release.assets) {
      const item = el("li", null);
      item.append(assetLink(asset));
      list.append(item);
    }
    details.append(list);
    box.append(details);
  }
}

async function main() {
  const site = await (await fetch("/site.json")).json();
  document.title = site.title;
  $("title").textContent = site.title;
  $("description").textContent = site.description;
  const logoUrl = new URL(site.logo, location.origin);
  if (logoUrl.origin === location.origin) $("logo").src = logoUrl.pathname;
  if (site.adultOnly) {
    $("adult-badge").hidden = false;
    $("adult-notice").hidden = false;
  }

  let data;
  try {
    const res = await fetch("/api/releases");
    if (!res.ok) throw new Error("GitHub indisponible");
    data = await res.json();
  } catch {
    showFallback(site);
    return;
  }
  if (!data.latest) {
    showFallback(site);
    return;
  }

  renderMain(data.latest);
  renderPlatforms(data.latest);
  $("notes").textContent = data.latest.notes || "No release notes for this version.";
  renderChecksums(data.latest);
  renderHistory(data.previous);
}

main().catch((error) => {
  console.error(error);
  const box = $("fallback");
  box.textContent = "Downloads are not available right now.";
  box.hidden = false;
});
