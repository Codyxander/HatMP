// Pure logic on GitHub releases: no network request here.

export const PLATFORMS = ["windows", "android", "linux"];

const EXTENSIONS = [
  [".exe", "windows"],
  [".msi", "windows"],
  [".zip", "windows"],
  [".apk", "android"],
  [".appimage", "linux"],
  [".deb", "linux"],
  [".tar.gz", "linux"],
];

// The file name takes precedence over the extension: "app-linux.zip" is a Linux file.
export function detectPlatform(filename) {
  const name = String(filename).toLowerCase();
  if (name.includes("linux")) return "linux";
  if (name.includes("android")) return "android";
  if (/(?:^|[^a-z])win(?:dows)?(?:[^a-z]|$)/.test(name)) return "windows";
  for (const [ext, platform] of EXTENSIONS) {
    if (name.endsWith(ext)) return platform;
  }
  return null;
}

const SIDECAR = ".sha256";

export function shapeRelease(gh) {
  const raw = gh.assets ?? [];
  const sidecars = new Map();
  for (const asset of raw) {
    if (asset.name.toLowerCase().endsWith(SIDECAR)) {
      sidecars.set(asset.name.slice(0, -SIDECAR.length), asset.browser_download_url);
    }
  }

  const assets = [];
  for (const asset of raw) {
    if (asset.name.toLowerCase().endsWith(SIDECAR)) continue;
    const platform = detectPlatform(asset.name);
    if (!platform) continue;
    const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? "");
    assets.push({
      name: asset.name,
      platform,
      size: asset.size,
      url: asset.browser_download_url,
      sha256: digest ? digest[1] : null,
      checksumUrl: sidecars.get(asset.name) ?? null,
    });
  }

  return {
    tag: gh.tag_name,
    name: gh.name || gh.tag_name,
    date: gh.published_at,
    notes: gh.body ?? "",
    url: gh.html_url,
    assets,
  };
}

export function pickStable(list) {
  const stable = list.filter((r) => !r.draft && !r.prerelease).map(shapeRelease);
  return { latest: stable[0] ?? null, previous: stable.slice(1) };
}

export function parseChecksum(text) {
  const first = String(text).trim().split(/\s+/)[0] ?? "";
  return /^[0-9a-f]{64}$/i.test(first) ? first : null;
}
