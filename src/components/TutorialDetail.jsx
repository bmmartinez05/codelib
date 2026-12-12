import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Columns,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  FileText,
  GitBranch,
  GraduationCap,
  Info,
  Layers,
  Loader2,
  LogIn,
  Pencil,
  Play,
  PlayCircle,
  RotateCcw,
  Rows,
  Star,
  Tag,
  Terminal,
  Trash2,
  Upload,
  User,
} from "lucide-react";

/* -------------------------------------------------------------------------- */
/* Constantes                                                                 */
/* -------------------------------------------------------------------------- */

const PYODIDE_SCRIPT_URL = "https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js";
const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.25.0/full/";

const DEFAULT_PRACTICE_CODE = `# Escribe aquí tu código Python y pulsa "Ejecutar" (o Ctrl + Enter)
def saludo(nombre):
    return f"¡Hola, {nombre}! Bienvenido a CodeLib UGR"

print(saludo("estudiante"))

numeros = [3, 1, 4, 1, 5, 9, 2, 6]
print("Ordenados:", sorted(numeros))
print("Media:", sum(numeros) / len(numeros))
`;

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                 */
/* -------------------------------------------------------------------------- */

// Extrae el ID de un vídeo de YouTube de cualquier formato de URL
function extractYouTubeId(url) {
  if (!url) return null;
  const patterns = [
    /[?&]v=([\w-]{11})/,
    /youtu\.be\/([\w-]{11})/,
    /\/embed\/([\w-]{11})/,
    /\/shorts\/([\w-]{11})/,
    /\/live\/([\w-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return /^[\w-]{11}$/.test(url) ? url : null;
}

// Garantiza una URL de tipo https://www.youtube.com/embed/ID
function toEmbedUrl(tutorial) {
  const id =
    extractYouTubeId(tutorial.video_embed_url) ||
    extractYouTubeId(tutorial.youtube_url);
  return id ? `https://www.youtube.com/embed/${id}` : null;
}

function formatDate(isoDate) {
  if (!isoDate) return "Sin fecha";
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getExtension(filename) {
  const match = String(filename || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

const LANGUAGE_NAMES = {
  py: "Python",
  ipynb: "Jupyter Notebook",
  js: "JavaScript",
  jsx: "JavaScript (React)",
  ts: "TypeScript",
  tsx: "TypeScript (React)",
  html: "HTML",
  css: "CSS",
  dart: "Dart",
  java: "Java",
  cpp: "C++",
  c: "C",
  json: "JSON",
  sql: "SQL",
};

// Lenguajes "web" típicos de Khan Academy, que el motor Python no ejecuta
const WEB_EXTENSIONS = new Set(["js", "html", "sql"]);

function hasUrl(url) {
  return typeof url === "string" && url.trim() !== "";
}

function isKhanAcademyUrl(url) {
  if (!hasUrl(url)) return false;
  try {
    return /(^|\.)khanacademy\.org$/i.test(new URL(url.trim()).hostname);
  } catch {
    return /khanacademy\.org/i.test(url);
  }
}

// Decide qué enlaces externos tiene el recurso (Colab, GitHub, Khan Academy)
function getSourceLinks(tutorial) {
  const github = hasUrl(tutorial.github_url) ? tutorial.github_url.trim() : "";
  const sourceCode = hasUrl(tutorial.source_code_url) ? tutorial.source_code_url.trim() : "";
  return {
    colab: hasUrl(tutorial.colab_url) ? tutorial.colab_url.trim() : "",
    github: github && !isKhanAcademyUrl(github) ? github : "",
    khan: sourceCode || (isKhanAcademyUrl(github) ? github : ""),
  };
}

// Nombre de archivo válido en Windows, macOS y Linux
function safeFilename(name, fallback) {
  const clean = String(name || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .trim();
  return clean || fallback;
}

// Las celdas de un notebook guardan el texto como string o como lista de líneas
function joinSource(source) {
  return Array.isArray(source) ? source.join("") : String(source ?? "");
}

function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return String(text).replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

function parseNotebook(content) {
  try {
    const nb = JSON.parse(content);
    if (!nb || !Array.isArray(nb.cells)) return null;
    return nb.cells
      .filter((cell) => cell && ["markdown", "code", "raw"].includes(cell.cell_type))
      .map((cell, index) => ({
        id: index,
        type: cell.cell_type,
        source: joinSource(cell.source),
        executionCount: cell.execution_count ?? null,
        outputs: Array.isArray(cell.outputs) ? cell.outputs : [],
      }));
  } catch {
    return null;
  }
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Alternativa para contextos sin permiso de portapapeles (http, iframes...)
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Carga de Pyodide (una sola vez para toda la aplicación)                    */
/* -------------------------------------------------------------------------- */

let pyodidePromise = null;

function loadPyodideOnce() {
  if (pyodidePromise) return pyodidePromise;

  pyodidePromise = new Promise((resolve, reject) => {
    if (window.loadPyodide) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${PYODIDE_SCRIPT_URL}"]`);
    const script = existing || document.createElement("script");
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () =>
      reject(new Error("No se pudo descargar Pyodide. Comprueba tu conexión a Internet."))
    );
    if (!existing) {
      script.src = PYODIDE_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  })
    .then(() => window.loadPyodide({ indexURL: PYODIDE_INDEX_URL }))
    .catch((error) => {
      pyodidePromise = null; // permite reintentar
      throw error;
    });

  return pyodidePromise;
}

/* -------------------------------------------------------------------------- */
/* Mini renderizador de Markdown (sin HTML crudo: seguro frente a XSS)        */
/* -------------------------------------------------------------------------- */

function renderInline(text, keyPrefix) {
  const parts = String(text).split(
    /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|!?\[[^\]]*\]\([^)\s]+\))/g
  );
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (!part) return null;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={key} className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[0.85em] text-[#C64863]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return (
        <strong key={key} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    const link = part.match(/^(!?)\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (link) {
      const [, isImage, label, href] = link;
      const safe = /^https?:\/\//i.test(href);
      if (isImage) {
        return safe ? (
          <img key={key} src={href} alt={label} loading="lazy" className="my-2 inline-block max-h-64 rounded" />
        ) : (
          <span key={key} className="italic text-stone-400">[imagen: {label}]</span>
        );
      }
      return safe ? (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="text-[#726CA8] underline hover:text-[#5E5891]">
          {label}
        </a>
      ) : (
        <span key={key}>{label}</span>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

function Markdown({ source }) {
  const blocks = [];
  const lines = String(source).replace(/\r\n/g, "\n").split("\n");
  let paragraph = [];
  let list = null;
  let i = 0;

  const flushParagraph = () => {
    if (paragraph.length) {
      const k = `p-${blocks.length}`;
      blocks.push(
        <p key={k} className="leading-relaxed text-stone-700">
          {renderInline(paragraph.join(" "), k)}
        </p>
      );
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      const k = `l-${blocks.length}`;
      const ListTag = list.ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={k} className={`space-y-1 pl-6 text-stone-700 ${list.ordered ? "list-decimal" : "list-disc"}`}>
          {list.items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `${k}-${idx}`)}</li>
          ))}
        </ListTag>
      );
      list = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    // Bloque de código ```
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      const code = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      blocks.push(
        <pre key={`c-${blocks.length}`} className="overflow-x-auto rounded-lg bg-stone-900 p-3 font-mono text-xs text-stone-100">
          {code.join("\n")}
        </pre>
      );
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      const sizes = ["text-xl", "text-lg", "text-base", "text-base", "text-sm", "text-sm"];
      const k = `h-${blocks.length}`;
      blocks.push(
        <p key={k} role="heading" aria-level={level} className={`${sizes[level - 1]} font-bold text-stone-900`}>
          {renderInline(heading[2], k)}
        </p>
      );
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push(<hr key={`hr-${blocks.length}`} className="border-[#D9BAD2]/60" />);
      i += 1;
      continue;
    }

    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet || numbered)[1]);
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      flushParagraph();
      flushList();
      const k = `q-${blocks.length}`;
      blocks.push(
        <blockquote key={k} className="border-l-4 border-[#D9BAD2] pl-3 italic text-stone-600">
          {renderInline(line.replace(/^\s*>\s?/, ""), k)}
        </blockquote>
      );
      i += 1;
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line.trim());
    }
    i += 1;
  }
  flushParagraph();
  flushList();

  return <div className="space-y-3 text-sm">{blocks}</div>;
}

/* -------------------------------------------------------------------------- */
/* Bloque de código con números de línea                                      */
/* -------------------------------------------------------------------------- */

function CodeBlock({ code, maxHeight = "max-h-[32rem]" }) {
  const lines = String(code).replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  return (
    <div className={`overflow-auto rounded-lg bg-stone-950 ${maxHeight}`}>
      <div className="flex min-w-max font-mono text-xs leading-6">
        <pre
          aria-hidden="true"
          className="sticky left-0 select-none border-r border-stone-800 bg-stone-950 px-3 py-3 text-right text-stone-600"
        >
          {lines.map((_, i) => `${i + 1}\n`).join("")}
        </pre>
        <pre className="px-4 py-3 text-stone-100">
          <code>{lines.join("\n")}</code>
        </pre>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Visor de notebooks                                                         */
/* -------------------------------------------------------------------------- */

function NotebookOutput({ output }) {
  if (output.output_type === "stream") {
    return (
      <pre className={`whitespace-pre-wrap font-mono text-xs ${output.name === "stderr" ? "text-[#AD3B54]" : "text-stone-700"}`}>
        {joinSource(output.text)}
      </pre>
    );
  }
  if (output.output_type === "error") {
    return (
      <pre className="whitespace-pre-wrap font-mono text-xs text-[#AD3B54]">
        {stripAnsi((output.traceback || []).join("\n") || `${output.ename}: ${output.evalue}`)}
      </pre>
    );
  }
  const data = output.data || {};
  if (data["image/png"]) {
    return (
      <img
        src={`data:image/png;base64,${joinSource(data["image/png"]).trim()}`}
        alt="Salida del notebook"
        className="max-w-full rounded border border-[#D9BAD2]/60 bg-white"
      />
    );
  }
  if (data["text/plain"]) {
    return <pre className="whitespace-pre-wrap font-mono text-xs text-stone-700">{joinSource(data["text/plain"])}</pre>;
  }
  return null;
}

function NotebookViewer({ cells, fill = false }) {
  return (
    <div className={`max-h-[40rem] space-y-4 overflow-y-auto pr-1 ${fill ? "lg:max-h-none lg:overflow-visible lg:pr-0" : ""}`}>
      {cells.map((cell) =>
        cell.type === "markdown" ? (
          <div key={cell.id} className="rounded-lg border border-[#D9BAD2]/60 bg-white p-4">
            <span className="mb-2 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              <FileText className="h-3 w-3" /> Texto
            </span>
            <Markdown source={cell.source} />
          </div>
        ) : (
          <div key={cell.id} className="rounded-lg border border-[#D9BAD2]/60 bg-stone-50 p-2">
            <span className="mb-1 ml-1 inline-block font-mono text-[11px] text-[#726CA8]">
              {cell.type === "code" ? `In [${cell.executionCount ?? " "}]:` : "Raw"}
            </span>
            {cell.source.trim() ? (
              <CodeBlock code={cell.source} maxHeight={fill ? "max-h-96 lg:max-h-none" : "max-h-96"} />
            ) : (
              <p className="px-2 py-1 text-xs italic text-stone-400">Celda vacía</p>
            )}
            {cell.outputs.length > 0 && (
              <div className="mt-2 space-y-2 rounded border-l-4 border-stone-300 bg-white p-3">
                {cell.outputs.map((output, idx) => (
                  <NotebookOutput key={idx} output={output} />
                ))}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pestaña 1: Código del tutorial                                             */
/* -------------------------------------------------------------------------- */

function CodeViewer({ tutorial, notebookCells, copyableCode, isPython, onSendToEditor, fill = false }) {
  const [copied, setCopied] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const content = tutorial.code_content || "";
  const ext = getExtension(tutorial.code_filename);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (!content.trim()) {
    return (
      <div className="flex flex-col items-center rounded-lg border border-dashed border-stone-300 py-16 text-center text-stone-500">
        <FileCode className="h-10 w-10 text-stone-300" />
        <p className="mt-3 text-sm">Este tutorial no tiene código asociado.</p>
      </div>
    );
  }

  const lineCount = content.split("\n").length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <FileCode className="h-4 w-4 shrink-0 text-[#726CA8]" />
          <span className="truncate font-mono font-medium text-stone-800">
            {tutorial.code_filename || "código"}
          </span>
          <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-500">
            {LANGUAGE_NAMES[ext] || ext.toUpperCase() || "Texto"}
          </span>
          <span className="hidden shrink-0 text-xs text-stone-400 sm:inline">
            {notebookCells ? `${notebookCells.length} celdas` : `${lineCount} líneas`}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {notebookCells && (
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              {showRaw ? "Ver celdas" : "Ver JSON"}
            </button>
          )}
          {isPython && (
            <button
              type="button"
              onClick={onSendToEditor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9BAD2] bg-[#E4CDDD]/40 px-3 py-1.5 text-xs font-semibold text-[#46416E] hover:bg-[#E4CDDD]/70"
            >
              <Upload className="h-3.5 w-3.5" />
              Practicar con este código
            </button>
          )}
          <button
            type="button"
            onClick={async () => setCopied(await copyToClipboard(copyableCode))}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition ${
              copied ? "bg-[#726CA8]" : "bg-stone-900 hover:bg-stone-700"
            }`}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "¡Copiado!" : "Copiar código"}
          </button>
        </div>
      </div>

      {ext === "ipynb" && !notebookCells && (
        <p className="flex items-center gap-2 rounded-lg bg-[#C64863]/15 px-3 py-2 text-xs text-[#C64863]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          El notebook no es un JSON válido; se muestra como texto.
        </p>
      )}

      {notebookCells && !showRaw ? (
        <NotebookViewer cells={notebookCells} fill={fill} />
      ) : (
        <CodeBlock code={content} maxHeight={fill ? "max-h-[40rem] lg:max-h-none" : "max-h-[40rem]"} />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pestaña 2: Práctica en vivo con Pyodide                                    */
/* -------------------------------------------------------------------------- */

function PracticeEditor({ code, onCodeChange, isPython, tutorialPythonCode, languageName, ext, fill = false }) {
  const [status, setStatus] = useState("idle"); // idle | loading | ready | error
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState([]);
  const [lastRun, setLastRun] = useState(null);
  const textareaRef = useRef(null);
  const consoleRef = useRef(null);
  const consoleEndRef = useRef(null);
  const pyodideRef = useRef(null);

  const appendOutput = useCallback((type, text) => {
    setOutput((prev) => [...prev, { type, text: String(text) }]);
  }, []);

  const ensurePyodide = useCallback(async () => {
    if (pyodideRef.current) return pyodideRef.current;
    setStatus("loading");
    try {
      const pyodide = await loadPyodideOnce();
      pyodideRef.current = pyodide;
      setStatus("ready");
      return pyodide;
    } catch (error) {
      setStatus("error");
      appendOutput("error", error.message);
      return null;
    }
  }, [appendOutput]);

  // Empieza a descargar Pyodide en cuanto se abre la pestaña
  useEffect(() => {
    ensurePyodide();
  }, [ensurePyodide]);

  useEffect(() => {
    // Lleva la vista a la última línea de salida: dentro de la consola (móvil)
    // o dentro de la columna derecha (pantalla grande, donde la consola crece)
    if (!consoleRef.current || output.length === 0) return;
    consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    consoleEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [output]);

  const runCode = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setOutput([]);
    const pyodide = await ensurePyodide();
    if (!pyodide) {
      setRunning(false);
      return;
    }

    const start = performance.now();
    pyodide.setStdout({ batched: (text) => appendOutput("stdout", text) });
    pyodide.setStderr({ batched: (text) => appendOutput("stderr", text) });

    // Cada ejecución usa un espacio de nombres limpio
    const namespace = pyodide.globals.get("dict")();
    try {
      // Descarga automáticamente numpy, pandas, etc. si el código los importa
      await pyodide.loadPackagesFromImports(code, {
        messageCallback: (msg) => appendOutput("info", msg),
        errorCallback: (msg) => appendOutput("stderr", msg),
      });
      const result = await pyodide.runPythonAsync(code, { globals: namespace });
      if (result !== undefined && result !== null) {
        appendOutput("result", result.toString());
        if (typeof result.destroy === "function") result.destroy();
      }
      setLastRun({ ok: true, ms: performance.now() - start });
    } catch (error) {
      appendOutput("error", error.message || String(error));
      setLastRun({ ok: false, ms: performance.now() - start });
    } finally {
      namespace.destroy();
      setRunning(false);
    }
  }, [appendOutput, code, ensurePyodide, running]);

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runCode();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart, selectionEnd } = el;
      const next = `${code.slice(0, selectionStart)}    ${code.slice(selectionEnd)}`;
      onCodeChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = selectionStart + 4;
      });
    }
  };

  const lines = code.split("\n");
  const lineCount = lines.length;
  // Ancho de la línea más larga (tabuladores = 8 espacios) para el scroll horizontal
  const longestLine = lines.reduce((max, l) => Math.max(max, l.replace(/\t/g, "        ").length), 0);

  const statusBadge = {
    idle: { text: "Python sin cargar", cls: "bg-stone-100 text-stone-600" },
    loading: { text: "Cargando Python…", cls: "bg-[#C64863]/15 text-[#C64863]" },
    ready: { text: "Python listo", cls: "bg-[#E4CDDD]/40 text-[#46416E]" },
    error: { text: "Error al cargar", cls: "bg-[#C64863]/15 text-[#AD3B54]" },
  }[status];

  const outputColors = {
    stdout: "text-stone-100",
    result: "text-[#D9BAD2]",
    info: "text-stone-500 italic",
    stderr: "text-[#E4CDDD]",
    error: "text-[#E07A92]",
  };

  return (
    <div className="space-y-3">
      {WEB_EXTENSIONS.has(ext) ? (
        <p className="flex items-start gap-2 rounded-lg bg-[#E4CDDD]/40 px-3 py-2 text-xs text-[#46416E]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            El programa de este tutorial está escrito en {languageName}, como los de Khan Academy. El motor
            integrado ejecuta <strong>Python</strong>: puedes escribir y probar aquí tu propio código Python sin
            problema. Para ejecutar el programa original, ábrelo en su plataforma.
          </span>
        </p>
      ) : (
        !isPython && (
          <p className="flex items-start gap-2 rounded-lg bg-[#C64863]/15 px-3 py-2 text-xs text-[#C64863]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            El código de este tutorial está en {languageName}. El editor ejecuta solo Python, así que puedes
            usarlo para practicar la lógica del tutorial en Python.
          </p>
        )
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${statusBadge.cls}`}>
          {status === "loading" && <Loader2 className="h-3 w-3 animate-spin" />}
          {statusBadge.text}
        </span>
        <div className="flex flex-wrap gap-2">
          {isPython && tutorialPythonCode && (
            <button
              type="button"
              onClick={() => onCodeChange(tutorialPythonCode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Cargar código del tutorial
            </button>
          )}
          <button
            type="button"
            onClick={() => onCodeChange(DEFAULT_PRACTICE_CODE)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer
          </button>
          <button
            type="button"
            onClick={runCode}
            disabled={running || status === "loading"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#726CA8] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#5E5891] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? "Ejecutando…" : "Ejecutar"}
          </button>
        </div>
      </div>

      {/* Editor */}
      <div className="overflow-hidden rounded-lg border border-stone-800 bg-stone-950">
        <div className="flex items-center justify-between border-b border-stone-800 px-3 py-1.5 text-[11px] text-stone-500">
          <span className="font-mono">practica.py</span>
          <span>Tab = 4 espacios · Ctrl + Enter = ejecutar</span>
        </div>
        {/* El contenedor es el único que hace scroll: en móvil con alto máximo,
            en pantalla grande crece con el código y desplaza la columna derecha */}
        <div className={`max-h-[28rem] overflow-auto font-mono text-xs leading-6 ${fill ? "lg:max-h-none" : ""}`}>
          <div className="flex w-max min-w-full">
            <pre
              aria-hidden="true"
              className="sticky left-0 z-[1] min-h-80 select-none border-r border-stone-800 bg-stone-950 px-3 py-3 text-right text-stone-600"
            >
              {Array.from({ length: lineCount }, (_, i) => `${i + 1}\n`).join("")}
            </pre>
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => onCodeChange(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap="off"
              aria-label="Editor de código Python"
              style={{
                height: `calc(${lineCount} * 1.5rem + 1.5rem)`,
                width: `calc(${longestLine + 2}ch + 2rem)`,
              }}
              className="block min-h-80 flex-1 resize-none overflow-hidden whitespace-pre bg-transparent px-4 py-3 text-stone-100 caret-[#D9BAD2] outline-none"
            />
          </div>
        </div>
      </div>

      {/* Consola */}
      <div className="overflow-hidden rounded-lg border border-stone-800 bg-stone-900">
        <div className="flex items-center justify-between border-b border-stone-800 px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-400">
            <Terminal className="h-3.5 w-3.5" />
            Salida
            {lastRun && (
              <span className={lastRun.ok ? "text-[#D9BAD2]" : "text-[#E07A92]"}>
                · {lastRun.ok ? "completado" : "con errores"} en {(lastRun.ms / 1000).toFixed(2)} s
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setOutput([]);
              setLastRun(null);
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-stone-400 hover:bg-stone-800 hover:text-stone-200"
          >
            <Trash2 className="h-3 w-3" />
            Limpiar
          </button>
        </div>
        <div
          ref={consoleRef}
          className={`max-h-60 min-h-32 overflow-auto p-3 font-mono text-xs leading-5 ${fill ? "lg:max-h-none" : ""}`}
          aria-live="polite"
        >
          {output.length === 0 ? (
            <p className="text-stone-500">
              {status === "loading"
                ? "Descargando el intérprete de Python (solo la primera vez, unos segundos)…"
                : "La salida de tu programa aparecerá aquí."}
            </p>
          ) : (
            output.map((line, i) => (
              <pre key={i} className={`whitespace-pre-wrap break-words ${outputColors[line.type]}`}>
                {line.type === "result" ? `→ ${line.text}` : line.text}
              </pre>
            ))
          )}
          <div ref={consoleEndRef} />
        </div>
      </div>

      <p className="text-[11px] text-stone-500">
        El código se ejecuta en tu navegador con Pyodide. Funcionan la librería estándar y paquetes como numpy o
        pandas (se descargan al importarlos). No hay acceso a Internet, a archivos locales ni a <code>input()</code>.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                       */
/* -------------------------------------------------------------------------- */

export default function TutorialDetail({
  tutorial,
  onBack,
  isLoggedIn = false,
  onRequestLogin,
  isFavorite = false,
  onToggleFavorite,
  isWatchLater = false,
  onToggleWatchLater,
  isCompleted = false,
  onToggleCompleted,
  isAdmin = false,
  onEditTutorial,
}) {
  const [activeTab, setActiveTab] = useState("codigo");
  const [practiceCode, setPracticeCode] = useState(DEFAULT_PRACTICE_CODE);
  const [downloaded, setDownloaded] = useState(false);
  // Vista apilada (vídeo grande) por defecto; la dividida pone vídeo y código lado a lado
  const [isSplitView, setIsSplitView] = useState(false);
  // Metadatos plegados por defecto para no saturar la pantalla
  const [isInfoOpen, setIsInfoOpen] = useState(false);

  const embedUrl = useMemo(() => toEmbedUrl(tutorial), [tutorial]);
  const ext = getExtension(tutorial.code_filename);
  const languageName = LANGUAGE_NAMES[ext] || (ext ? ext.toUpperCase() : "Texto");
  const isPython = ext === "py" || ext === "ipynb";
  const subjects = tutorial.dc_subject || [];
  const sources = useMemo(() => getSourceLinks(tutorial), [tutorial]);

  // Recursos de solo código (sin vídeo) y de solo vídeo (sin código)
  const hasVideo = Boolean(tutorial.video_embed_url && tutorial.video_embed_url.trim().length > 0);
  const hasCode = Boolean(tutorial.code_content && tutorial.code_content.trim().length > 0);
  // La vista dividida solo tiene sentido con vídeo y código a la vez
  const split = hasVideo && hasCode && isSplitView;
  const downloadName = safeFilename(tutorial.code_filename, "codigo.py");

  const notebookCells = useMemo(
    () => (ext === "ipynb" ? parseNotebook(tutorial.code_content || "") : null),
    [ext, tutorial.code_content]
  );

  // Código "limpio" para copiar o llevar al editor (en notebooks, solo las celdas de código)
  const copyableCode = useMemo(() => {
    if (notebookCells) {
      return notebookCells
        .filter((c) => c.type === "code" && c.source.trim())
        .map((c) => c.source.trimEnd())
        .join("\n\n");
    }
    return tutorial.code_content || "";
  }, [notebookCells, tutorial.code_content]);

  // Reiniciar el estado al cambiar de tutorial (la vista elegida se mantiene)
  useEffect(() => {
    setActiveTab("codigo");
    setPracticeCode(DEFAULT_PRACTICE_CODE);
    setDownloaded(false);
    setIsInfoOpen(false);
  }, [tutorial.id]);

  // Al cambiar de vista, volver arriba para no quedar a media página
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [isSplitView]);

  useEffect(() => {
    if (!downloaded) return undefined;
    const t = setTimeout(() => setDownloaded(false), 2500);
    return () => clearTimeout(t);
  }, [downloaded]);

  // Descarga el código tal cual, como un único archivo con su nombre original
  const downloadCode = () => {
    if (!hasCode) return;
    const blob = new Blob([tutorial.code_content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  };

  const description = String(tutorial.dc_description || "").trim();

  /* ------------------------------ Bloques comunes ----------------------------- */

  const video = hasVideo ? (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-sm">
      {embedUrl ? (
        <iframe
          key={embedUrl}
          src={embedUrl}
          title={tutorial.dc_title || "Vídeo del tutorial"}
          className="absolute inset-0 h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-stone-400">
          <PlayCircle className="h-12 w-12" />
          <p className="mt-2 text-sm">Vídeo no disponible</p>
        </div>
      )}
    </div>
  ) : null;

  // Título y fila de botones de acción
  const titleAndActions = (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-[#726CA8]">
          {tutorial.dc_relation_isPartOf || "Tutorial"}
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-tight text-stone-900">{tutorial.dc_title}</h1>
        {!hasVideo && hasCode && (
          <p className="mt-1 text-sm text-stone-500">Recurso de código: este tutorial no incluye vídeo.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {hasVideo && hasUrl(tutorial.youtube_url) && (
          <ActionLink href={tutorial.youtube_url} icon={PlayCircle} variant="primary">
            Ver en YouTube
          </ActionLink>
        )}
        {sources.khan && (
          <ActionLink href={sources.khan} icon={GraduationCap} variant="raspberry">
            Ver programa en Khan Academy
          </ActionLink>
        )}
        {sources.github && (
          <ActionLink href={sources.github} icon={GitBranch} variant="aviation">
            Ver código en GitHub
          </ActionLink>
        )}
        {sources.colab && (
          <ActionLink href={sources.colab} icon={ExternalLink} variant="raspberry">
            Abrir en Google Colab
          </ActionLink>
        )}
        {hasCode && (
          <button
            type="button"
            onClick={downloadCode}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D9BAD2] bg-[#E4CDDD]/40 px-3.5 py-2 text-sm font-medium text-[#46416E] transition hover:bg-[#E4CDDD]/70"
          >
            {downloaded ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            {downloaded ? "Código descargado" : (
              <span>
                Descargar código (<span className="font-mono">{downloadName}</span>)
              </span>
            )}
          </button>
        )}
        {hasVideo && hasCode && (
          <button
            type="button"
            onClick={() => setIsSplitView((v) => !v)}
            aria-pressed={isSplitView}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D9BAD2] bg-[#E4CDDD]/40 px-3.5 py-2 text-sm font-medium text-[#46416E] transition hover:bg-[#E4CDDD]/70"
          >
            {isSplitView ? <Rows className="h-4 w-4" /> : <Columns className="h-4 w-4" />}
            {isSplitView ? "Vista apilada (Vídeo grande)" : "Vista dividida (Vídeo + Código)"}
          </button>
        )}
      </div>
    </div>
  );

  // Desplegable "Info" con los metadatos Dublin Core
  const infoAccordion = (
    <div className="rounded-xl border border-[#D9BAD2]/60 bg-white">
      <button
        type="button"
        onClick={() => setIsInfoOpen((v) => !v)}
        aria-expanded={isInfoOpen}
        aria-controls="tutorial-info"
        className={`flex w-full items-center justify-between gap-3 border-[#D9BAD2] bg-[#E4CDDD]/40 px-5 py-3.5 text-left transition hover:bg-[#E4CDDD]/70 ${
          isInfoOpen ? "rounded-t-xl border-b" : "rounded-xl"
        }`}
      >
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#46416E]">
          <Info className="h-4 w-4 text-[#726CA8]" />
          Info del tutorial
        </span>
        <ChevronDown
          className={`h-4 w-4 text-stone-400 transition-transform duration-200 ${isInfoOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isInfoOpen && (
        <div id="tutorial-info" className="px-5 pb-5 pt-4">
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <MetaItem icon={User} label="Autor" field="dc:creator" value={tutorial.dc_creator} />
            <MetaItem icon={Calendar} label="Fecha" field="dc:date.issued" value={formatDate(tutorial.dc_date_issued)} />
            <MetaItem
              icon={Layers}
              label="Curso / Colección"
              field="dc:relation.isPartOf"
              value={tutorial.dc_relation_isPartOf}
              className="sm:col-span-2"
            />
            <div className="sm:col-span-2">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                <Tag className="h-3.5 w-3.5" /> Etiquetas temáticas
                <span className="font-mono text-[10px] text-stone-400">dc:subject</span>
              </dt>
              <dd className="mt-1.5 flex flex-wrap gap-1.5">
                {subjects.length ? (
                  subjects.map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-[#D9BAD2] bg-[#E4CDDD]/40 px-2.5 py-0.5 text-xs font-medium text-[#46416E]"
                    >
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="text-stone-400">Sin etiquetas</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-[#D9BAD2]/40 pt-4">
            <h2 className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
              <BookOpen className="h-3.5 w-3.5" /> Descripción
              <span className="font-mono text-[10px] text-stone-400">dc:description</span>
            </h2>
            <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-stone-700">
              {description || "Sin descripción."}
            </p>
          </div>
        </div>
      )}
    </div>
  );

  // Pestañas de código y práctica. `fill` = vista dividida (la columna hace el scroll)
  const codePanel = (fill) => (
    <div className="flex flex-1 flex-col rounded-xl border border-[#D9BAD2]/60 bg-white">
      <div
        role="tablist"
        className={`flex gap-1 rounded-t-xl border-b border-[#D9BAD2]/60 bg-white p-1.5 ${
          fill ? "lg:sticky lg:top-0 lg:z-10" : ""
        }`}
      >
        {[
          { id: "codigo", label: "Código del tutorial", icon: Code2 },
          { id: "practica", label: "Practicar código en vivo", icon: Terminal },
        ].map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? "border-[#726CA8] bg-[#726CA8] text-white"
                  : "border-transparent text-stone-500 hover:bg-[#E4CDDD]/30 hover:text-stone-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 p-4 sm:p-5" role="tabpanel">
        {activeTab === "codigo" ? (
          <CodeViewer
            tutorial={tutorial}
            notebookCells={notebookCells}
            copyableCode={copyableCode}
            isPython={isPython}
            fill={fill}
            onSendToEditor={() => {
              setPracticeCode(copyableCode);
              setActiveTab("practica");
            }}
          />
        ) : (
          <PracticeEditor
            code={practiceCode}
            onCodeChange={setPracticeCode}
            isPython={isPython}
            tutorialPythonCode={isPython ? copyableCode : ""}
            languageName={languageName}
            ext={ext}
            fill={fill}
          />
        )}
      </div>
    </div>
  );

  // Seguimiento del recurso: Favorito, Pendiente de ver y Completado
  const trackingButtons = [
    onToggleFavorite && {
      key: "favorito",
      label: "Favorito",
      active: isFavorite,
      onClick: onToggleFavorite,
      icon: Star,
      activeClass: "border-[#C64863]/30 bg-[#C64863]/15 text-[#C64863]",
      iconActiveClass: "fill-[#C64863] text-[#C64863]",
      titleOn: "Quitar de favoritos",
      titleOff: "Añadir a favoritos",
    },
    onToggleWatchLater && {
      key: "pendiente",
      label: "Pendiente de ver",
      active: isWatchLater,
      onClick: onToggleWatchLater,
      icon: Clock,
      activeClass: "border-[#5782A6]/30 bg-[#5782A6]/15 text-[#3F6382]",
      iconActiveClass: "text-[#3F6382]",
      titleOn: "Quitar de pendientes",
      titleOff: "Marcar como pendiente de ver",
    },
    onToggleCompleted && {
      key: "completado",
      label: "Completado",
      active: isCompleted,
      onClick: onToggleCompleted,
      icon: CheckCircle2,
      activeClass: "border-[#726CA8] bg-[#726CA8] text-white",
      iconActiveClass: "text-white",
      titleOn: "Marcar como no completado",
      titleOff: "Marcar como completado",
    },
  ].filter(Boolean);

  // Barra superior: volver, editar (admin) y seguimiento (con sesión)
  const topBar = (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-lg border border-[#D9BAD2]/60 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-[#E4CDDD]/30"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver al catálogo
      </button>

      <div className="flex flex-wrap items-center gap-2">
        {isAdmin && onEditTutorial && (
          <button
            type="button"
            onClick={() => onEditTutorial(tutorial)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D9BAD2]/60 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-[#E4CDDD]/30"
          >
            <Pencil className="h-4 w-4" />
            Editar este recurso
          </button>
        )}

        {isLoggedIn
          ? trackingButtons.map(({ key, label, active, onClick, icon: Icon, activeClass, iconActiveClass, titleOn, titleOff }) => (
              <button
                key={key}
                type="button"
                onClick={onClick}
                aria-pressed={active}
                title={active ? titleOn : titleOff}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  active ? activeClass : "border-[#D9BAD2]/60 bg-white text-stone-700 hover:bg-[#E4CDDD]/30"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? iconActiveClass : "text-stone-400"}`} />
                {label}
              </button>
            ))
          : onRequestLogin && (
              <button
                type="button"
                onClick={onRequestLogin}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D9BAD2] bg-[#E4CDDD]/40 px-4 py-2 text-sm font-medium text-[#46416E] transition hover:bg-[#E4CDDD]/70"
              >
                <LogIn className="h-4 w-4" />
                Inicia sesión para guardar tu progreso
              </button>
            )}
      </div>
    </div>
  );

  /* ---------------------------------- Render --------------------------------- */

  // Vista dividida (solo con vídeo y código): dos columnas con scroll independiente
  if (split) {
    return (
      <div className="-mx-4 flex flex-col gap-6 bg-[#FAF8FA] px-4 py-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:h-[calc(100vh-4.5rem)] lg:overflow-hidden lg:px-8 lg:py-4">
        {topBar}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
          <div className="min-w-0 space-y-5 lg:h-full lg:overflow-y-auto lg:pr-2">
            {video}
            {titleAndActions}
            {infoAccordion}
          </div>
          <div className="flex min-w-0 flex-col lg:h-full lg:overflow-y-auto">{codePanel(true)}</div>
        </div>
      </div>
    );
  }

  // Vista apilada (por defecto) y recursos sin vídeo: una columna centrada.
  // Sin vídeo, empieza directamente por el título, los botones, Info y el código.
  return (
    <div className="-mx-4 bg-[#FAF8FA] px-4 py-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 lg:py-6">
      <div className="mx-auto w-full max-w-5xl space-y-6 pb-12">
        {topBar}
        {video}
        {titleAndActions}
        {infoAccordion}
        {hasCode && codePanel(false)}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Componentes auxiliares                                                     */
/* -------------------------------------------------------------------------- */

function MetaItem({ icon: Icon, label, field, value, className = "" }) {
  return (
    <div className={className}>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
        <Icon className="h-3.5 w-3.5" /> {label}
        <span className="font-mono text-[10px] text-stone-400">{field}</span>
      </dt>
      <dd className="mt-1 font-medium text-stone-800">{value || "—"}</dd>
    </div>
  );
}

// primary = Deluge · raspberry = Raspberry Passion (suave) · aviation = Aviation (suave)
// lilac = Lilac Twilight con borde Organdy · neutral = blanco
const ACTION_VARIANTS = {
  primary: "border-transparent bg-[#726CA8] text-white hover:bg-[#5E5891]",
  raspberry: "border-[#C64863]/30 bg-[#C64863]/15 text-[#C64863] hover:bg-[#C64863]/25",
  aviation: "border-transparent bg-[#5782A6]/15 text-[#3F6382] hover:bg-[#5782A6]/25",
  lilac: "border-[#D9BAD2] bg-[#E4CDDD]/40 text-[#46416E] hover:bg-[#E4CDDD]/70",
  neutral: "border-[#D9BAD2]/60 bg-white text-stone-700 hover:bg-[#E4CDDD]/30",
};

function ActionLink({ href, icon: Icon, variant = "neutral", children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
        ACTION_VARIANTS[variant] || ACTION_VARIANTS.neutral
      }`}
    >
      <Icon className="h-4 w-4" />
      {children}
    </a>
  );
}
