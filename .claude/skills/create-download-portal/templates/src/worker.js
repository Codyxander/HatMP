import { OWNER, REPO } from "./config.js";
import { PLATFORMS, parseChecksum, pickStable } from "./github.js";

export const CACHE_SECONDS = 300;

function jsonResponse(body, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": cacheControl },
  });
}

// Returns {latest, previous}, or null when GitHub is unreachable. Only a success is cached.
async function loadReleases(env, { fetchFn, cache, owner, repo }) {
  const githubUrl = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=10`;
  const key = new Request(githubUrl);

  const hit = await cache.match(key);
  if (hit) return hit.json();

  const headers = {
    "user-agent": "download-portal",
    accept: "application/vnd.github+json",
  };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;

  let data;
  try {
    const res = await fetchFn(githubUrl, { headers });
    if (!res.ok) return null;
    data = pickStable(await res.json());
  } catch {
    return null;
  }

  await resolveChecksums(data.latest, fetchFn);
  await cache.put(
    key,
    new Response(JSON.stringify(data), {
      headers: {
        "content-type": "application/json",
        "cache-control": `public, max-age=${CACHE_SECONDS}`,
      },
    }),
  );
  return data;
}

// Reads the .sha256 files of the latest release (older ones only keep GitHub's "digest").
async function resolveChecksums(release, fetchFn) {
  if (!release) return;
  await Promise.all(
    release.assets
      .filter((a) => a.checksumUrl && !a.sha256)
      .map(async (asset) => {
        try {
          const res = await fetchFn(asset.checksumUrl);
          if (res.ok) asset.sha256 = parseChecksum(await res.text());
        } catch {
          // l'empreinte reste null
        }
      }),
  );
}

export async function handleRequest(request, env, deps = {}) {
  const url = new URL(request.url);
  const isApi = url.pathname === "/api/releases";
  const download = /^\/download\/([^/]+)$/.exec(url.pathname);

  if (request.method !== "GET" || (!isApi && !download)) {
    return env.ASSETS.fetch(request);
  }

  const ctx = {
    fetchFn: deps.fetchFn ?? fetch,
    cache: deps.cache ?? caches.default,
    ...(deps.repo ?? { owner: OWNER, repo: REPO }),
  };

  if (download && !PLATFORMS.includes(download[1])) {
    return jsonResponse({ error: "not_found" }, 404);
  }

  const data = await loadReleases(env, ctx);
  if (!data) return jsonResponse({ error: "github_unavailable" }, 502);

  if (isApi) return jsonResponse(data, 200, `public, max-age=${CACHE_SECONDS}`);

  const asset = data.latest?.assets.find((a) => a.platform === download[1]);
  if (!asset) return jsonResponse({ error: "not_found" }, 404);
  return new Response(null, { status: 302, headers: { location: asset.url } });
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
