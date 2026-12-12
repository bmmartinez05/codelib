/* -------------------------------------------------------------------------- */
/* Iconos y colores por lenguaje de programación (CodeLib UGR)                */
/*                                                                            */
/* Los iconos son dibujos propios y genéricos (no los logotipos oficiales,    */
/* que son marcas registradas), pensados para reconocerse a simple vista.     */
/* -------------------------------------------------------------------------- */

export const LANGUAGE_IDS = [
  "python",
  "javascript",
  "html",
  "sql",
  "linux",
  "dart",
  "cpp",
  "java",
  "general",
];

export const LANGUAGE_STYLES = {
  python: {
    label: "Python",
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
    accent: "from-blue-600 to-amber-500",
  },
  javascript: {
    label: "JavaScript",
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
    accent: "from-amber-400 to-yellow-500",
  },
  html: {
    label: "HTML / CSS",
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
    accent: "from-orange-500 to-red-500",
  },
  sql: {
    label: "SQL",
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
    accent: "from-indigo-500 to-purple-600",
  },
  linux: {
    label: "Linux / Terminal",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
    accent: "from-slate-800 to-emerald-600",
  },
  dart: {
    label: "Dart / Flutter",
    bg: "bg-cyan-50",
    text: "text-cyan-700",
    border: "border-cyan-200",
    accent: "from-cyan-500 to-blue-600",
  },
  cpp: {
    label: "C / C++",
    bg: "bg-sky-50",
    text: "text-sky-800",
    border: "border-sky-200",
    accent: "from-sky-600 to-blue-800",
  },
  java: {
    label: "Java",
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-200",
    accent: "from-red-500 to-orange-500",
  },
  general: {
    label: "Programación",
    bg: "bg-violet-50",
    text: "text-violet-700",
    border: "border-violet-200",
    accent: "from-indigo-500 to-violet-600",
  },
};

/* -------------------------------------------------------------------------- */
/* Detección del lenguaje                                                     */
/* -------------------------------------------------------------------------- */

// 1) Extensión del archivo de código (la señal más fiable)
const EXTENSION_MAP = {
  py: "python",
  ipynb: "python",
  pyw: "python",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  ts: "javascript",
  tsx: "javascript",
  html: "html",
  htm: "html",
  css: "html",
  sql: "sql",
  sh: "linux",
  bash: "linux",
  zsh: "linux",
  dart: "dart",
  c: "cpp",
  h: "cpp",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  java: "java",
};

// 2) Etiquetas dc_subject (se comparan sin mayúsculas ni tildes)
const SUBJECT_MAP = {
  python: "python",
  pandas: "python",
  numpy: "python",
  jupyter: "python",
  matplotlib: "python",
  "scikit-learn": "python",
  streamlit: "python",
  django: "python",
  flask: "python",
  javascript: "javascript",
  typescript: "javascript",
  react: "javascript",
  "node.js": "javascript",
  nodejs: "javascript",
  html: "html",
  css: "html",
  "html / css": "html",
  sql: "sql",
  mysql: "sql",
  postgresql: "sql",
  sqlite: "sql",
  "bases de datos": "sql",
  linux: "linux",
  bash: "linux",
  shell: "linux",
  terminal: "linux",
  "linea de comandos": "linux",
  ubuntu: "linux",
  dart: "dart",
  flutter: "dart",
  "c++": "cpp",
  c: "cpp",
  cpp: "cpp",
  java: "java",
};

// 3) Palabras del título (con límites de palabra: "Java" no coincide con "JavaScript")
const TITLE_PATTERNS = [
  ["python", /\b(python|pandas|numpy|jupyter|django|flask|streamlit)\b/],
  ["javascript", /\b(javascript|typescript|react|node\.?js|js)\b/],
  ["html", /\b(html5?|css3?)\b/],
  ["sql", /\b(sql|mysql|postgres(ql)?|sqlite)\b/],
  ["linux", /\b(linux|bash|terminal|shell|ubuntu|comandos?|command line)\b/],
  ["dart", /\b(dart|flutter)\b/],
  ["cpp", /(\bc\+\+|\bcpp\b)/],
  ["java", /\bjava\b/],
];

function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

/**
 * Devuelve el lenguaje de un tutorial: "python", "javascript", "html", "sql",
 * "linux", "dart", "cpp", "java" o "general".
 * Prioridad: extensión de code_filename > dc_subject (en su orden) > dc_title.
 */
export function detectLanguage(tutorial) {
  if (!tutorial || typeof tutorial !== "object") return "general";

  const ext = normalize(tutorial.code_filename).match(/\.([a-z0-9+]+)$/)?.[1];
  if (ext && EXTENSION_MAP[ext]) return EXTENSION_MAP[ext];

  for (const subject of tutorial.dc_subject || []) {
    const lang = SUBJECT_MAP[normalize(subject)];
    if (lang) return lang;
  }

  const title = normalize(tutorial.dc_title);
  for (const [lang, pattern] of TITLE_PATTERNS) {
    if (pattern.test(title)) return lang;
  }
  return "general";
}

// Acepta un identificador ("python") o directamente un tutorial
function resolveLanguage(language) {
  if (language && typeof language === "object") return detectLanguage(language);
  const id = normalize(language);
  return LANGUAGE_STYLES[id] ? id : "general";
}

/* -------------------------------------------------------------------------- */
/* Iconos SVG (24 × 24)                                                       */
/* -------------------------------------------------------------------------- */

const strokeProps = {
  fill: "none",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

const textProps = {
  textAnchor: "middle",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontWeight: 800,
};

const ICONS = {
  // Serpiente en forma de S, en azul y amarillo
  python: (
    <>
      <path d="M7.5 5H13a3.5 3.5 0 0 1 0 7h-2" {...strokeProps} strokeWidth={2.4} className="stroke-blue-600" />
      <path d="M11 12a3.5 3.5 0 0 0 0 7h5.5" {...strokeProps} strokeWidth={2.4} className="stroke-amber-500" />
      <circle cx="6.5" cy="5" r="2.2" className="fill-blue-600" />
      <circle cx="6" cy="4.6" r="0.6" className="fill-white" />
      <path d="M16.5 19h1.5l1-1M18 19l1 1" {...strokeProps} strokeWidth={1.2} className="stroke-rose-500" />
    </>
  ),
  // Insignia cuadrada con las letras JS
  javascript: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" className="fill-amber-400" />
      <text x="12" y="16.3" fontSize="10" {...textProps} className="fill-slate-900">
        JS
      </text>
    </>
  ),
  // Etiqueta de cierre </>
  html: (
    <>
      <path d="M8 7l-5 5 5 5" {...strokeProps} className="stroke-orange-500" />
      <path d="M16 7l5 5-5 5" {...strokeProps} className="stroke-orange-500" />
      <path d="M13.5 4.5l-3 15" {...strokeProps} className="stroke-red-500" />
    </>
  ),
  // Cilindro de base de datos
  sql: (
    <g {...strokeProps} className="stroke-indigo-600">
      <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" className="fill-indigo-100" />
      <path d="M4.5 5.5v13c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-13" />
      <path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8" className="stroke-purple-500" />
    </g>
  ),
  // Consola con el indicador >_
  linux: (
    <>
      <rect x="2" y="3.5" width="20" height="17" rx="3" className="fill-slate-800" />
      <path d="M6.5 9l3.5 3-3.5 3" {...strokeProps} className="stroke-emerald-400" />
      <path d="M12 15.5h5.5" {...strokeProps} className="stroke-emerald-400" />
    </>
  ),
  // Dardo clavándose en una diana
  dart: (
    <>
      <circle cx="9" cy="15" r="6.5" {...strokeProps} className="stroke-cyan-500" />
      <circle cx="9" cy="15" r="2.5" {...strokeProps} className="stroke-blue-600" />
      <path d="M9.5 14.5L20 4" {...strokeProps} className="stroke-blue-700" />
      <path d="M17 3.5h3.5V7" {...strokeProps} className="stroke-cyan-500" />
    </>
  ),
  // Insignia con C++
  cpp: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" className="fill-sky-700" />
      <text x="12" y="15.8" fontSize="8.5" {...textProps} className="fill-white">
        C++
      </text>
    </>
  ),
  // Insignia con la J
  java: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" className="fill-red-600" />
      <text x="12" y="16.8" fontSize="12" {...textProps} className="fill-white">
        J
      </text>
    </>
  ),
  // Llaves de código genéricas { }
  general: (
    <g {...strokeProps} className="stroke-violet-600">
      <path d="M8.5 4H8a2 2 0 0 0-2 2v3.5a2.5 2.5 0 0 1-2.5 2.5A2.5 2.5 0 0 1 6 14.5V18a2 2 0 0 0 2 2h.5" />
      <path d="M15.5 4h.5a2 2 0 0 1 2 2v3.5a2.5 2.5 0 0 0 2.5 2.5 2.5 2.5 0 0 0-2.5 2.5V18a2 2 0 0 1-2 2h-.5" />
    </g>
  ),
};

/* -------------------------------------------------------------------------- */
/* Componentes                                                                */
/* -------------------------------------------------------------------------- */

const SIZES = {
  sm: { icon: "h-3.5 w-3.5", badge: "gap-1 px-2 py-0.5 text-xs", iconOnly: "p-1" },
  md: { icon: "h-4 w-4", badge: "gap-1.5 px-2.5 py-1 text-sm", iconOnly: "p-1.5" },
  lg: { icon: "h-6 w-6", badge: "gap-2 px-3 py-1.5 text-base", iconOnly: "p-2" },
};

/** Solo el icono SVG. `language` puede ser un id ("python") o un tutorial. */
export function LanguageIcon({ language = "general", className = "h-4 w-4" }) {
  const id = resolveLanguage(language);
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">
      {ICONS[id]}
    </svg>
  );
}

/**
 * Insignia con icono y nombre del lenguaje, con sus colores.
 *   <LanguageBadge language="python" />
 *   <LanguageBadge language={tutorial} showLabel={false} size="lg" />
 */
export function LanguageBadge({ language = "general", showLabel = true, size = "sm", className = "" }) {
  const id = resolveLanguage(language);
  const style = LANGUAGE_STYLES[id];
  const s = SIZES[size] || SIZES.sm;

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-medium ${style.bg} ${style.text} ${
        style.border
      } ${showLabel ? s.badge : s.iconOnly} ${className}`}
      title={style.label}
      {...(showLabel ? {} : { role: "img", "aria-label": style.label })}
    >
      <LanguageIcon language={id} className={s.icon} />
      {showLabel && <span className="leading-none">{style.label}</span>}
    </span>
  );
}

export default LanguageBadge;
