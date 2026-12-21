/**
 * Cotton Store · API en Cloudflare
 * - Catálogo: D1 (tabla catalog_chunks)
 * - Fotos: KV (namespace cotton-store-media)
 * - Escritura: solo con un token de GitHub con permiso de escritura en el repo
 */
const REPO = "Cyt3rTo0ls/cotton-store";
const CHUNK = 48000;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization,Content-Type",
  "Access-Control-Max-Age": "86400"
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra }
  });
}

async function authorized(request) {
  const h = request.headers.get("Authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "cotton-store-panel",
        "X-GitHub-Api-Version": "2022-11-28"
      }
    });
    if (!res.ok) return false;
    const repo = await res.json();
    return !!(repo && repo.permissions && (repo.permissions.push || repo.permissions.admin));
  } catch {
    return false;
  }
}

function bytesToB64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function readCatalog(env) {
  const { results } = await env.DB.prepare(
    "SELECT chunk FROM catalog_chunks WHERE id = 'main' ORDER BY seq"
  ).all();
  if (!results || !results.length) return null;
  const b64 = results.map((r) => r.chunk).join("");
  const bytes = b64ToBytes(b64);
  return new TextDecoder().decode(bytes);
}

async function writeCatalog(env, text) {
  const b64 = bytesToB64(new TextEncoder().encode(text));
  const chunks = [];
  for (let i = 0; i < b64.length; i += CHUNK) chunks.push(b64.slice(i, i + CHUNK));
  const now = new Date().toISOString();
  const stmts = [
    env.DB.prepare("DELETE FROM catalog_chunks WHERE id = 'main'"),
    ...chunks.map((chunk, seq) =>
      env.DB.prepare(
        "INSERT INTO catalog_chunks (id, seq, chunk, updated_at) VALUES ('main', ?, ?, ?)"
      ).bind(seq, chunk, now)
    )
  ];
  await env.DB.batch(stmts);
}

function contentType(path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  if (ext === "webp") return "image/webp";
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "svg") return "image/svg+xml";
  return "application/octet-stream";
}

async function serveMedia(request, env, ctx, path) {
  if (!path) return json({ message: "Falta el archivo." }, 400);
  if (path.includes("..")) return json({ message: "Ruta no válida." }, 400);
  const url = new URL(request.url);
  const cacheKey = new Request(url.toString(), { method: "GET" });
  const cache = caches.default;
  let res = await cache.match(cacheKey);
  if (res) {
    const out = new Response(res.body, res);
    out.headers.set("Access-Control-Allow-Origin", "*");
    return out;
  }
  const { value, metadata } = await env.IMAGES.getWithMetadata(path, { type: "arrayBuffer" });
  if (!value) return json({ message: "Archivo no encontrado." }, 404);
  res = new Response(value, {
    status: 200,
    headers: {
      "Content-Type": (metadata && metadata.contentType) || contentType(path),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*"
    }
  });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      if (path === "/" || path === "") {
        return json({ service: "cotton-store", ok: true });
      }

      if (path === "/api/catalog" && request.method === "GET") {
        const text = await readCatalog(env);
        if (!text) return json({ message: "El catálogo no está publicado." }, 404);
        return new Response(text, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            ...CORS
          }
        });
      }

      if (path === "/api/catalog" && (request.method === "PUT" || request.method === "POST")) {
        if (!(await authorized(request))) {
          return json({ message: "La sesión del panel no es válida." }, 401);
        }
        const text = await request.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          return json({ message: "El catálogo no es un JSON válido." }, 400);
        }
        if (!parsed || !Array.isArray(parsed.items) || !Array.isArray(parsed.categories)) {
          return json({ message: "El catálogo está incompleto." }, 400);
        }
        if (text.length > 4 * 1024 * 1024) return json({ message: "El catálogo es demasiado grande." }, 413);
        await writeCatalog(env, text);
        return json({ ok: true, items: parsed.items.length });
      }

      if (path.startsWith("/api/media/") && request.method === "POST") {
        if (!(await authorized(request))) {
          return json({ message: "La sesión del panel no es válida." }, 401);
        }
        const key = decodeURIComponent(path.slice("/api/media/".length));
        if (!key || key.includes("..")) return json({ message: "Ruta no válida." }, 400);
        const body = await request.arrayBuffer();
        if (!body.byteLength) return json({ message: "El archivo está vacío." }, 400);
        await env.IMAGES.put(key, body, {
          metadata: { contentType: request.headers.get("Content-Type") || contentType(key) }
        });
        return json({ ok: true, url: `${url.origin}/media/${key}` });
      }

      if (path.startsWith("/media/") && (request.method === "GET" || request.method === "HEAD")) {
        const key = decodeURIComponent(path.slice("/media/".length));
        return await serveMedia(request, env, ctx, key);
      }

      return json({ message: "No encontrado." }, 404);
    } catch (err) {
      return json({ message: "Error interno del servidor.", detail: String(err && err.message || err) }, 500);
    }
  }
};
