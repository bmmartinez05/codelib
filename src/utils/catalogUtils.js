/* -------------------------------------------------------------------------- */
/* Utilidades compartidas del catálogo (App.jsx y MyProfile.jsx)              */
/* -------------------------------------------------------------------------- */

export const ROLE_LABELS = {
  estudiante: "Estudiante",
  admin: "Administrador",
};

export function getRoleLabel(role) {
  return ROLE_LABELS[role] || "Estudiante";
}

// "Laura Gómez Pérez" -> "LP" · "Admin" -> "AD"
export function getInitials(fullName) {
  const words = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function formatDate(isoDate) {
  if (!isoDate) return "Sin fecha";
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// Extracto legible de la descripción: sin enlaces, hashtags ni saltos de línea
export function excerpt(text, maxLength = 150) {
  const clean = String(text || "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "Sin descripción disponible.";
  if (clean.length <= maxLength) return clean;
  const lastSpace = clean.lastIndexOf(" ", maxLength);
  return `${clean.slice(0, lastSpace > 0 ? lastSpace : maxLength)}…`;
}

// Tipo de archivo para la cabecera de las tarjetas (clases literales para Tailwind)
const FILE_TYPES = {
  ipynb: { label: "Notebook", badge: "bg-amber-400/20 text-amber-200 ring-amber-300/30" },
  py: { label: "Python", badge: "bg-sky-400/20 text-sky-200 ring-sky-300/30" },
  js: { label: "JavaScript", badge: "bg-yellow-400/20 text-yellow-200 ring-yellow-300/30" },
  jsx: { label: "React", badge: "bg-cyan-400/20 text-cyan-200 ring-cyan-300/30" },
  ts: { label: "TypeScript", badge: "bg-blue-400/20 text-blue-200 ring-blue-300/30" },
  tsx: { label: "React TS", badge: "bg-blue-400/20 text-blue-200 ring-blue-300/30" },
  html: { label: "HTML", badge: "bg-orange-400/20 text-orange-200 ring-orange-300/30" },
  dart: { label: "Dart", badge: "bg-teal-400/20 text-teal-200 ring-teal-300/30" },
};

const DEFAULT_BADGE = "bg-slate-400/20 text-slate-200 ring-slate-300/30";

export function getFileType(filename) {
  const match = String(filename || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  if (!match) return { ext: "—", label: "Sin código", badge: DEFAULT_BADGE };
  const ext = match[1];
  return {
    ext: `.${ext}`,
    ...(FILE_TYPES[ext] || { label: ext.toUpperCase(), badge: DEFAULT_BADGE }),
  };
}

const LANGUAGE_NAMES = {
  es: "Español",
  en: "Inglés",
  fr: "Francés",
  de: "Alemán",
  pt: "Portugués",
  it: "Italiano",
};

export function getLanguageLabel(code) {
  if (!code) return "—";
  return LANGUAGE_NAMES[code.toLowerCase()] || code.toUpperCase();
}

/* -------------------------------------------------------------------------- */
/* Recomendaciones personalizadas                                             */
/* -------------------------------------------------------------------------- */

/**
 * Recomienda tutoriales que el usuario aún no tiene en favoritos y que
 * comparten etiquetas (dc_subject) o curso (dc_relation_isPartOf) con ellos.
 *
 * Cada etiqueta compartida suma: (veces que aparece en sus favoritos) × (rareza
 * de la etiqueta en el catálogo). Así, una etiqueta que llevan todos los
 * recursos (p. ej. "Tutorial") no cuenta, y una específica (p. ej. "Bots")
 * pesa mucho. Compartir curso suma un extra.
 *
 * Devuelve [{ tutorial, score, matchedSubjects, sameCollection }]
 */
export function getRecommendations(catalog, favoriteIds, limit = 6) {
  const favSet = new Set(favoriteIds);
  const favorites = catalog.filter((r) => favSet.has(r.id));
  if (favorites.length === 0) return [];

  const total = catalog.length;
  const subjectDocFreq = new Map();
  const collectionDocFreq = new Map();
  for (const r of catalog) {
    for (const s of new Set(r.dc_subject || [])) {
      subjectDocFreq.set(s, (subjectDocFreq.get(s) || 0) + 1);
    }
    const c = r.dc_relation_isPartOf;
    if (c) collectionDocFreq.set(c, (collectionDocFreq.get(c) || 0) + 1);
  }
  const rarity = (docFreq) => Math.log((total + 1) / (docFreq + 1));

  const favSubjects = new Map();
  const favCollections = new Map();
  for (const r of favorites) {
    for (const s of new Set(r.dc_subject || [])) {
      favSubjects.set(s, (favSubjects.get(s) || 0) + 1);
    }
    const c = r.dc_relation_isPartOf;
    if (c) favCollections.set(c, (favCollections.get(c) || 0) + 1);
  }

  const results = [];
  for (const r of catalog) {
    if (favSet.has(r.id)) continue;

    const matched = [];
    let score = 0;
    for (const s of new Set(r.dc_subject || [])) {
      if (!favSubjects.has(s)) continue;
      const weight = favSubjects.get(s) * rarity(subjectDocFreq.get(s) || 0);
      if (weight > 0) {
        score += weight;
        matched.push({ subject: s, weight });
      }
    }

    const c = r.dc_relation_isPartOf;
    const sameCollection = Boolean(c && favCollections.has(c));
    if (sameCollection) {
      score += favCollections.get(c) * (0.5 + rarity(collectionDocFreq.get(c) || 0));
    }

    if (score > 0) {
      results.push({
        tutorial: r,
        score,
        matchedSubjects: matched.sort((a, b) => b.weight - a.weight).map((m) => m.subject),
        sameCollection,
      });
    }
  }

  return results
    .sort(
      (a, b) =>
        b.score - a.score ||
        String(b.tutorial.dc_date_issued || "").localeCompare(String(a.tutorial.dc_date_issued || ""))
    )
    .slice(0, limit);
}

/** Etiquetas y cursos más frecuentes entre los favoritos (para mostrar "tus temas") */
export function getTopInterests(catalog, favoriteIds, limit = 5) {
  const favSet = new Set(favoriteIds);
  const counts = new Map();
  for (const r of catalog) {
    if (!favSet.has(r.id)) continue;
    for (const s of r.dc_subject || []) {
      if (s === "Tutorial") continue;
      counts.set(s, (counts.get(s) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
    .slice(0, limit)
    .map(([subject, count]) => ({ subject, count }));
}

const STARTER_PATTERN =
  /\b(beginners?|intro(duction|ducci[oó]n)?|basics?|b[aá]sic[oa]s?|iniciaci[oó]n|getting started|first|simple|part ?1|parte ?1|fundamentos)\b/i;

/** Tutoriales de iniciación: los que lo indican en el título y, si no, los más antiguos */
export function getStarterTutorials(catalog, limit = 4) {
  return [...catalog]
    .sort((a, b) => {
      const aStarter = STARTER_PATTERN.test(`${a.dc_title} ${a.code_filename || ""}`) ? 1 : 0;
      const bStarter = STARTER_PATTERN.test(`${b.dc_title} ${b.code_filename || ""}`) ? 1 : 0;
      return (
        bStarter - aStarter ||
        String(a.dc_date_issued || "9999").localeCompare(String(b.dc_date_issued || "9999"))
      );
    })
    .slice(0, limit)
    .map((tutorial) => ({ tutorial, score: 0, matchedSubjects: [], sameCollection: false, starter: true }));
}

/** Texto corto que explica por qué se recomienda un tutorial */
export function describeReason(rec) {
  if (rec.starter) return "Ideal para empezar";
  const parts = [];
  if (rec.matchedSubjects.length) {
    parts.push(`Comparte: ${rec.matchedSubjects.slice(0, 3).join(", ")}`);
  }
  if (rec.sameCollection) parts.push("Mismo curso que tus favoritos");
  return parts.join(" · ") || "Relacionado con tus favoritos";
}
