import { useEffect, useState } from "react";
import { ArrowRight, Check, CheckCircle2, Clock, Download, Lock, LogOut, Mail, ShieldCheck, Star, User } from "lucide-react";
import { getInitials, getRoleLabel } from "../utils/catalogUtils";
import tutorialPdf from "../assets/tutorial.pdf";

/* -------------------------------------------------------------------------- */
/* Paleta                                                                     */
/* -------------------------------------------------------------------------- */

// Deluge (principal), Lilac Twilight + Organdy (secundario), Aviation (admin)
// y Raspberry Passion (acento)
const PRIMARY_BUTTON = "bg-[#726CA8] text-white hover:bg-[#5E5891]";
const SECONDARY_CHIP = "border border-[#D9BAD2] bg-[#E4CDDD]/60 text-[#46416E]";
const AVIATION_CHIP = "border border-[#5782A6]/30 bg-[#5782A6]/15 text-[#3F6382]";

// Tarjetas del resumen: cada una lleva a su pestaña de "Mis Recursos"
const SUMMARY_CARDS = [
  {
    tab: "favoritos",
    countKey: "favoritesCount",
    label: "Favoritos",
    singular: "tutorial guardado",
    plural: "tutoriales guardados",
    icon: Star,
    iconClass: "fill-[#C64863] text-[#C64863]",
    boxClass: "bg-[#C64863]/10",
    hoverClass: "hover:border-[#C64863]/40",
  },
  {
    tab: "pendientes",
    countKey: "watchLaterCount",
    label: "Pendientes de ver",
    singular: "tutorial para más tarde",
    plural: "tutoriales para más tarde",
    icon: Clock,
    iconClass: "text-[#5782A6]",
    boxClass: "bg-[#5782A6]/15",
    hoverClass: "hover:border-[#5782A6]/40",
  },
  {
    tab: "completados",
    countKey: "completedCount",
    label: "Completados",
    singular: "tutorial terminado",
    plural: "tutoriales terminados",
    icon: CheckCircle2,
    iconClass: "text-[#726CA8]",
    boxClass: "bg-[#726CA8]/15",
    hoverClass: "hover:border-[#726CA8]/50",
  },
];

/* -------------------------------------------------------------------------- */
/* Componente principal                                                       */
/* -------------------------------------------------------------------------- */

export default function MyProfile({
  currentUser,
  onUpdateAlias,
  favoritesCount = 0,
  watchLaterCount = 0,
  completedCount = 0,
  onOpenResources,
  onLogout,
}) {
  const [aliasDraft, setAliasDraft] = useState(currentUser?.alias || "");
  const [aliasError, setAliasError] = useState("");
  const [aliasSaved, setAliasSaved] = useState(false);

  // Al cambiar de cuenta, el formulario se reinicia con el alias del nuevo usuario
  useEffect(() => {
    setAliasDraft(currentUser?.alias || "");
    setAliasError("");
    setAliasSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // Si el alias cambia (p. ej. al guardarlo), el campo se sincroniza sin borrar
  // el mensaje de confirmación
  useEffect(() => {
    setAliasDraft(currentUser?.alias || "");
  }, [currentUser?.alias]);

  useEffect(() => {
    if (!aliasSaved) return undefined;
    const t = setTimeout(() => setAliasSaved(false), 3000);
    return () => clearTimeout(t);
  }, [aliasSaved]);

  if (!currentUser) return null;

  const isAdmin = currentUser.role === "admin";
  const trimmedDraft = aliasDraft.trim();
  const aliasChanged = trimmedDraft !== (currentUser.alias || "");
  const counts = { favoritesCount, watchLaterCount, completedCount };

  const saveAlias = (e) => {
    e.preventDefault();
    if (!trimmedDraft) {
      setAliasError("El alias no puede estar vacío.");
      return;
    }
    if (trimmedDraft.length > 30) {
      setAliasError("El alias no puede superar los 30 caracteres.");
      return;
    }
    onUpdateAlias(trimmedDraft);
    setAliasError("");
    setAliasSaved(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Mi Perfil</h1>
        <p className="mt-1 text-sm text-slate-500">Gestiona los datos de tu cuenta en CodeLib.</p>
      </div>

      {/* ----------------------------- Datos personales ----------------------------- */}
      <section className="overflow-hidden rounded-2xl border border-[#D9BAD2] bg-white">
        <div className="h-1.5 bg-gradient-to-r from-[#5782A6] via-[#726CA8] to-[#C64863]" />

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xl font-semibold text-white ring-4 ring-[#E4CDDD] ${
                  isAdmin ? "from-[#5782A6] to-[#726CA8]" : "from-[#726CA8] to-[#C64863]"
                }`}
              >
                {getInitials(currentUser.fullName)}
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold tracking-tight text-slate-900">{currentUser.fullName}</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Te llamamos <strong className="font-semibold text-slate-700">{currentUser.alias}</strong>
                </p>
              </div>
            </div>

            {isAdmin && (
              <a
                href={tutorialPdf}
                download="Tutorial de gestión de contenidos - CodeLib.pdf"
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium shadow-sm transition ${PRIMARY_BUTTON}`}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Tutorial
              </a>
            )}
          </div>

          <dl className="mt-8 grid grid-cols-1 gap-5 border-t border-[#D9BAD2]/50 pt-6 sm:grid-cols-3">
            <div>
              <dt className="flex items-center gap-1.5 text-sm text-slate-500">
                <User className="h-4 w-4" aria-hidden="true" />
                Nombre y apellidos
              </dt>
              <dd className="mt-1 font-medium text-slate-900">{currentUser.fullName}</dd>
            </div>
            <div className="min-w-0">
              <dt className="flex items-center gap-1.5 text-sm text-slate-500">
                <Mail className="h-4 w-4" aria-hidden="true" />
                Correo electrónico
              </dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 font-medium text-slate-900">
                <span className="truncate">{currentUser.email}</span>
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  No editable
                </span>
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-sm text-slate-500">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Rol
              </dt>
              <dd className="mt-1.5">
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    isAdmin ? AVIATION_CHIP : SECONDARY_CHIP
                  }`}
                >
                  {getRoleLabel(currentUser.role)}
                </span>
              </dd>
            </div>
          </dl>

          <form onSubmit={saveAlias} noValidate className="mt-8 border-t border-[#D9BAD2]/50 pt-6">
            <label htmlFor="alias-input" className="text-sm font-medium text-slate-700">
              Alias
            </label>
            <p className="text-xs text-slate-400">Nombre por el que la biblioteca se dirigirá a ti</p>
            <div className="mt-2 flex max-w-lg gap-2">
              <input
                id="alias-input"
                value={aliasDraft}
                maxLength={30}
                onChange={(e) => {
                  setAliasDraft(e.target.value);
                  setAliasError("");
                  setAliasSaved(false);
                }}
                className={`min-w-0 flex-1 rounded-lg border bg-white px-3 py-2 text-sm outline-none transition focus:ring-4 ${
                  aliasError
                    ? "border-[#C64863]/50 focus:border-[#C64863] focus:ring-[#C64863]/10"
                    : "border-[#D9BAD2] focus:border-[#726CA8] focus:ring-[#E4CDDD]"
                }`}
              />
              <button
                type="submit"
                disabled={!aliasChanged}
                className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 ${PRIMARY_BUTTON}`}
              >
                Guardar alias
              </button>
            </div>
            {aliasError && <p className="mt-2 text-sm text-[#C64863]">{aliasError}</p>}
            {aliasSaved && (
              <p
                role="status"
                className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${SECONDARY_CHIP}`}
              >
                <Check className="h-4 w-4" />
                Alias actualizado correctamente
              </p>
            )}
          </form>
        </div>
      </section>

      {/* -------------------------------- Resumen -------------------------------- */}
      <section>
        <h2 className="text-lg font-bold tracking-tight text-slate-900">Tus recursos</h2>
        <p className="mt-0.5 text-sm text-slate-500">Pulsa una tarjeta para ir a esa lista en Mis Recursos.</p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {SUMMARY_CARDS.map(({ tab, countKey, label, singular, plural, icon: Icon, iconClass, boxClass, hoverClass }) => {
            const count = counts[countKey];
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onOpenResources?.(tab)}
                className={`group flex items-center gap-4 rounded-2xl border border-[#D9BAD2]/60 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${hoverClass}`}
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${boxClass}`}>
                  <Icon className={`h-5 w-5 ${iconClass}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-700">{label}</span>
                  <span className="block text-2xl font-bold leading-tight tabular-nums text-slate-900">{count}</span>
                  <span className="block truncate text-xs text-slate-500">{count === 1 ? singular : plural}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#726CA8]" />
              </button>
            );
          })}
        </div>
      </section>

      {/* ------------------------------ Cerrar sesión ------------------------------ */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D9BAD2]/60 bg-white p-5">
        <div>
          <p className="font-medium text-slate-800">Cerrar sesión</p>
          <p className="text-sm text-slate-500">Tus listas quedan guardadas en este navegador para la próxima vez.</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-[#C64863]/30 bg-[#C64863]/10 px-4 py-2 text-sm font-medium text-[#AD3B54] transition hover:bg-[#C64863]/20"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </section>
    </div>
  );
}