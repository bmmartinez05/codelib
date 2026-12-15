import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Code2,
  DatabaseBackup,
  Download,
  Film,
  FolderGit2,
  Layers,
  Link2,
  ListVideo,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

/* ========================================================================== */
/* Utilidades generales                                                       */
/* ========================================================================== */

const API_KEY_STORAGE = "codelib-youtube-api-key";
const MAX_CODE_CHARS = 200_000;           // tope por archivo
const STORAGE_WARNING_KB = 2500;          // aviso si una importación pesa demasiado

// Los 3 tipos de recurso de toda la web
const RESOURCE_TYPES = [
  {
    id: "completo",
    label: "Completo: Vídeo + Código",
    short: "Vídeo + Código",
    hint: "Vídeo de YouTube con su código de GitHub (y Google Colab si es un notebook).",
    icon: Layers,
    badge: "bg-[#726CA8]/15 text-[#4F4A85]",
  },
  {
    id: "solo_video",
    label: "Solo vídeo",
    short: "Solo vídeo",
    hint: "Vídeo de YouTube sin código asociado (p. ej. un curso de terminal).",
    icon: Film,
    badge: "bg-[#5782A6]/15 text-[#3F6382]",
  },
  {
    id: "solo_codigo",
    label: "Solo código",
    short: "Solo código",
    hint: "Archivos de código de un repositorio de GitHub, sin vídeo.",
    icon: Code2,
    badge: "bg-[#C64863]/10 text-[#AD3B54]",
  },
];
const TYPE_BY_ID = Object.fromEntries(RESOURCE_TYPES.map((t) => [t.id, t]));

function getYouTubeId(resource) {
  const urls = [resource.youtube_url, resource.video_embed_url].filter(Boolean);
  for (const url of urls) {
    const id = extractVideoId(url);
    if (id) return id;
  }
  return null;
}

function extractVideoId(url) {
  const match = String(url || "").match(/(?:[?&]v=|embed\/|youtu\.be\/|shorts\/|live\/)([\w-]{11})/);
  return match ? match[1] : null;
}

function extractPlaylistId(url) {
  const match = String(url || "").match(/[?&]list=([\w-]+)/);
  if (match) return match[1];
  return /^(PL|UU|OL|FL|LL|RD)[\w-]{10,}$/.test(String(url).trim()) ? String(url).trim() : null;
}

const hasText = (value) => Boolean(String(value || "").trim());

// ¿Qué tipo es un recurso? Se deduce de sus campos al abrirlo para editar
function detectResourceType(resource) {
  const hasVideo = Boolean(getYouTubeId(resource));
  const hasCode =
    hasText(resource.code_content) ||
    hasText(resource.github_url) ||
    hasText(resource.colab_url) ||
    hasText(resource.source_code_url);
  if (hasVideo && hasCode) return "completo";
  if (hasVideo) return "solo_video";
  if (hasCode) return "solo_codigo";
  return "completo";
}

function slugify(text, max = 16) {
  return (
    String(text || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max)
      .replace(/-+$/g, "") || "curso"
  );
}

function splitTags(text) {
  return [...new Set(String(text || "").split(",").map((s) => s.trim()).filter(Boolean))];
}

// Etiqueta de lenguaje según la extensión del archivo
const EXTENSION_TAGS = {
  ipynb: "Python", py: "Python", js: "JavaScript", mjs: "JavaScript", jsx: "JavaScript", ts: "TypeScript",
  tsx: "TypeScript", html: "HTML", css: "CSS", sql: "SQL", sh: "Bash", bash: "Bash", c: "C", h: "C",
  cpp: "C++", cc: "C++", hpp: "C++", cs: "C#", java: "Java", kt: "Kotlin", kts: "Kotlin", scala: "Scala",
  go: "Go", rs: "Rust", rb: "Ruby", php: "PHP", swift: "Swift", dart: "Dart", lua: "Lua", pl: "Perl",
  r: "R", jl: "Julia", hs: "Haskell", ex: "Elixir", exs: "Elixir", erl: "Elang", clj: "Clojure",
  fs: "F#", vb: "Visual Basic", m: "Objective-C", zig: "Zig", nim: "Nim", cr: "Crystal", v: "V",
  groovy: "Groovy", ps1: "PowerShell", asm: "Ensamblador", f90: "Fortran", cob: "COBOL", pas: "Pascal",
  ml: "OCaml", elm: "Elm", coffee: "CoffeeScript", sol: "Solidity",
};

function extensionOf(path) {
  const name = String(path || "").split("/").pop();
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}

// Etiquetas de un recurso con código: las base + lenguaje (+ Jupyter en notebooks)
function tagsForFile(baseTags, path) {
  const tags = [...baseTags];
  const ext = extensionOf(path);
  const language = EXTENSION_TAGS[ext];
  if (language && !tags.includes(language)) tags.push(language);
  if (ext === "ipynb" && !tags.includes("Jupyter")) tags.push("Jupyter");
  return tags;
}

// "Kotlin/hello_world.kt" -> "Kotlin / hello world"
function titleFromPath(path) {
  const parts = String(path).split("/");
  const stem = parts.pop().replace(/\.[^.]+$/, "");
  const pretty = (text) => text.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return [...parts.map(pretty), pretty(stem)].filter(Boolean).join(" / ");
}

function loadApiKey() {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function saveApiKey(key) {
  try {
    if (key) window.localStorage.setItem(API_KEY_STORAGE, key);
    else window.localStorage.removeItem(API_KEY_STORAGE);
  } catch {
    /* sin persistencia */
  }
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Ejecuta `fn` sobre `items` con un máximo de `limit` peticiones a la vez
async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function fetchJson(url, errorPrefix) {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error(`${errorPrefix}: no se pudo conectar (¿sin conexión o bloqueado por el navegador?).`);
  }
  if (!response.ok) throw Object.assign(new Error(`${errorPrefix}: HTTP ${response.status}`), { response });
  return response.json();
}

async function fetchTextWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return "";
    const text = await response.text();
    if (text.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed?.contents === "string") return parsed.contents;
      } catch {
        /* respuesta en texto plano */
      }
    }
    return text;
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/* ========================================================================== */
/* Importador: YouTube                                                        */
/* ========================================================================== */

// Recorre el JSON de ytInitialData buscando los vídeos de la lista
function collectPlaylistVideos(node, out = [], seen = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) collectPlaylistVideos(item, out, seen);
    return out;
  }
  const renderer = node.playlistVideoRenderer;
  if (renderer?.videoId && !seen.has(renderer.videoId)) {
    const title =
      renderer.title?.runs?.map((r) => r.text).join("") || renderer.title?.simpleText || "";
    // Los vídeos eliminados o privados no traen duración
    if (renderer.isPlayable !== false && title && !/^\[(private|deleted)/i.test(title)) {
      seen.add(renderer.videoId);
      out.push({ videoId: renderer.videoId, title });
    }
  }
  for (const key of Object.keys(node)) {
    if (key !== "playlistVideoRenderer") collectPlaylistVideos(node[key], out, seen);
  }
  return out;
}

async function fetchPlaylistViaProxy(listId, max, onStatus) {
  onStatus("Leyendo la lista de reproducción de YouTube…");

  // 1. En Vercel: endpoint propio en el mismo dominio (sin bloqueos CORS ni de navegador)
  try {
    const res = await fetch(`/api/playlist?list=${encodeURIComponent(listId)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.videos) && data.videos.length > 0) {
        return data.videos.slice(0, max);
      }
    }
  } catch {
    /* en desarrollo local (vite) continúa al respaldo RSS */
  }

  // 2. Respaldo: feed RSS oficial de YouTube (no activa el muro de cookies europeo)
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(listId)}`;
  const proxies = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(rssUrl)}`,
  ];

  for (const proxyUrl of proxies) {
    const xml = await fetchTextWithTimeout(proxyUrl, 8000);
    if (xml && xml.includes("<yt:videoId>")) {
      const videos = [];
      for (const entry of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
        const block = entry[1];
        const idMatch = block.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
        const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
        if (!idMatch || !titleMatch) continue;
        const descMatch = block.match(/<media:description>([\s\S]*?)<\/media:description>/);
        const pubMatch = block.match(/<published>(\d{4}-\d{2}-\d{2})/);
        videos.push({
          videoId: idMatch[1],
          title: titleMatch[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim(),
          description: descMatch ? descMatch[1].replace(/&amp;/g, "&").trim() : "",
          date: pubMatch ? pubMatch[1] : "",
        });
      }
      if (videos.length > 0) return videos.slice(0, max);
    }
  }

  throw new Error(
    "No se pudo leer la lista desde el navegador. Si estás en local, prueba en la web publicada o usa la opción «Enlaces sueltos»."
  );
}

async function fetchPlaylistViaApi(listId, apiKey, max, onStatus) {
  const videos = [];
  let pageToken = "";
  do {
    onStatus(`Consultando la API de YouTube (${videos.length} vídeos)…`);
    const params = new URLSearchParams({
      part: "snippet,contentDetails",
      maxResults: "50",
      playlistId: listId,
      key: apiKey,
    });
    if (pageToken) params.set("pageToken", pageToken);
    let data;
    try {
      data = await fetchJson(
        `https://www.googleapis.com/youtube/v3/playlistItems?${params}`,
        "Error de la API de YouTube"
      );
    } catch (error) {
      const detail = await error.response?.json().catch(() => null);
      const reason = detail?.error?.message;
      throw new Error(reason ? `API de YouTube: ${reason}` : error.message);
    }
    for (const item of data.items || []) {
      const title = item.snippet?.title || "";
      if (!title || title === "Private video" || title === "Deleted video") continue;
      videos.push({
        videoId: item.contentDetails?.videoId || item.snippet?.resourceId?.videoId,
        title,
        description: item.snippet?.description || "",
        date: (item.contentDetails?.videoPublishedAt || "").slice(0, 10),
      });
      if (videos.length >= max) break;
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken && videos.length < max);
  return videos.filter((v) => v.videoId);
}

async function fetchTitlesWithNoembed(ids, onStatus) {
  let done = 0;
  const results = await mapPool(ids, 4, async (videoId) => {
    try {
      const data = await fetchJson(
        `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
        "noembed"
      );
      return { videoId, title: data.error ? "" : data.title || "", author: data.author_name || "" };
    } catch {
      return { videoId, title: "", author: "" };
    } finally {
      done += 1;
      onStatus(`Obteniendo títulos de los vídeos (${done}/${ids.length})…`);
    }
  });
  return results.map((r) => ({ ...r, title: r.title || `Vídeo ${r.videoId}` }));
}

/* ========================================================================== */
/* Importador: GitHub y emparejamiento vídeo <-> archivo                      */
/* ========================================================================== */

// "Completo (Vídeo + Código)": archivos que acompañan a un vídeo
const CODE_EXTENSIONS = [".ipynb", ".py", ".js"];
// "Solo código": cualquier archivo de código de un repositorio (p. ej. uno por lenguaje)
const ALL_CODE_EXTENSIONS = [
  ".ipynb", ".py", ".js", ".mjs", ".ts", ".jsx", ".tsx", ".html", ".css", ".sql", ".sh", ".bash",
  ".c", ".h", ".cpp", ".cc", ".hpp", ".cs", ".java", ".kt", ".kts", ".scala", ".go", ".rs", ".rb",
  ".php", ".swift", ".dart", ".lua", ".pl", ".r", ".jl", ".hs", ".ex", ".exs", ".erl", ".clj",
  ".fs", ".vb", ".m", ".zig", ".nim", ".cr", ".v", ".groovy", ".ps1", ".asm", ".f90", ".cob",
  ".pas", ".ml", ".elm", ".coffee", ".sol",
];
const IGNORED_DIRS = new Set([
  ".ipynb_checkpoints", "__pycache__", ".github", "venv", ".venv", "env",
  "site-packages", "dist-packages", "node_modules", "build", "dist",
]);
const IGNORED_FILES = new Set(["__init__.py", "setup.py", "conftest.py"]);

function parseRepoUrl(input) {
  const text = String(input || "").trim();
  const github = text.match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i);
  if (github) return { owner: github[1], repo: github[2] };
  const colab = text.match(/colab\.research\.google\.com\/github\/([\w.-]+)\/([\w.-]+)/i);
  if (colab) return { owner: colab[1], repo: colab[2] };
  const short = text.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (short) return { owner: short[1], repo: short[2] };
  return null;
}

// Admite tanto enlace directo a un archivo (/blob/rama/archivo.py) como raíz del repositorio
function parseGithubTarget(input) {
  const text = String(input || "").trim();
  if (!text) return null;

  const filePatterns = [
    /github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/([^/]+)\/(.+?)(?:[?#]|$)/i,
    /raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([^/]+)\/(.+?)(?:[?#]|$)/i,
    /colab\.research\.google\.com\/github\/([\w.-]+)\/([\w.-]+)\/blob\/([^/]+)\/(.+?)(?:[?#]|$)/i,
  ];
  for (const regex of filePatterns) {
    const match = text.match(regex);
    if (match) {
      let path = match[4];
      try {
        path = decodeURIComponent(path);
      } catch {
        /* mantener ruta original */
      }
      return { kind: "file", owner: match[1], repo: match[2], branch: match[3], path };
    }
  }

  const repoOnly = parseRepoUrl(text);
  if (repoOnly) return { kind: "repo", ...repoOnly };
  return null;
}

function filterCodeFiles(paths, extensions = CODE_EXTENSIONS) {
  const venvRoots = paths
    .filter((p) => p.endsWith("pyvenv.cfg") && p.includes("/"))
    .map((p) => p.slice(0, p.lastIndexOf("/") + 1));
  return paths
    .filter((p) => {
      const lower = p.toLowerCase();
      if (!extensions.some((ext) => lower.endsWith(ext))) return false;
      if (lower.endsWith(".min.js") || lower.endsWith(".d.ts")) return false;
      const parts = p.split("/");
      if (parts.slice(0, -1).some((part) => IGNORED_DIRS.has(part.toLowerCase()))) return false;
      if (parts.slice(0, -1).some((part) => part.toLowerCase().startsWith("python3"))) return false;
      if (venvRoots.some((root) => p.startsWith(root))) return false;
      return !IGNORED_FILES.has(parts[parts.length - 1].toLowerCase());
    })
    .sort((a, b) => a.localeCompare(b));
}

async function fetchRepoFiles(owner, repo, onStatus, extensions = CODE_EXTENSIONS) {
  onStatus(`Listando los archivos de ${owner}/${repo} en GitHub…`);
  const tryBranch = async (branch) => {
    const url = `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
    let response;
    try {
      response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    } catch {
      throw new Error("No se pudo conectar con GitHub.");
    }
    if ((response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      const when = reset ? new Date(reset).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "más tarde";
      throw new Error(`Se ha agotado el límite de la API de GitHub (60 peticiones/hora). Vuelve a intentarlo a las ${when}.`);
    }
    if (!response.ok) return null;
    return { branch, data: await response.json() };
  };

  let result = (await tryBranch("main")) || (await tryBranch("master"));
  if (!result) {
    const info = await fetch(`https://api.github.com/repos/${owner}/${repo}`).catch(() => null);
    if (info?.status === 404) throw new Error(`No existe el repositorio ${owner}/${repo} o no es público.`);
    const defaultBranch = info?.ok ? (await info.json()).default_branch : null;
    if (defaultBranch) result = await tryBranch(defaultBranch);
  }
  if (!result) throw new Error(`No se pudo leer el repositorio ${owner}/${repo}.`);

  const allPaths = (result.data.tree || []).filter((i) => i.type === "blob").map((i) => i.path);
  return { branch: result.branch, files: filterCodeFiles(allPaths, extensions), truncated: Boolean(result.data.truncated) };
}

function rawUrl(owner, repo, branch, path) {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

function blobPath(branch, path) {
  return `${encodeURIComponent(branch)}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

// Los notebooks se guardan sin salidas (imágenes en base64) para no sobrecargar el almacenamiento
function cleanNotebook(text) {
  try {
    const nb = JSON.parse(text);
    for (const cell of nb.cells || []) {
      if (cell.cell_type === "code") {
        cell.outputs = [];
        cell.execution_count = null;
      }
    }
    return JSON.stringify(nb, null, 1);
  } catch {
    return text;
  }
}

async function downloadCode(owner, repo, branch, path) {
  const response = await fetch(rawUrl(owner, repo, branch, path));
  if (!response.ok) throw new Error(`No se pudo descargar ${path} (HTTP ${response.status})`);
  let text = await response.text();
  if (path.toLowerCase().endsWith(".ipynb")) text = cleanNotebook(text);
  if (text.length > MAX_CODE_CHARS) text = `${text.slice(0, MAX_CODE_CHARS)}\n\n# [... contenido truncado por tamaño ...]`;
  return text;
}

// --- Emparejamiento por palabras clave y numeración (misma lógica que etl.py) ---

const STOPWORDS = new Set(
  `a an and are as at be by can do for from how i in into is it its my of on or the this to use using what when why
  with you your will we our all about get make new vs way python tutorial tutorials video youtube code coding part ep
  episode full guide beginner beginners easy simple minute minutes ipynb py main master file notebook project projects
  step explained complete build building create creating app apps system data api showcase power unlock proven boost
  ways most set send sending interactive less than lib src test script index dashboard cs50 cs50p harvard edx khan
  academy freecodecamp coursera course lecture week lesson chapter module unit clase semana tema parte curso de la el
  los las del en con para por un una y como que`.split(/\s+/)
);
const SERIES_WORDS = "lecture|week|part|chapter|lesson|module|unit|clase|semana|parte|tema|cap[ií]tulo|lecci[oó]n";
const SERIES_TITLE_RE = new RegExp(`\\b(?:${SERIES_WORDS})\\s*#?\\s*(\\d{1,3})\\b`, "gi");
const SERIES_PATH_RE = new RegExp(`(?:${SERIES_WORDS})[\\s_\\-()]*0*(\\d{1,3})(?!\\d)`, "gi");
const PREFERRED_STEMS = new Set(["main", "app", "index", "script", "dashboard"]);

function tokenize(text) {
  const words = String(text)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z]+/g) || [];
  const tokens = new Set();
  for (let w of words) {
    if (w.length < 2 || STOPWORDS.has(w)) continue;
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    tokens.add(w);
  }
  return tokens;
}

const compact = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, "");

function hits(token, tokens, compactText) {
  if (tokens.has(token)) return true;
  if (token.length >= 3 && compactText.includes(token)) return true;
  return token.length >= 6 && compactText.includes(token.slice(0, -3));
}

function pathParts(path) {
  const parts = path.split("/");
  const stem = parts[parts.length - 1].replace(/\.[^.]+$/, "");
  if (parts.length === 1) return ["", stem];
  return [parts[0], [...parts.slice(1, -1), stem].join(" ")];
}

function seriesNumbers(text, regex) {
  return new Set([...String(text).matchAll(regex)].map((m) => Number(m[1])));
}

function matchStrength(title, path) {
  const [project, near] = pathParts(path);
  const nearTokens = tokenize(near);
  const projectTokens = tokenize(project);
  const nearCompact = compact(near);
  const projectCompact = compact(project);
  let score = 0;
  for (const token of tokenize(title)) {
    if (hits(token, nearTokens, nearCompact)) score += 1;
    else if (hits(token, projectTokens, projectCompact)) score += 0.7;
  }
  const titleNums = seriesNumbers(title, SERIES_TITLE_RE);
  const pathNums = seriesNumbers(path, SERIES_PATH_RE);
  if ([...titleNums].some((n) => pathNums.has(n))) score += 1;
  return score;
}

function matchScore(title, path) {
  const strength = matchStrength(title, path);
  if (strength === 0) return 0;
  const stem = path.split("/").pop().replace(/\.[^.]+$/, "").toLowerCase();
  let score = strength;
  if (path.toLowerCase().endsWith(".ipynb")) score += 0.1;
  if (PREFERRED_STEMS.has(stem)) score += 0.05;
  if (stem.startsWith("test_")) score -= 0.05;
  return score;
}

// Devuelve, por vídeo, { path, kind } con kind: "coincidencia" | "aproximado" | "sin código"
function matchVideosToFiles(videos, files) {
  const used = new Set();
  return videos.map((video) => {
    if (files.length === 0) return { path: "", kind: "sin código" };
    let best = "";
    let bestScore = 0;
    for (const file of files) {
      let score = matchScore(video.title, file);
      if (score && used.has(file)) score -= 0.2;
      if (score > bestScore || (score === bestScore && score > 0 && file < best)) {
        best = file;
        bestScore = score;
      }
    }
    if (!best || bestScore <= 0) return { path: "", kind: "sin código" };
    used.add(best);
    return { path: best, kind: matchStrength(video.title, best) >= 1 ? "coincidencia" : "aproximado" };
  });
}

/* ========================================================================== */
/* Componente principal                                                       */
/* ========================================================================== */

const TABS = [
  { id: "cursos", label: "Cursos y clases", icon: Layers },
  { id: "url", label: "Importar curso desde URL", icon: Link2 },
  { id: "json", label: "Copia de seguridad (JSON)", icon: DatabaseBackup },
];

export default function AdminPanel({
  catalog = [],
  originalIds = new Set(),
  editedResources = [],
  editing = null,
  onUpdate,
  onCancelEdit,
  onDelete,
  onRestore,
  onImportCatalog,
  onRestoreCatalog,
  onRenameCollection,
  onDeleteCollection,
}) {
  const [activeTab, setActiveTab] = useState("cursos");
  // Recurso abierto en el modal de edición. Si llega desde "Editar este recurso"
  // de TutorialDetail (`editing`), el modal se abre directamente.
  const [modalRecord, setModalRecord] = useState(editing);
  const openedFromDetail = Boolean(editing) && modalRecord?.id === editing?.id;

  const editedIds = useMemo(() => new Set(editedResources.map((r) => r.id)), [editedResources]);

  const collections = useMemo(() => {
    const map = new Map();
    for (const r of catalog) {
      const name = r.dc_relation_isPartOf || "Sin colección";
      if (!map.has(name)) map.set(name, { name, items: [] });
      map.get(name).items.push(r);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [catalog]);

  const closeModal = () => {
    if (openedFromDetail) onCancelEdit?.();      // vuelve al tutorial desde el que se entró
    setModalRecord(null);
  };

  const saveModal = (record) => {
    // Desde el detalle se vuelve al tutorial actualizado; desde el panel se sigue aquí
    onUpdate(record, { stayInPanel: !openedFromDetail });
    setModalRecord(null);
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Panel de administración</h1>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-[#D9BAD2]/60" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors ${
                active
                  ? "rounded-t-lg border-[#726CA8] bg-[#E4CDDD]/70 font-medium text-[#46416E]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </nav>

      {/* Las pestañas se ocultan en lugar de desmontarse: así no se pierde lo que
          estuvieras escribiendo al consultar otra pestaña */}
      <div hidden={activeTab !== "cursos"}>
        <CoursesTab
          collections={collections}
          originalIds={originalIds}
          editedIds={editedIds}
          onEdit={setModalRecord}
          onDelete={onDelete}
          onRestore={onRestore}
          onRename={onRenameCollection}
          onDeleteCollection={onDeleteCollection}
        />
      </div>
      <div hidden={activeTab !== "url"}>
        <UrlImportTab collections={collections.map((c) => c.name)} onImport={onImportCatalog} />
      </div>
      <div hidden={activeTab !== "json"}>
        <BackupTab catalog={catalog} onImport={onImportCatalog} onRestore={onRestoreCatalog} />
      </div>

      {modalRecord && (
        <EditResourceModal
          key={modalRecord.id}
          record={modalRecord}
          isOriginal={originalIds.has(modalRecord.id)}
          isEdited={editedIds.has(modalRecord.id)}
          collections={collections.map((c) => c.name)}
          onSave={saveModal}
          onClose={closeModal}
          onRestore={(id) => {
            onRestore(id);
            closeModal();
          }}
        />
      )}
    </section>
  );
}

/* ========================================================================== */
/* Pestaña 1: Cursos y Clases                                                 */
/* ========================================================================== */

function TypeBadge({ type }) {
  const t = TYPE_BY_ID[type] || TYPE_BY_ID.completo;
  const Icon = t.icon;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${t.badge}`}>
      <Icon className="h-3 w-3" />
      {t.short}
    </span>
  );
}

function CoursesTab({ collections, originalIds, editedIds, onEdit, onDelete, onRestore, onRename, onDeleteCollection }) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [renaming, setRenaming] = useState(null);
  const [draft, setDraft] = useState("");
  const [confirmCourse, setConfirmCourse] = useState(null);
  const [confirmResource, setConfirmResource] = useState(null);
  const [message, setMessage] = useState("");

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!q) return collections;
    return collections
      .map((c) =>
        c.name.toLowerCase().includes(q)
          ? c
          : { ...c, items: c.items.filter((r) => String(r.dc_title || "").toLowerCase().includes(q)) }
      )
      .filter((c) => c.items.length > 0);
  }, [collections, q]);

  const totalClasses = collections.reduce((sum, c) => sum + c.items.length, 0);

  const toggle = (name) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const startRename = (name) => {
    setRenaming(name);
    setDraft(name);
    setConfirmCourse(null);
  };

  const saveRename = () => {
    const next = draft.trim();
    if (next && next !== renaming) {
      const merging = collections.some((c) => c.name === next);
      onRename(renaming, next);
      setMessage(merging ? `«${renaming}» se ha unido a «${next}».` : `Curso renombrado a «${next}».`);
      setExpanded((prev) => {
        const set = new Set(prev);
        if (set.delete(renaming)) set.add(next);
        return set;
      });
    }
    setRenaming(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Cursos y clases</h2>
          <p className="text-sm text-slate-500">
            {collections.length} {collections.length === 1 ? "curso" : "cursos"} · {totalClasses}{" "}
            {totalClasses === 1 ? "clase" : "clases"}. Despliega un curso para editar o eliminar sus clases.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar curso o clase…"
            aria-label="Buscar curso o clase"
            className="w-full rounded-lg border border-[#D9BAD2] bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-[#726CA8] focus:ring-4 focus:ring-[#E4CDDD]"
          />
        </div>
      </div>

      {message && <SuccessBox>{message}</SuccessBox>}

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D9BAD2] bg-white px-6 py-12 text-center text-sm text-slate-500">
          {collections.length === 0 ? "El catálogo está vacío. Importa un curso desde la pestaña «Importar curso desde URL»." : "Nada coincide con la búsqueda."}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((course) => {
            const isOpen = expanded.has(course.name) || Boolean(q);
            const total = collections.find((c) => c.name === course.name)?.items.length ?? course.items.length;
            const typeCounts = course.items.reduce((acc, r) => {
              const t = detectResourceType(r);
              acc[t] = (acc[t] || 0) + 1;
              return acc;
            }, {});
            return (
              <li key={course.name} className="overflow-hidden rounded-xl border border-[#D9BAD2]/60 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  {renaming === course.name ? (
                    <form
                      className="flex min-w-0 flex-1 gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveRename();
                      }}
                    >
                      <input
                        autoFocus
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                        aria-label="Nuevo nombre del curso"
                        className="min-w-0 flex-1 rounded-lg border border-[#D9BAD2] px-3 py-1.5 text-sm outline-none focus:border-[#726CA8]"
                      />
                      <button type="submit" className="rounded-lg bg-[#726CA8] px-3 py-1.5 text-sm text-white hover:bg-[#5E5891]">
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(null)}
                        className="rounded-lg px-2 text-slate-400 hover:text-slate-700"
                        aria-label="Cancelar"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => toggle(course.name)}
                        aria-expanded={isOpen}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-slate-900">{course.name}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            {total} {total === 1 ? "clase" : "clases"}
                            {RESOURCE_TYPES.filter((t) => typeCounts[t.id]).map((t) => (
                              <span key={t.id} className={`rounded-full px-1.5 py-px text-[11px] ${t.badge}`}>
                                {typeCounts[t.id]} {t.short.toLowerCase()}
                              </span>
                            ))}
                          </span>
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startRename(course.name)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-[#E4CDDD]/40"
                        >
                          <Pencil className="h-4 w-4" />
                          Renombrar curso
                        </button>
                        {confirmCourse === course.name ? (
                          <button
                            type="button"
                            autoFocus
                            onBlur={() => setConfirmCourse(null)}
                            onClick={() => {
                              onDeleteCollection(course.name);
                              setConfirmCourse(null);
                              setMessage(`Curso «${course.name}» eliminado con sus ${total} clases.`);
                            }}
                            className="rounded-lg bg-[#C64863]/10 px-3 py-1.5 text-sm font-medium text-[#C64863] hover:bg-[#C64863]/20"
                          >
                            ¿Eliminar {total} {total === 1 ? "clase" : "clases"}?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCourse(course.name)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-[#C64863]/10 hover:text-[#C64863]"
                          >
                            <Trash2 className="h-4 w-4" />
                            Eliminar curso completo
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {isOpen && (
                  <ul className="divide-y divide-[#D9BAD2]/30 border-t border-[#D9BAD2]/40 bg-[#FAF8FA]">
                    {course.items.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 pl-12">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-slate-800">{r.dc_title || "(sin título)"}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <TypeBadge type={detectResourceType(r)} />
                            {r.code_filename && <span className="font-mono text-[11px] text-slate-400">{r.code_filename}</span>}
                            {editedIds.has(r.id) && (
                              <span className="rounded-full bg-[#E4CDDD]/70 px-1.5 py-px text-[11px] text-[#46416E]">editado</span>
                            )}
                            {!originalIds.has(r.id) && (
                              <span className="rounded-full bg-slate-100 px-1.5 py-px text-[11px] text-slate-500">añadido aquí</span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {editedIds.has(r.id) && (
                            <IconButton label={`Restaurar el original de ${r.dc_title}`} onClick={() => onRestore(r.id)}>
                              <RotateCcw className="h-4 w-4" />
                            </IconButton>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(r)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-[#46416E] hover:bg-[#E4CDDD]/50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          {confirmResource === r.id ? (
                            <button
                              type="button"
                              autoFocus
                              onBlur={() => setConfirmResource(null)}
                              onClick={() => {
                                onDelete(r.id);
                                setConfirmResource(null);
                              }}
                              className="rounded-lg bg-[#C64863]/10 px-2.5 py-1 text-sm font-medium text-[#C64863] hover:bg-[#C64863]/20"
                            >
                              ¿Eliminar?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmResource(r.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-slate-500 hover:bg-[#C64863]/10 hover:text-[#C64863]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ========================================================================== */
/* Modal: editar un recurso (3 tipos)                                         */
/* ========================================================================== */

function recordToForm(record) {
  return {
    tipo: detectResourceType(record),
    dc_title: record.dc_title || "",
    dc_creator: record.dc_creator || "",
    dc_date_issued: record.dc_date_issued || "",
    dc_description: record.dc_description || "",
    dc_relation_isPartOf: record.dc_relation_isPartOf || "",
    dc_subject: (record.dc_subject || []).join(", "),
    dc_language: record.dc_language || "es",
    youtube_url: record.youtube_url || record.video_embed_url || "",
    github_url: record.github_url || "",
    colab_url: record.colab_url || "",
    source_code_url: record.source_code_url || "",
    code_filename: record.code_filename || "",
    code_content: record.code_content || "",
  };
}

function EditResourceModal({ record, isOriginal, isEdited, collections, onSave, onClose, onRestore }) {
  const [form, setForm] = useState(() => recordToForm(record));
  const [errors, setErrors] = useState({});
  const detectedType = useMemo(() => detectResourceType(record), [record]);
  const showVideo = form.tipo !== "solo_codigo";
  const showCode = form.tipo !== "solo_video";

  // Escape para cerrar y bloqueo del scroll de fondo
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const update = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined, code: undefined }));
  };

  const validate = () => {
    const next = {};
    if (!form.dc_title.trim()) next.dc_title = "El título es obligatorio.";
    if (!form.dc_creator.trim()) next.dc_creator = "El autor es obligatorio.";
    if (!form.dc_relation_isPartOf.trim()) next.dc_relation_isPartOf = "Indica el curso.";
    if (showVideo && !extractVideoId(form.youtube_url)) next.youtube_url = "Introduce una URL válida de YouTube.";
    if (showCode) {
      for (const field of ["github_url", "colab_url", "source_code_url"]) {
        if (form[field].trim() && !/^https?:\/\//i.test(form[field].trim()))
          next[field] = "Debe empezar por http:// o https://";
      }
      const anyCode = ["code_content", "github_url", "colab_url", "source_code_url"].some((f) => form[f].trim());
      if (!anyCode) next.code = "Añade el código o, al menos, un enlace a GitHub, Colab u otra plataforma.";
      if (form.code_content.trim() && !form.code_filename.trim())
        next.code_filename = "Indica el nombre del archivo (p. ej. ejemplo.py).";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    const videoId = showVideo ? extractVideoId(form.youtube_url) : null;
    onSave({
      ...record,                             // conserva los campos que el formulario no muestra
      dc_title: form.dc_title.trim(),
      dc_creator: form.dc_creator.trim(),
      dc_date_issued: form.dc_date_issued,
      dc_description: form.dc_description.trim(),
      dc_relation_isPartOf: form.dc_relation_isPartOf.trim(),
      dc_subject: splitTags(form.dc_subject),
      dc_language: form.dc_language,
      // Solo código: campos de vídeo vacíos
      video_embed_url: videoId ? `https://www.youtube.com/embed/${videoId}` : "",
      youtube_url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : "",
      // Solo vídeo: campos de código vacíos
      github_url: showCode ? form.github_url.trim() : "",
      colab_url: showCode ? form.colab_url.trim() : "",
      source_code_url: showCode ? form.source_code_url.trim() : "",
      code_filename: showCode ? form.code_filename.trim() : "",
      code_content: showCode ? form.code_content : "",
    });
  };

  const inputClass = (field) =>
    `w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition focus:ring-4 ${
      errors[field]
        ? "border-[#C64863]/50 focus:border-[#C64863] focus:ring-[#C64863]/10"
        : "border-[#D9BAD2] focus:border-[#726CA8] focus:ring-[#E4CDDD]"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-modal-title"
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
      >
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-[#D9BAD2]/60 px-6 py-4">
          <div className="min-w-0">
            <h2 id="edit-modal-title" className="text-lg font-semibold text-slate-900">
              Editar recurso
            </h2>
            <p className="mt-0.5 truncate text-sm text-slate-500">{record.dc_title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#E4CDDD]/40 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido */}
        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {isOriginal && (
            <p className="rounded-lg bg-[#5782A6]/10 px-4 py-3 text-sm text-[#3F6382]">
              Este recurso viene de <code>catalogo.json</code>. Tus cambios tendrán prioridad sobre el original
              {isEdited ? " y puedes volver al original cuando quieras." : "."}
            </p>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">
              Tipo de recurso{" "}
              <span className="font-normal text-slate-400">(detectado: {TYPE_BY_ID[detectedType].label})</span>
            </legend>
            <TypeSelector name="edit-tipo" value={form.tipo} onChange={update("tipo")} />
          </fieldset>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Título (dc:title) *" error={errors.dc_title} className="sm:col-span-2">
              <input value={form.dc_title} onChange={update("dc_title")} className={inputClass("dc_title")} />
            </Field>
            <Field label="Autor (dc:creator) *" error={errors.dc_creator}>
              <input value={form.dc_creator} onChange={update("dc_creator")} className={inputClass("dc_creator")} />
            </Field>
            <Field label="Fecha (dc:date.issued)">
              <input
                type="date"
                value={form.dc_date_issued}
                onChange={update("dc_date_issued")}
                className={inputClass("dc_date_issued")}
              />
            </Field>
            <Field label="Curso (dc:relation.isPartOf) *" error={errors.dc_relation_isPartOf}>
              <input
                list="edit-cursos"
                value={form.dc_relation_isPartOf}
                onChange={update("dc_relation_isPartOf")}
                className={inputClass("dc_relation_isPartOf")}
              />
              <datalist id="edit-cursos">
                {collections.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Idioma (dc:language)">
              <select value={form.dc_language} onChange={update("dc_language")} className={inputClass("dc_language")}>
                <option value="es">Español (es)</option>
                <option value="en">Inglés (en)</option>
              </select>
            </Field>
            <Field label="Temáticas (dc:subject), separadas por comas" className="sm:col-span-2">
              <input value={form.dc_subject} onChange={update("dc_subject")} className={inputClass("dc_subject")} />
            </Field>
            <Field label="Descripción (dc:description)" className="sm:col-span-2">
              <textarea
                rows={4}
                value={form.dc_description}
                onChange={update("dc_description")}
                className={inputClass("dc_description")}
              />
            </Field>
          </div>

          {showVideo && (
            <section className="space-y-3 rounded-xl border border-[#5782A6]/30 bg-[#5782A6]/5 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#3F6382]">
                <Film className="h-4 w-4" /> Vídeo de YouTube
              </h3>
              <Field label="URL de YouTube *" error={errors.youtube_url}>
                <input
                  value={form.youtube_url}
                  onChange={update("youtube_url")}
                  className={inputClass("youtube_url")}
                  placeholder="https://www.youtube.com/watch?v=…"
                />
              </Field>
            </section>
          )}

          {showCode && (
            <section className="space-y-4 rounded-xl border border-[#D9BAD2] bg-[#E4CDDD]/20 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#46416E]">
                <Code2 className="h-4 w-4" /> Código
              </h3>
              {errors.code && <ErrorBox>{errors.code}</ErrorBox>}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="URL de GitHub" error={errors.github_url}>
                  <input value={form.github_url} onChange={update("github_url")} className={inputClass("github_url")} />
                </Field>
                <Field label="URL de Google Colab" error={errors.colab_url}>
                  <input value={form.colab_url} onChange={update("colab_url")} className={inputClass("colab_url")} />
                </Field>
                <Field
                  label="URL del programa en otra plataforma (p. ej. Khan Academy)"
                  error={errors.source_code_url}
                  className="sm:col-span-2"
                >
                  <input
                    value={form.source_code_url}
                    onChange={update("source_code_url")}
                    className={inputClass("source_code_url")}
                  />
                </Field>
                <Field label="Nombre del archivo de código" error={errors.code_filename} className="sm:col-span-2">
                  <input
                    value={form.code_filename}
                    onChange={update("code_filename")}
                    className={`${inputClass("code_filename")} font-mono`}
                    placeholder="ejemplo.py"
                  />
                </Field>
                <Field label="Contenido del código" className="sm:col-span-2">
                  <textarea
                    rows={12}
                    value={form.code_content}
                    onChange={update("code_content")}
                    spellCheck={false}
                    className={`${inputClass("code_content")} font-mono text-xs`}
                  />
                </Field>
              </div>
            </section>
          )}

          {form.tipo !== detectedType && (
            <p className="rounded-lg bg-[#C64863]/10 px-4 py-3 text-sm text-[#AD3B54]">
              {form.tipo === "solo_video" && "Al guardar se vaciarán los campos de código (GitHub, Colab, archivo y contenido)."}
              {form.tipo === "solo_codigo" && "Al guardar se vaciarán los campos de vídeo (YouTube)."}
              {form.tipo === "completo" && "Completa los campos que faltan para que tenga vídeo y código."}
            </p>
          )}
        </div>

        {/* Pie */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D9BAD2]/60 bg-[#FAF8FA] px-6 py-4">
          <div>
            {isEdited && (
              <button
                type="button"
                onClick={() => onRestore(record.id)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-[#E4CDDD]/40"
              >
                <RotateCcw className="h-4 w-4" />
                Volver al original
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D9BAD2] bg-white px-4 py-2 text-sm text-slate-600 hover:bg-[#E4CDDD]/30"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-lg bg-[#726CA8] px-4 py-2 text-sm font-medium text-white hover:bg-[#5E5891]">
              Guardar cambios
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function TypeSelector({ name, value, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {RESOURCE_TYPES.map(({ id, label, hint, icon: Icon }) => {
        const selected = value === id;
        return (
          <label
            key={id}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
              selected ? "border-[#726CA8] bg-[#E4CDDD]/50 ring-1 ring-[#726CA8]" : "border-[#D9BAD2]/60 hover:border-[#D9BAD2]"
            }`}
          >
            <input type="radio" name={name} value={id} checked={selected} onChange={onChange} className="sr-only" />
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${selected ? "text-[#726CA8]" : "text-slate-400"}`} />
            <span>
              <span className="block text-sm font-semibold text-slate-900">{label}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/* ========================================================================== */
/* Pestaña 2: Importar Curso desde URL (3 tipos)                              */
/* ========================================================================== */

const EMPTY_IMPORT = {
  tipo: "completo",          // "completo" | "solo_video" | "solo_codigo"
  course: "",
  author: "",
  language: "es",
  tags: "",
  videoSource: "playlist",   // "playlist" | "links"
  playlistUrl: "",
  links: "",
  maxVideos: 50,
  repoUrl: "",
  maxFiles: 100,
};

// Hash corto y estable (para ids de "Solo código" basados en la ruta del archivo)
function shortHash(text) {
  let hash = 0x811c9dc5;
  for (const ch of String(text)) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).slice(0, 5);
}

function UrlImportTab({ collections, onImport }) {
  const [form, setForm] = useState(EMPTY_IMPORT);
  const [pairedLinks, setPairedLinks] = useState([
    { id: 1, youtubeUrl: "", githubUrl: "" },
    { id: 2, youtubeUrl: "", githubUrl: "" },
  ]);
  const nextPairId = useRef(3);
  const [apiKey] = useState(loadApiKey);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  // { tipo, pairedMode, rows, files, repo, branch, warnings }
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const contentCache = useRef(new Map());

  const isPairedLinksMode = form.tipo === "completo" && form.videoSource === "links";
  const needsVideo = form.tipo !== "solo_codigo";
  const needsRepo = form.tipo !== "solo_video" && !isPairedLinksMode;

  const cacheKey = (repo, branch, path) => `${repo.owner}/${repo.repo}/${branch}/${path}`;

  const update = (field) => (e) => {
    const value = e.target.type === "number" ? Number(e.target.value) : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined, pairedLinks: undefined }));
  };

  const changeType = (e) => {
    update("tipo")(e);
    setPreview(null);
    setError("");
    setSuccess("");
  };

  const updatePairedRow = (id, field, value) => {
    setPairedLinks((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
    setErrors((prev) => ({ ...prev, pairedLinks: undefined }));
  };

  const addPairedRow = () => {
    setPairedLinks((prev) => [...prev, { id: nextPairId.current++, youtubeUrl: "", githubUrl: "" }]);
  };

  const removePairedRow = (id) => {
    setPairedLinks((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  };

  const validate = () => {
    const next = {};
    if (!form.course.trim()) next.course = "El nombre del curso es obligatorio.";
    if (!form.author.trim()) next.author = "El autor o plataforma es obligatorio.";

    if (needsVideo && form.videoSource === "playlist" && !extractPlaylistId(form.playlistUrl))
      next.playlistUrl = "Pega una URL de lista de YouTube (con ?list=…).";

    if (form.tipo === "solo_video" && form.videoSource === "links" && !form.links.split(/\s+/).some((l) => extractVideoId(l)))
      next.links = "No se ha encontrado ningún enlace de vídeo de YouTube.";

    if (isPairedLinksMode) {
      const filled = pairedLinks.filter((r) => r.youtubeUrl.trim() || r.githubUrl.trim());
      if (filled.length === 0 || !filled.some((r) => extractVideoId(r.youtubeUrl))) {
        next.pairedLinks = "Añade al menos una URL válida de vídeo de YouTube.";
      } else if (filled.some((r) => !extractVideoId(r.youtubeUrl))) {
        next.pairedLinks = "Revisa los enlaces de YouTube: alguna fila tiene una URL de vídeo no válida o vacía.";
      } else if (filled.some((r) => r.githubUrl.trim() && !parseGithubTarget(r.githubUrl))) {
        next.pairedLinks = "Alguna URL de GitHub no es válida (usa un enlace de archivo .py/.ipynb o de repositorio).";
      }
    }

    if (needsRepo && !parseRepoUrl(form.repoUrl))
      next.repoUrl = "Formato esperado: https://github.com/usuario/repositorio";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  // Descarga (con caché) los archivos indicados; recibe objetos { repo, branch, path }
  const downloadAll = async (entries) => {
    const failed = [];
    const pendingMap = new Map();
    for (const entry of entries) {
      if (!entry?.path || !entry?.repo || !entry?.branch) continue;
      const key = cacheKey(entry.repo, entry.branch, entry.path);
      if (!contentCache.current.has(key) && !pendingMap.has(key)) {
        pendingMap.set(key, { repo: entry.repo, branch: entry.branch, path: entry.path, key });
      }
    }
    const pending = [...pendingMap.values()];
    let done = 0;
    if (pending.length) setStatus(`Descargando código (0/${pending.length})…`);
    await mapPool(pending, 4, async ({ repo, branch, path, key }) => {
      try {
        contentCache.current.set(key, await downloadCode(repo.owner, repo.repo, branch, path));
      } catch (err) {
        failed.push(err.message);
      }
      done += 1;
      setStatus(`Descargando código (${done}/${pending.length})…`);
    });
    return failed;
  };

  const fetchVideos = async (warnings) => {
    const max = Math.max(1, Math.min(200, Number(form.maxVideos) || 50));
    if (form.videoSource === "playlist") {
      const listId = extractPlaylistId(form.playlistUrl);
      const key = apiKey.trim();
      saveApiKey(key);
      if (key) return fetchPlaylistViaApi(listId, key, max, setStatus);
      warnings.push("Sin API Key no se obtienen la fecha ni la descripción de los vídeos (puedes editarlas después).");
      return fetchPlaylistViaProxy(listId, max, setStatus);
    }
    const ids = [...new Set(form.links.split(/\s+/).map(extractVideoId).filter(Boolean))].slice(0, max);
    return (await fetchTitlesWithNoembed(ids, setStatus)).map((v) => ({ ...v, description: "", date: "" }));
  };

  const analyze = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setPreview(null);
    if (!validate()) return;
    setLoading(true);
    contentCache.current = new Map();
    const warnings = [];
    const tipo = form.tipo;

    try {
      // Modo emparejamiento 1 a 1 (Completo + Enlaces sueltos)
      if (isPairedLinksMode) {
        const activePairs = pairedLinks
          .map((row) => ({
            ...row,
            videoId: extractVideoId(row.youtubeUrl),
            githubTarget: parseGithubTarget(row.githubUrl),
          }))
          .filter((row) => row.videoId);

        const videoInfos = await fetchTitlesWithNoembed(
          activePairs.map((r) => r.videoId),
          setStatus
        );

        const repoTreesCache = new Map();
        const rows = [];

        for (let i = 0; i < activePairs.length; i += 1) {
          const pair = activePairs[i];
          const info = videoInfos[i] || { videoId: pair.videoId, title: `Vídeo ${pair.videoId}` };
          const target = pair.githubTarget;

          if (!target) {
            rows.push({
              key: `${pair.videoId}-${i}`,
              selected: true,
              videoId: pair.videoId,
              title: info.title,
              description: "",
              date: "",
              path: "",
              kind: "sin código",
              repo: null,
              branch: "",
            });
          } else if (target.kind === "file") {
            rows.push({
              key: `${pair.videoId}-${i}`,
              selected: true,
              videoId: pair.videoId,
              title: info.title,
              description: "",
              date: "",
              path: target.path,
              kind: "enlazado",
              repo: { owner: target.owner, repo: target.repo },
              branch: target.branch,
            });
          } else {
            const repoKey = `${target.owner}/${target.repo}`;
            if (!repoTreesCache.has(repoKey)) {
              repoTreesCache.set(repoKey, await fetchRepoFiles(target.owner, target.repo, setStatus, CODE_EXTENSIONS));
            }
            const tree = repoTreesCache.get(repoKey);
            const matched = matchVideosToFiles([info], tree.files)[0];
            rows.push({
              key: `${pair.videoId}-${i}`,
              selected: true,
              videoId: pair.videoId,
              title: info.title,
              description: "",
              date: "",
              path: matched.path,
              kind: matched.kind,
              repo: { owner: target.owner, repo: target.repo },
              branch: tree.branch,
            });
          }
        }

        warnings.push(...(await downloadAll(rows)));
        setPreview({ tipo, pairedMode: true, rows, files: [], repo: null, branch: "", warnings });
        return;
      }

      // 1. Vídeos (Completo por playlist y Solo vídeo)
      let videos = [];
      if (tipo !== "solo_codigo") {
        videos = await fetchVideos(warnings);
        if (videos.length === 0) throw new Error("No se encontró ningún vídeo.");
      }

      // 2. Repositorio (Completo por playlist y Solo código)
      let repo = null;
      let branch = "";
      let files = [];
      if (tipo !== "solo_video") {
        repo = parseRepoUrl(form.repoUrl);
        const extensions = tipo === "solo_codigo" ? ALL_CODE_EXTENSIONS : CODE_EXTENSIONS;
        const tree = await fetchRepoFiles(repo.owner, repo.repo, setStatus, extensions);
        branch = tree.branch;
        files = tree.files;
        if (tree.truncated) warnings.push("GitHub devolvió el árbol truncado: el repositorio es muy grande y puede faltar algún archivo.");
        if (files.length === 0)
          warnings.push(
            tipo === "solo_codigo"
              ? "El repositorio no contiene archivos de código reconocibles."
              : "El repositorio no contiene archivos .ipynb, .py ni .js."
          );
      }

      let rows;
      if (tipo === "solo_codigo") {
        const max = Math.max(1, Math.min(500, Number(form.maxFiles) || 100));
        if (files.length > max)
          warnings.push(`El repositorio tiene ${files.length} archivos de código; se muestran los ${max} primeros (sube el máximo si quieres más).`);
        rows = files.slice(0, max).map((path) => ({
          key: path,
          selected: true,
          path,
          title: titleFromPath(path),
          repo,
          branch,
        }));
        if (rows.length === 0) throw new Error("No hay archivos de código que importar.");
      } else {
        const matches =
          tipo === "completo" ? matchVideosToFiles(videos, files) : videos.map(() => ({ path: "", kind: "solo vídeo" }));
        rows = videos.map((v, i) => ({
          key: `${v.videoId}-${i}`,
          selected: true,
          videoId: v.videoId,
          title: v.title,
          description: v.description || "",
          date: v.date || "",
          path: matches[i].path,
          kind: matches[i].kind,
          repo,
          branch,
        }));
        if (tipo === "completo") {
          warnings.push(...(await downloadAll(rows)));
        }
      }

      setPreview({ tipo, pairedMode: false, rows, files, repo, branch, warnings });
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
      setStatus("");
    }
  };

  const updateRow = (key, changes) =>
    setPreview((prev) => ({ ...prev, rows: prev.rows.map((r) => (r.key === key ? { ...r, ...changes } : r)) }));

  const selectedRows = preview?.rows.filter((r) => r.selected) ?? [];
  const allSelected = preview && selectedRows.length === preview.rows.length;
  const estimatedKb = Math.round(
    selectedRows.reduce((sum, r) => {
      const repo = r.repo || preview?.repo;
      const branch = r.branch || preview?.branch;
      const key = repo && branch && r.path ? cacheKey(repo, branch, r.path) : "";
      return sum + (contentCache.current.get(key)?.length || 0) + (r.description?.length || 0);
    }, 0) / 1024
  );

  const confirm = async () => {
    if (!preview || selectedRows.length === 0) return;
    setSaving(true);
    setError("");
    try {
      const { tipo } = preview;
      const rowsWithRepo = selectedRows.map((r) => ({
        ...r,
        repo: r.repo || preview.repo,
        branch: r.branch || preview.branch,
      }));

      // Archivos que aún no se habían descargado (elegidos a mano o de "Solo código")
      const failed = tipo === "solo_video" ? [] : await downloadAll(rowsWithRepo);

      const course = form.course.trim();
      const prefix = slugify(course);
      const baseTags = splitTags(form.tags);
      const githubLink = (repo, branch, path) =>
        `https://github.com/${repo.owner}/${repo.repo}/blob/${blobPath(branch, path)}`;
      const colabLink = (repo, branch, path) =>
        `https://colab.research.google.com/github/${repo.owner}/${repo.repo}/blob/${blobPath(branch, path)}`;

      const items = rowsWithRepo.map((row) => {
        const { repo, branch } = row;
        if (tipo === "solo_codigo") {
          return {
            id: `${prefix}-${slugify(row.path.replace(/\.[^.]+$/, ""), 40)}-${shortHash(row.path)}`,
            dc_title: row.title.trim() || titleFromPath(row.path),
            dc_creator: form.author.trim(),
            dc_date_issued: "",
            dc_description: `Archivo ${row.path} del repositorio ${repo.owner}/${repo.repo}.`,
            dc_relation_isPartOf: course,
            dc_subject: tagsForFile(baseTags, row.path),
            dc_language: form.language,
            video_embed_url: "",
            youtube_url: "",
            github_url: githubLink(repo, branch, row.path),
            colab_url: extensionOf(row.path) === "ipynb" ? colabLink(repo, branch, row.path) : "",
            source_code_url: "",
            code_filename: row.path.split("/").pop(),
            code_content: contentCache.current.get(cacheKey(repo, branch, row.path)) || "",
          };
        }

        // Completo (si el vídeo tiene archivo emparejado/enlazado) o Solo vídeo
        const hasFile = tipo === "completo" && Boolean(row.path) && Boolean(repo);
        return {
          id: `${prefix}-${row.videoId}`,
          dc_title: row.title.trim() || `Vídeo ${row.videoId}`,
          dc_creator: form.author.trim(),
          dc_date_issued: row.date,
          dc_description: row.description.trim() || `Vídeo del curso ${course}.`,
          dc_relation_isPartOf: course,
          dc_subject: hasFile ? tagsForFile(baseTags, row.path) : baseTags,
          dc_language: form.language,
          video_embed_url: `https://www.youtube.com/embed/${row.videoId}`,
          youtube_url: `https://www.youtube.com/watch?v=${row.videoId}`,
          github_url: hasFile ? githubLink(repo, branch, row.path) : "",
          colab_url: hasFile && extensionOf(row.path) === "ipynb" ? colabLink(repo, branch, row.path) : "",
          source_code_url: "",
          code_filename: hasFile ? row.path.split("/").pop() : "",
          code_content: hasFile ? contentCache.current.get(cacheKey(repo, branch, row.path)) || "" : "",
        };
      });

      const outcome = onImport(items) || {};
      setSuccess(
        `Se han importado ${items.length} ${items.length === 1 ? "clase" : "clases"} en «${course}»` +
          (outcome.updated ? ` (${outcome.added} nuevas, ${outcome.updated} actualizadas)` : "") +
          "." +
          (failed.length ? ` ${failed.length} archivos no se pudieron descargar y se guardaron solo con su enlace.` : "")
      );
      setPreview(null);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (field) =>
    `w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition focus:ring-4 ${
      errors[field]
        ? "border-[#C64863]/50 focus:border-[#C64863] focus:ring-[#C64863]/10"
        : "border-[#D9BAD2] focus:border-[#726CA8] focus:ring-[#E4CDDD]"
    }`;

  const previewIsCode = preview?.tipo === "solo_codigo";

  return (
    <div className="space-y-6">
      <form onSubmit={analyze} noValidate className="space-y-6 rounded-xl border border-[#D9BAD2]/60 bg-white p-6 sm:p-8">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Importar un curso entero</h2>
          <p className="mt-1 text-sm text-slate-500">
            Elige el tipo de recurso, pega las URL y revisa la vista previa antes de añadir el nuevo recurso al catálogo.
          </p>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-800">Tipo de recurso</legend>
          <TypeSelector name="import-tipo" value={form.tipo} onChange={changeType} />
        </fieldset>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Nombre del curso / colección *" error={errors.course}>
            <input
              list="import-cursos"
              value={form.course}
              onChange={update("course")}
              className={inputClass("course")}
              placeholder={form.tipo === "solo_codigo" ? "Un día, un lenguaje - MoureDev" : "CS50 Python - Harvard edX"}
            />
            <datalist id="import-cursos">
              {collections.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Autor o plataforma *" error={errors.author}>
            <input
              value={form.author}
              onChange={update("author")}
              className={inputClass("author")}
              placeholder={form.tipo === "solo_codigo" ? "MoureDev" : "Harvard / edX"}
            />
          </Field>
          <Field label="Idioma">
            <select value={form.language} onChange={update("language")} className={inputClass("language")}>
              <option value="es">Español (es)</option>
              <option value="en">Inglés (en)</option>
            </select>
          </Field>
          <Field label="Etiquetas base, separadas por comas">
            <input value={form.tags} onChange={update("tags")} className={inputClass("tags")} placeholder="Iniciación, edX" />
          </Field>
        </div>

        {/* Vídeos: Completo y Solo vídeo */}
        {needsVideo && (
          <fieldset className="space-y-4 rounded-xl border border-[#5782A6]/30 bg-[#5782A6]/5 p-4">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-[#3F6382]">
              <Film className="h-4 w-4" /> Vídeos de YouTube
            </legend>
            <SegmentedChoice
              name="videoSource"
              value={form.videoSource}
              onChange={update("videoSource")}
              options={[
                { id: "playlist", label: "Lista de reproducción", icon: ListVideo },
                { id: "links", label: "Enlaces sueltos (uno por fila)", icon: Link2 },
              ]}
            />
            {form.videoSource === "playlist" ? (
              <div className="space-y-3">
                <Field label="URL de la lista *" error={errors.playlistUrl}>
                  <input
                    value={form.playlistUrl}
                    onChange={update("playlistUrl")}
                    className={inputClass("playlistUrl")}
                    placeholder="https://www.youtube.com/playlist?list=…"
                  />
                </Field>
                <Field label="Máximo de vídeos" className="sm:w-48">
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={form.maxVideos}
                    onChange={update("maxVideos")}
                    className={inputClass("maxVideos")}
                  />
                </Field>
              </div>
            ) : isPairedLinksMode ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Indica cada vídeo de YouTube y, si tiene código, el enlace directo a su archivo en GitHub (<code>.py</code>,{" "}
                  <code>.ipynb</code> o <code>.js</code>). Si una clase no tiene código (p. ej. la introducción), deja su campo
                  de GitHub vacío.
                </p>

                {errors.pairedLinks && <ErrorBox>{errors.pairedLinks}</ErrorBox>}

                <div className="space-y-2.5">
                  {pairedLinks.map((row, idx) => (
                    <div
                      key={row.id}
                      className="flex flex-col gap-2 rounded-lg border border-[#D9BAD2]/70 bg-white p-3 sm:flex-row sm:items-center"
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E4CDDD]/70 text-xs font-semibold text-[#46416E]">
                        {idx + 1}
                      </span>
                      <input
                        value={row.youtubeUrl}
                        onChange={(e) => updatePairedRow(row.id, "youtubeUrl", e.target.value)}
                        aria-label={`URL de YouTube de la clase ${idx + 1}`}
                        placeholder="URL vídeo YouTube (https://www.youtube.com/watch?v=…)"
                        className="min-w-0 flex-1 rounded-lg border border-[#D9BAD2] bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#726CA8] focus:ring-2 focus:ring-[#E4CDDD]"
                      />
                      <input
                        value={row.githubUrl}
                        onChange={(e) => updatePairedRow(row.id, "githubUrl", e.target.value)}
                        aria-label={`URL de GitHub de la clase ${idx + 1}`}
                        placeholder="Opcional: URL archivo GitHub (.py / .ipynb)"
                        className="min-w-0 flex-1 rounded-lg border border-[#D9BAD2] bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#726CA8] focus:ring-2 focus:ring-[#E4CDDD]"
                      />
                      <button
                        type="button"
                        disabled={pairedLinks.length <= 1}
                        onClick={() => removePairedRow(row.id)}
                        aria-label={`Eliminar fila ${idx + 1}`}
                        title="Eliminar fila"
                        className="self-end rounded-lg p-1.5 text-slate-400 hover:bg-[#C64863]/10 hover:text-[#C64863] disabled:opacity-30 sm:self-center"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={addPairedRow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#726CA8]/40 bg-white px-3.5 py-2 text-xs font-medium text-[#46416E] transition hover:bg-[#E4CDDD]/40"
                >
                  <Plus className="h-4 w-4" />
                  Añadir otro vídeo
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Field label="Enlaces de YouTube *" error={errors.links}>
                  <textarea
                    rows={5}
                    value={form.links}
                    onChange={update("links")}
                    spellCheck={false}
                    className={`${inputClass("links")} font-mono text-xs`}
                    placeholder={"https://www.youtube.com/watch?v=…\nhttps://youtu.be/…"}
                  />
                </Field>
                <Field label="Máximo de vídeos" className="sm:w-48">
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={form.maxVideos}
                    onChange={update("maxVideos")}
                    className={inputClass("maxVideos")}
                  />
                </Field>
              </div>
            )}
          </fieldset>
        )}

        {/* Repositorio general: Completo (por playlist) y Solo código */}
        {needsRepo && (
          <fieldset className="space-y-3 rounded-xl border border-[#D9BAD2] bg-[#E4CDDD]/20 p-4">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-[#46416E]">
              <FolderGit2 className="h-4 w-4" /> Repositorio de GitHub
            </legend>
            <Field label="URL del repositorio *" error={errors.repoUrl}>
              <input
                value={form.repoUrl}
                onChange={update("repoUrl")}
                className={inputClass("repoUrl")}
                placeholder={
                  form.tipo === "solo_codigo"
                    ? "https://github.com/mouredev/one-day-one-language"
                    : "https://github.com/usuario/repositorio"
                }
              />
            </Field>
            {form.tipo === "completo" ? (
              <p className="text-xs text-slate-500">
                Se emparejará cada vídeo con su archivo <code>.ipynb</code>, <code>.py</code> o <code>.js</code>; los
                notebooks tendrán además su enlace de Google Colab.
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-500">
                  Se creará una clase por cada archivo de código del repositorio (Python, JavaScript, Java, C, Go, Rust,
                  Kotlin, Swift…). No tendrán vídeo.
                </p>
                <Field label="Máximo de archivos" className="sm:w-48">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.maxFiles}
                    onChange={update("maxFiles")}
                    className={inputClass("maxFiles")}
                  />
                </Field>
              </>
            )}
          </fieldset>
        )}

        {form.tipo === "solo_video" && (
          <p className="text-sm text-slate-500">
            Las clases se guardarán sin GitHub, Colab ni código y se mostrarán en una sola columna.
          </p>
        )}

        <div className="flex justify-end border-t border-[#D9BAD2]/40 pt-6">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#726CA8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5E5891] disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? "Analizando…" : "Analizar curso"}
          </button>
        </div>
      </form>

      {loading && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-[#D9BAD2]/60 bg-white px-6 py-5">
          <Loader2 className="h-5 w-5 animate-spin text-[#726CA8]" />
          <div>
            <p className="font-medium text-slate-900">
              {form.tipo === "solo_video"
                ? "Leyendo los vídeos…"
                : form.tipo === "solo_codigo"
                  ? "Leyendo el repositorio…"
                  : "Analizando vídeos y descargando código…"}
            </p>
            {status && <p className="text-sm text-slate-500">{status}</p>}
          </div>
        </div>
      )}

      {error && <ErrorBox>{error}</ErrorBox>}
      {success && <SuccessBox>{success}</SuccessBox>}

      {preview && (
        <div className="rounded-xl border border-[#D9BAD2]/60 bg-white">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#D9BAD2]/40 px-6 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                Vista previa <TypeBadge type={preview.tipo} />
              </h2>
              <p className="text-sm text-slate-500">
                {previewIsCode
                  ? `${preview.rows.length} archivos de ${preview.repo.owner}/${preview.repo.repo} (rama ${preview.branch})`
                  : `${preview.rows.length} ${preview.rows.length === 1 ? "vídeo encontrado" : "vídeos encontrados"}`}
                {preview.tipo === "completo" &&
                  (preview.pairedMode
                    ? ` · ${preview.rows.filter((r) => r.path).length} con código enlazado`
                    : ` · ${preview.rows.filter((r) => r.path).length} con código de ${preview.repo.owner}/${preview.repo.repo} (rama ${preview.branch})`)}
              </p>
            </div>
            <button
              type="button"
              disabled={saving || selectedRows.length === 0}
              onClick={confirm}
              className="inline-flex items-center gap-2 rounded-lg bg-[#726CA8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5E5891] disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving && status ? status : `Añadir ${selectedRows.length} ${selectedRows.length === 1 ? "clase" : "clases"} al catálogo`}
            </button>
          </div>

          {(preview.warnings.length > 0 || estimatedKb > STORAGE_WARNING_KB) && (
            <ul className="space-y-1 border-b border-[#D9BAD2]/40 bg-[#C64863]/10 px-6 py-3 text-xs text-[#AD3B54]">
              {preview.warnings.map((w, i) => (
                <li key={i}>· {w}</li>
              ))}
              {estimatedKb > STORAGE_WARNING_KB && (
                <li>
                  · La selección ocupa unos {estimatedKb.toLocaleString("es-ES")} KB. Desmarca algunas clases si no necesitas
                  todas.
                </li>
              )}
            </ul>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-400">
                <tr className="border-b border-[#D9BAD2]/40">
                  <th className="w-10 px-6 py-3">
                    <input
                      type="checkbox"
                      checked={Boolean(allSelected)}
                      onChange={(e) =>
                        setPreview((prev) => ({ ...prev, rows: prev.rows.map((r) => ({ ...r, selected: e.target.checked })) }))
                      }
                      aria-label="Seleccionar todos"
                    />
                  </th>
                  <th className="px-2 py-3">Título</th>
                  <th className="px-2 py-3">{previewIsCode ? "Lenguaje" : "Vídeo"}</th>
                  <th className="px-2 py-3 pr-6">{previewIsCode ? "Archivo" : "Código"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9BAD2]/30">
                {preview.rows.map((row, index) => (
                  <tr key={row.key} className={row.selected ? "" : "opacity-50"}>
                    <td className="px-6 py-2">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateRow(row.key, { selected: e.target.checked })}
                        aria-label={`Incluir fila ${index + 1}`}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        value={row.title}
                        onChange={(e) => updateRow(row.key, { title: e.target.value })}
                        aria-label={`Título de la fila ${index + 1}`}
                        className="w-full min-w-[16rem] rounded-md border border-transparent px-2 py-1 hover:border-[#D9BAD2] focus:border-[#726CA8] focus:outline-none"
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2">
                      {previewIsCode ? (
                        <span className="text-xs text-slate-600">{EXTENSION_TAGS[extensionOf(row.path)] || extensionOf(row.path)}</span>
                      ) : (
                        <a
                          href={`https://www.youtube.com/watch?v=${row.videoId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-xs text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                        >
                          {row.videoId}
                        </a>
                      )}
                    </td>
                    <td className="px-2 py-2 pr-6">
                      {previewIsCode ? (
                        <span className="font-mono text-xs text-slate-500">{row.path}</span>
                      ) : preview.tipo === "completo" ? (
                        preview.pairedMode ? (
                          <div className="flex items-center gap-2">
                            {row.path ? (
                              <>
                                <span
                                  title={row.repo ? `${row.repo.owner}/${row.repo.repo}/${row.path}` : row.path}
                                  className="max-w-[18rem] truncate font-mono text-xs text-slate-600"
                                >
                                  {row.path}
                                </span>
                                <MatchBadge kind={row.kind} />
                              </>
                            ) : (
                              <MatchBadge kind="sin código" />
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <select
                              value={row.path}
                              onChange={(e) =>
                                updateRow(row.key, { path: e.target.value, kind: e.target.value ? "elegido" : "sin código" })
                              }
                              aria-label={`Archivo de código de la fila ${index + 1}`}
                              className="max-w-[18rem] rounded-md border border-[#D9BAD2] px-2 py-1 font-mono text-xs"
                            >
                              <option value="">— Sin código —</option>
                              {preview.files.map((f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              ))}
                            </select>
                            <MatchBadge kind={row.kind} />
                          </div>
                        )
                      ) : (
                        <span className="text-xs text-slate-400">Solo vídeo</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function MatchBadge({ kind }) {
  const styles = {
    enlazado: "bg-[#726CA8]/15 text-[#4F4A85]",
    coincidencia: "bg-[#726CA8]/15 text-[#4F4A85]",
    aproximado: "bg-[#C64863]/10 text-[#AD3B54]",
    elegido: "bg-[#5782A6]/15 text-[#3F6382]",
    "sin código": "bg-slate-100 text-slate-500",
  };
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${styles[kind] || styles["sin código"]}`}>{kind}</span>;
}

function SegmentedChoice({ name, value, onChange, options }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map(({ id, label, icon: Icon }) => (
        <label
          key={id}
          className={`flex cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 py-2.5 text-sm transition-colors ${
            value === id ? "border-[#726CA8] bg-[#E4CDDD]/50 font-medium text-[#46416E]" : "border-[#D9BAD2]/60 text-slate-600 hover:border-[#D9BAD2]"
          }`}
        >
          <input type="radio" name={name} value={id} checked={value === id} onChange={onChange} className="sr-only" />
          <Icon className="h-4 w-4 shrink-0" />
          {label}
        </label>
      ))}
    </div>
  );
}

/* ========================================================================== */
/* Pestaña 3: Copia de Seguridad (JSON)                                       */
/* ========================================================================== */

// Un recurso válido tiene título y, al menos, vídeo o código (los 3 tipos)
function isValidRecord(r) {
  return (
    r &&
    typeof r === "object" &&
    typeof r.dc_title === "string" &&
    hasText(r.dc_title) &&
    (Boolean(getYouTubeId(r)) || hasText(r.code_content) || hasText(r.github_url) || hasText(r.source_code_url))
  );
}

function BackupTab({ catalog, onImport, onRestore }) {
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { fileName, valid, invalid }
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [confirmRestore, setConfirmRestore] = useState(false);

  const typeCounts = useMemo(
    () =>
      catalog.reduce((acc, r) => {
        const t = detectResourceType(r);
        acc[t] = (acc[t] || 0) + 1;
        return acc;
      }, {}),
    [catalog]
  );

  const handleFile = async (file) => {
    setError("");
    setResult("");
    setPending(null);
    setConfirmRestore(false);
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error("El archivo debe contener una lista (array) de recursos.");
      const valid = data.filter(isValidRecord);
      setPending({ fileName: file.name, valid, invalid: data.length - valid.length });
    } catch (e) {
      setError(e instanceof SyntaxError ? "El archivo no es un JSON válido." : e.message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const restore = () => {
    onRestore(pending.valid);
    setResult(`Catálogo restaurado desde «${pending.fileName}»: ${pending.valid.length} recursos.`);
    setPending(null);
    setConfirmRestore(false);
  };

  const merge = () => {
    const outcome = onImport(pending.valid) || {};
    setResult(
      `Añadidos al catálogo actual: ${outcome.added ?? pending.valid.length} nuevos` +
        (outcome.updated ? `, ${outcome.updated} actualizados` : "") +
        "."
    );
    setPending(null);
  };

  return (
    <div className="space-y-6">
      {/* Explicación */}
      <div className="flex items-start gap-4 rounded-xl border border-[#D9BAD2] bg-gradient-to-r from-[#E4CDDD]/60 via-[#FAF8FA] to-[#5782A6]/10 p-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#726CA8] text-white">
          <DatabaseBackup className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-semibold text-slate-900">Copia de seguridad del catálogo</h2>
          <p className="mt-1 text-sm text-slate-600">
            Descarga el catálogo actualizado para guardarlo en el proyecto o restaura una copia anterior.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Los cambios hechos desde el Panel de Administración se sincronizan automáticamente con Supabase. Si quieres
            consolidarlos en el fichero estático, sustituye <code>src/data/catalogo.json</code> por el archivo descargado.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Descargar */}
        <div className="space-y-4 rounded-xl border border-[#D9BAD2]/60 bg-white p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5782A6]/15 text-[#3F6382]">
              <Download className="h-4 w-4" />
            </span>
            <h3 className="font-semibold text-slate-900">1. Guardar una copia</h3>
          </div>
          <p className="text-sm text-slate-500">
            {catalog.length} recursos en total
            {RESOURCE_TYPES.filter((t) => typeCounts[t.id]).map((t) => ` · ${typeCounts[t.id]} ${t.short.toLowerCase()}`).join("")}
            .
          </p>
          <button
            type="button"
            onClick={() => downloadJson(catalog, "catalogo.json")}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#726CA8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5E5891]"
          >
            <Download className="h-4 w-4" />
            Descargar catalogo.json
          </button>
        </div>

        {/* Subir / restaurar */}
        <div className="space-y-4 rounded-xl border border-[#D9BAD2]/60 bg-white p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#C64863]/10 text-[#AD3B54]">
              <Upload className="h-4 w-4" />
            </span>
            <h3 className="font-semibold text-slate-900">2. Recuperar una copia</h3>
          </div>
          <p className="text-sm text-slate-500">
            Elige un <code>.json</code> descargado antes. Podrás sustituir el catálogo entero o solo añadir lo que traiga.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#D9BAD2] px-4 py-2.5 text-sm font-medium text-[#46416E] hover:bg-[#E4CDDD]/30"
          >
            <Upload className="h-4 w-4" />
            Subir / Restaurar JSON
          </button>

          {error && <ErrorBox>{error}</ErrorBox>}

          {pending && (
            <div className="space-y-3 rounded-lg bg-[#FAF8FA] p-4 text-sm">
              <p className="text-slate-700">
                <strong>{pending.fileName}</strong>: {pending.valid.length} recursos válidos
                {pending.invalid > 0 && `, ${pending.invalid} descartados (sin título, vídeo ni código)`}.
              </p>
              <div className="flex flex-wrap gap-2">
                {confirmRestore ? (
                  <button
                    type="button"
                    autoFocus
                    onClick={restore}
                    className="rounded-lg bg-[#C64863] px-4 py-2 text-sm font-medium text-white hover:bg-[#AD3B54]"
                  >
                    Sí, sustituir el catálogo actual
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pending.valid.length === 0}
                    onClick={() => setConfirmRestore(true)}
                    className="rounded-lg bg-[#726CA8] px-4 py-2 text-sm font-medium text-white hover:bg-[#5E5891] disabled:opacity-50"
                  >
                    Restaurar esta copia
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending.valid.length === 0}
                  onClick={merge}
                  className="rounded-lg border border-[#D9BAD2] px-4 py-2 text-sm text-[#46416E] hover:bg-[#E4CDDD]/30 disabled:opacity-50"
                >
                  Solo añadir al catálogo actual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPending(null);
                    setConfirmRestore(false);
                  }}
                  className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-[#E4CDDD]/40"
                >
                  Cancelar
                </button>
              </div>
              {confirmRestore && (
                <p className="text-xs text-[#AD3B54]">
                  Restaurar sustituye todo el catálogo por el del archivo: lo que no esté en la copia dejará de verse.
                </p>
              )}
            </div>
          )}

          {result && <SuccessBox>{result}</SuccessBox>}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* Auxiliares                                                                 */
/* ========================================================================== */

function Field({ label, error, className = "", children }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm text-slate-600">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-[#C64863]">{error}</span>}
    </label>
  );
}

function IconButton({ label, onClick, danger = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`rounded p-1.5 text-slate-400 transition-colors ${
        danger ? "hover:bg-[#C64863]/10 hover:text-[#C64863]" : "hover:bg-[#E4CDDD]/40 hover:text-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

function ErrorBox({ children }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-[#C64863]/10 px-4 py-3 text-sm text-[#AD3B54]">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function SuccessBox({ children }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-[#E4CDDD]/60 px-4 py-3 text-sm text-[#46416E]">
      <Check className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}