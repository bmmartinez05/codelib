function extractFromInitialData(node, out = [], seen = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) extractFromInitialData(item, out, seen);
    return out;
  }
  const renderer = node.playlistVideoRenderer;
  if (renderer?.videoId && !seen.has(renderer.videoId)) {
    const title = renderer.title?.runs?.map((r) => r.text).join("") || renderer.title?.simpleText || "";
    if (renderer.isPlayable !== false && title && !/^\[(private|deleted)/i.test(title)) {
      seen.add(renderer.videoId);
      out.push({ videoId: renderer.videoId, title, description: "", date: "" });
    }
  }
  for (const key of Object.keys(node)) {
    if (key !== "playlistVideoRenderer") extractFromInitialData(node[key], out, seen);
  }
  return out;
}

function decodeXml(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractFromRss(xml) {
  const videos = [];
  for (const entry of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = entry[1];
    const idMatch = block.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    if (!idMatch || !titleMatch) continue;
    const descMatch = block.match(/<media:description>([\s\S]*?)<\/media:description>/);
    const pubMatch = block.match(/<published>(\d{4}-\d{2}-\d{2})/);
    videos.push({
      videoId: idMatch[1],
      title: decodeXml(titleMatch[1].trim()),
      description: descMatch ? decodeXml(descMatch[1].trim()) : "",
      date: pubMatch ? pubMatch[1] : "",
    });
  }
  return videos;
}

export default async function handler(req, res) {
  const listId = String(req.query?.list || "").trim();
  if (!/^[\w-]{10,}$/.test(listId)) {
    return res.status(400).json({ error: "ID de lista de reproducción no válido." });
  }

  // 1. Leer la playlist completa saltando el consentimiento de cookies de la UE
  try {
    const response = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        Cookie: "SOCS=CAI; CONSENT=YES+cb",
      },
    });
    if (response.ok) {
      const html = await response.text();
      const match =
        html.match(/var ytInitialData\s*=\s*(\{.+?\})\s*;\s*<\/script>/s) ||
        html.match(/window\["ytInitialData"\]\s*=\s*(\{.+?\})\s*;/s);
      if (match) {
        const videos = extractFromInitialData(JSON.parse(match[1]));
        if (videos.length > 0) return res.status(200).json({ videos });
      }
    }
  } catch {
    /* pasar al respaldo RSS */
  }

  // 2. Respaldo: feed XML oficial de la playlist (nunca muestra pantalla de cookies)
  try {
    const rssRes = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(listId)}`);
    if (rssRes.ok) {
      const videos = extractFromRss(await rssRes.text());
      if (videos.length > 0) return res.status(200).json({ videos });
    }
  } catch {
    /* error de conexión */
  }

  return res.status(502).json({ error: "No se pudieron obtener los vídeos de la lista." });
}