import { Star } from "lucide-react";

// "Tutorial" lo llevan todos los recursos: no aporta nada en una tarjeta
const GENERIC_SUBJECTS = new Set(["Tutorial"]);

/**
 * Tarjeta minimalista de un tutorial.
 * Muestra: curso, título (2 líneas), autor, hasta 2 temáticas, favorito y "Ver clase".
 * `note` (opcional) añade una línea discreta, p. ej. el motivo de una recomendación.
 */
export default function TutorialCard({ tutorial, isFavorite, onToggleFavorite, onOpen, note }) {
  const subjects = (tutorial.dc_subject || [])
    .filter((s) => !GENERIC_SUBJECTS.has(s))
    .slice(0, 2);

  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-slate-400">
          {tutorial.dc_relation_isPartOf || "Sin curso"}
        </p>
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? "Quitar de favoritos" : "Añadir a favoritos"}
          aria-pressed={isFavorite}
          className="-m-1 shrink-0 rounded-md p-1 text-slate-300 transition-colors hover:text-amber-400"
        >
          <Star className={`h-4 w-4 ${isFavorite ? "fill-amber-400 text-amber-400" : ""}`} />
        </button>
      </div>

      <h3 className="mt-2 line-clamp-2 font-medium leading-snug text-slate-900">
        {tutorial.dc_title}
      </h3>
      <p className="mt-1 truncate text-sm text-slate-500">{tutorial.dc_creator}</p>

      {note && <p className="mt-3 text-xs text-slate-400">{note}</p>}

      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {subjects.map((s) => (
            <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {s}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
        >
          Ver clase
        </button>
      </div>
    </article>
  );
}
