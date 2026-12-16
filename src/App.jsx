import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Library,
  LogIn,
  LogOut,
  PlayCircle,
  Rocket,
  Search,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  UserCircle,
  X,
} from "lucide-react";
import AdminPanel from "./components/AdminPanel";
import AuthModal from "./components/AuthModal";
import { LanguageBadge, LANGUAGE_STYLES, detectLanguage } from "./components/LanguageIcon";
import MyProfile from "./components/MyProfile";
import TutorialDetail from "./components/TutorialDetail";
import initialCatalog from "./data/catalogo.json";


import { supabase } from "./supabase";

import {
  describeReason,
  getInitials,
  getRecommendations,
  getRoleLabel,
  getStarterTutorials,
  normalize,
} from "./utils/catalogUtils";

/* -------------------------------------------------------------------------- */
/* Datos en Supabase                                                          */
/* -------------------------------------------------------------------------- */

// Tabla de perfiles: una fila por usuario autenticado (id = auth.users.id)
const PROFILE_COLUMNS = "id, email, full_name, alias, role, favs, later, done";
// Columna de `profiles` donde se guarda cada lista de "Mis Recursos"
const LIST_COLUMNS = { favorites: "favs", watchLater: "later", completed: "done" };
// Cambios del Panel Admin sobre catalogo.json: una única fila con id = 1
const OVERRIDES_ROW_ID = 1;
const EMPTY_OVERRIDES = { upserted: [], deleted_ids: [] };

const ORIGINAL_IDS = new Set(initialCatalog.map((r) => r.id));
const INITIAL_BY_ID = new Map(initialCatalog.map((r) => [r.id, r]));

// Pestañas internas de "Mis Recursos"
const RESOURCE_TABS = [
  { id: "favoritos", label: "Favoritos", icon: Star },
  { id: "pendientes", label: "Pendientes de ver", icon: Clock },
  { id: "completados", label: "Completados", icon: CheckCircle2 },
  { id: "recomendados", label: "Recomendados", icon: Sparkles },
];

const asIdList = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);

// Fila de `profiles` -> objeto que esperan los componentes (fullName en lugar de full_name)
function profileToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email || "",
    fullName: row.full_name || "",
    alias: row.alias || row.full_name || String(row.email || "").split("@")[0] || "Usuario",
    role: row.role === "admin" ? "admin" : "estudiante",
  };
}

// Comparación estable de registros (el orden de las claves no importa)
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}
const sameRecord = (a, b) => stableStringify(a) === stableStringify(b);

function sanitizeOverrides(row) {
  const upserted = Array.isArray(row?.upserted)
    ? row.upserted.filter((r) => r && typeof r === "object" && typeof r.id === "string")
    : [];
  return { upserted, deleted_ids: asIdList(row?.deleted_ids) };
}

// Catálogo = catalogo.json sin los IDs borrados + los registros de `upserted`
// (sustituyen al original con el mismo id o se añaden al final si son nuevos)
function buildCatalog(base, overrides) {
  const deleted = new Set(overrides.deleted_ids);
  const upsertedById = new Map(overrides.upserted.map((r) => [r.id, r]));
  const result = base.filter((r) => !deleted.has(r.id)).map((r) => upsertedById.get(r.id) || r);
  const present = new Set(result.map((r) => r.id));
  for (const r of overrides.upserted) {
    if (!present.has(r.id) && !(INITIAL_BY_ID.has(r.id) && deleted.has(r.id))) {
      result.push(r);
      present.add(r.id);
    }
  }
  return result;
}

// Lo contrario: a partir del catálogo completo, qué hay que guardar en catalog_overrides
function diffCatalog(nextCatalog) {
  const nextIds = new Set(nextCatalog.map((r) => r.id));
  return {
    deleted_ids: initialCatalog.filter((r) => !nextIds.has(r.id)).map((r) => r.id),
    upserted: nextCatalog.filter((r) => !INITIAL_BY_ID.has(r.id) || !sameRecord(INITIAL_BY_ID.get(r.id), r)),
  };
}

// Obtiene el ID del vídeo de YouTube (para detectar vídeos repetidos al importar)
function getYouTubeId(resource) {
  const urls = [resource.youtube_url, resource.video_embed_url].filter(Boolean);
  for (const url of urls) {
    const match =
      url.match(/[?&]v=([\w-]{11})/) ||
      url.match(/embed\/([\w-]{11})/) ||
      url.match(/youtu\.be\/([\w-]{11})/) ||
      url.match(/shorts\/([\w-]{11})/);
    if (match) return match[1];
  }
  return null;
}

function hasCodeContent(resource) {
  return Boolean(resource.code_content && String(resource.code_content).trim().length > 0);
}

/* -------------------------------------------------------------------------- */
/* Constantes de la interfaz                                                  */
/* -------------------------------------------------------------------------- */

const CATALOG_MODES = [
  { id: "cursos", label: "Ver por Cursos (Colecciones)" },
  { id: "videos", label: "Ver todos los vídeos / clases" },
  { id: "codigo", label: "Solo clases con código práctico" },
  { id: "teoria", label: "Solo clases teóricas (sin código)" },
];

const LANGUAGE_NAMES = { es: "Español", en: "Inglés" };

const EMPTY_FILTERS = { language: "", subject: "", idioma: "", author: "" };

// "Tutorial" lo llevan casi todos los recursos: no sirve para filtrar
const GENERIC_SUBJECTS = new Set(["Tutorial"]);

// Colores suaves para las etiquetas: cada etiqueta tiene siempre el mismo color
const TAG_COLORS = [
  "bg-[#E4CDDD]/60 text-[#46416E]",
  "bg-[#5782A6]/15 text-[#3F6382]",
  "bg-[#726CA8]/15 text-[#4F4A85]",
  "bg-[#C64863]/10 text-[#A33A52]",
  "bg-[#D9BAD2]/50 text-[#5E3F58]",
];

// Franja y cabecera de color por lenguaje, dentro de la paleta del proyecto
const PALETTE_ACCENTS = {
  python: "from-[#5782A6] to-[#726CA8]",
  javascript: "from-[#C64863] to-[#D9BAD2]",
  html: "from-[#C64863] to-[#726CA8]",
  sql: "from-[#726CA8] to-[#5782A6]",
  linux: "from-[#46416E] to-[#726CA8]",
  dart: "from-[#5782A6] to-[#D9BAD2]",
  cpp: "from-[#3F6382] to-[#5782A6]",
  java: "from-[#AD3B54] to-[#C64863]",
  general: "from-[#726CA8] to-[#C64863]",
};
const accentFor = (lang) => PALETTE_ACCENTS[lang] || PALETTE_ACCENTS.general;

function tagColor(tag) {
  let hash = 0;
  for (const ch of String(tag)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length];
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                       */
/* -------------------------------------------------------------------------- */

export default function App() {
  // Sesión de Supabase y perfil (fila de `profiles`)
  const [authUser, setAuthUser] = useState(null);
  const [profileRow, setProfileRow] = useState(null);
  const currentUser = useMemo(() => profileToUser(profileRow), [profileRow]);
  const isAdmin = currentUser?.role === "admin";

  // Listas de "Mis Recursos" del usuario activo (columnas favs, later y done)
  const [favorites, setFavorites] = useState([]);
  const [watchLater, setWatchLater] = useState([]);
  const [completed, setCompleted] = useState([]);

  // Catálogo híbrido: catalogo.json + cambios del Panel Admin (catalog_overrides, id = 1)
  const [overrides, setOverrides] = useState(EMPTY_OVERRIDES);
  const [overridesLoaded, setOverridesLoaded] = useState(false);
  const catalog = useMemo(() => buildCatalog(initialCatalog, overrides), [overrides]);
  // Última versión del catálogo, para encadenar varios cambios seguidos sin perder ninguno
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  // Aviso cuando no se puede guardar algo en Supabase
  const [syncError, setSyncError] = useState("");

  const [activeTab, setActiveTab] = useState("inicio");
  const [resourcesTab, setResourcesTab] = useState("favoritos");
  const [selectedTutorial, setSelectedTutorial] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [editingTutorial, setEditingTutorial] = useState(null);

  // Estado del catálogo
  const [catalogMode, setCatalogMode] = useState("cursos");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCollection, setSelectedCollection] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  /* ------------------------------ Supabase: sesión ----------------------------- */

  // Sesión actual al abrir la web y cambios posteriores (entrar, salir, renovar token).
  // Dentro del callback solo se guarda el usuario: el perfil se carga en otro efecto,
  // porque Supabase desaconseja hacer otras llamadas dentro de onAuthStateChange.
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setAuthUser(data?.session?.user ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(session?.user ?? null);
    });
    return () => {
      active = false;
      data?.subscription?.unsubscribe();
    };
  }, []);

  // Carga la fila de `profiles` del usuario (o la crea si aún no existe)
  const loadProfile = async (user) => {
    const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (data) return data;

    const emailName = String(user.email || "").split("@")[0];
    const fallback = {
      id: user.id,
      email: user.email || "",
      full_name: user.user_metadata?.full_name || emailName,
      alias: user.user_metadata?.alias || emailName,
      role: "estudiante",
      favs: [],
      later: [],
      done: [],
    };
    // ignoreDuplicates: si "Crear cuenta" ya guardó el perfil, no se sobrescribe
    const { error: insertError } = await supabase.from("profiles").upsert(fallback, { ignoreDuplicates: true });
    if (insertError) throw insertError;
    const { data: created, error: readError } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", user.id)
      .maybeSingle();
    if (readError) throw readError;
    return created || fallback;
  };

  const applyProfile = (row) => {
    setProfileRow(row);
    setFavorites(asIdList(row?.favs));
    setWatchLater(asIdList(row?.later));
    setCompleted(asIdList(row?.done));
  };

  const refreshProfile = async (user = authUser) => {
    if (!user) return;
    try {
      applyProfile(await loadProfile(user));
    } catch {
      setSyncError("No se pudo cargar tu perfil. Recarga la página para intentarlo de nuevo.");
    }
  };

  const authUserId = authUser?.id ?? null;
  useEffect(() => {
    if (!authUserId) {
      applyProfile(null);
      return;
    }
    refreshProfile(authUser);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);

  /* --------------------------- Supabase: catálogo --------------------------- */

  useEffect(() => {
    let active = true;
    supabase
      .from("catalog_overrides")
      .select("upserted, deleted_ids")
      .eq("id", OVERRIDES_ROW_ID)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setSyncError("No se pudieron cargar los cambios del catálogo. Se muestra el catálogo original.");
        else setOverrides(sanitizeOverrides(data));
        setOverridesLoaded(!error);
      });
    return () => {
      active = false;
    };
  }, []);

  // Guarda el catálogo completo como diferencias respecto a catalogo.json
  const handleSaveCatalog = async (nextCatalog) => {
    if (!overridesLoaded) {
      setSyncError("Los cambios del catálogo aún no se han cargado: espera un momento y vuelve a intentarlo.");
      return false;
    }
    const next = diffCatalog(nextCatalog);
    catalogRef.current = nextCatalog;
    setOverrides(next);                       // la web se actualiza al momento
    const { error } = await supabase
      .from("catalog_overrides")
      .upsert({ id: OVERRIDES_ROW_ID, upserted: next.upserted, deleted_ids: next.deleted_ids });
    if (error) {
      setSyncError("No se pudieron guardar los cambios del catálogo en Supabase (¿tienes permisos de administrador?).");
      return false;
    }
    return true;
  };

  // Sin sesión no hay Mis Recursos, perfil ni panel; sin rol admin, no hay panel
  useEffect(() => {
    const needsUser = ["recursos", "perfil", "admin"].includes(activeTab);
    if ((needsUser && !currentUser) || (activeTab === "admin" && !isAdmin)) {
      setActiveTab("inicio");
      setEditingTutorial(null);
    }
  }, [activeTab, currentUser, isAdmin]);

  // Volver arriba al cambiar de vista
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [activeTab, selectedTutorial, catalogMode, selectedCollection]);

  /* ----------------------------- Datos derivados ---------------------------- */

  // Cada recurso con su lenguaje, si tiene código y su texto de búsqueda
  const enriched = useMemo(
    () =>
      catalog.map((r) => ({
        resource: r,
        lang: detectLanguage(r),
        hasCode: hasCodeContent(r),
        subjects: (r.dc_subject || []).filter((s) => !GENERIC_SUBJECTS.has(s)),
        haystack: normalize(
          [r.dc_title, r.dc_creator, r.dc_description, r.dc_relation_isPartOf, ...(r.dc_subject || [])].join(" ")
        ),
      })),
    [catalog]
  );

  // ¿Cumple el recurso la búsqueda, el modo, el curso y los filtros?
  // `except` permite ignorar un grupo de filtros para calcular sus contadores
  const searchWords = useMemo(
    () => normalize(searchQuery.trim()).split(/\s+/).filter(Boolean),
    [searchQuery]
  );
  const matches = (item, except = null) => {
    const r = item.resource;
    if (searchWords.length && !searchWords.every((w) => item.haystack.includes(w))) return false;
    if (catalogMode === "codigo" && !item.hasCode) return false;
    if (catalogMode === "teoria" && item.hasCode) return false;
    if (selectedCollection && (r.dc_relation_isPartOf || "Sin colección") !== selectedCollection) return false;
    if (except !== "language" && filters.language && item.lang !== filters.language) return false;
    if (except !== "subject" && filters.subject && !item.subjects.includes(filters.subject)) return false;
    if (except !== "idioma" && filters.idioma && (r.dc_language || "") !== filters.idioma) return false;
    if (except !== "author" && filters.author && (r.dc_creator || "") !== filters.author) return false;
    return true;
  };

  const filteredItems = useMemo(
    () => enriched.filter((item) => matches(item)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enriched, searchWords, catalogMode, selectedCollection, filters]
  );

  // Contadores del menú lateral (estilo tienda: cada grupo cuenta con los demás filtros aplicados)
  const facets = useMemo(() => {
    const count = (group, keyOf) => {
      const counts = new Map();
      for (const item of enriched) {
        if (!matches(item, group)) continue;
        for (const key of [].concat(keyOf(item)).filter(Boolean)) {
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
      return counts;
    };
    const sorted = (map) =>
      [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "es"));
    return {
      language: sorted(count("language", (i) => i.lang)),
      subject: sorted(count("subject", (i) => i.subjects)),
      idioma: sorted(count("idioma", (i) => i.resource.dc_language)),
      author: sorted(count("author", (i) => i.resource.dc_creator)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enriched, searchWords, catalogMode, selectedCollection, filters]);

  // Cursos con sus autores, lenguajes y número de clases
  const courses = useMemo(() => {
    const map = new Map();
    for (const item of enriched) {
      const name = item.resource.dc_relation_isPartOf || "Sin colección";
      if (!map.has(name)) map.set(name, { name, items: [], authors: new Map(), langs: new Map(), withCode: 0 });
      const course = map.get(name);
      course.items.push(item);
      const author = item.resource.dc_creator || "";
      if (author) course.authors.set(author, (course.authors.get(author) || 0) + 1);
      course.langs.set(item.lang, (course.langs.get(item.lang) || 0) + 1);
      if (item.hasCode) course.withCode += 1;
    }
    return [...map.values()]
      .map((c) => {
        const langs = [...c.langs.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang);
        return {
          name: c.name,
          count: c.items.length,
          withCode: c.withCode,
          authors: [...c.authors.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a),
          langs,
          mainLang: langs.find((l) => l !== "general") || langs[0] || "general",
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
  }, [enriched]);

  // Las tres listas, filtradas siempre contra los IDs que existen ahora en el catálogo:
  // si se borra un tutorial, ningún contador se queda con un ID huérfano
  const catalogIds = useMemo(() => new Set(catalog.map((r) => r.id)), [catalog]);
  const validFavoriteIds = useMemo(() => favorites.filter((id) => catalogIds.has(id)), [favorites, catalogIds]);
  const validWatchLaterIds = useMemo(() => watchLater.filter((id) => catalogIds.has(id)), [watchLater, catalogIds]);
  const validCompletedIds = useMemo(() => completed.filter((id) => catalogIds.has(id)), [completed, catalogIds]);

  const itemsById = useMemo(() => new Map(enriched.map((item) => [item.resource.id, item])), [enriched]);
  const toItems = (ids) => ids.map((id) => itemsById.get(id)).filter(Boolean);

  // Recomendados: a partir de favoritos y completados; si aún no hay ninguno, de iniciación
  const recommendations = useMemo(() => {
    const seeds = [...new Set([...validFavoriteIds, ...validCompletedIds])];
    const recs = seeds.length ? getRecommendations(catalog, seeds, 9) : getStarterTutorials(catalog, 6);
    return recs
      .map((rec) => ({ item: itemsById.get(rec.tutorial.id), reason: describeReason(rec) }))
      .filter((r) => r.item);
  }, [catalog, itemsById, validFavoriteIds, validCompletedIds]);
  const hasRecommendationSeeds = validFavoriteIds.length + validCompletedIds.length > 0;

  const hasActiveFilters = Boolean(searchQuery.trim()) || Object.values(filters).some(Boolean);

  /* -------------------------------- Acciones -------------------------------- */

  const openAuth = () => setAuthOpen(true);

  // Añade o quita un recurso de una lista y guarda la columna en `profiles`.
  // Antes de guardar se quitan los IDs que ya no existen en el catálogo.
  const toggleInList = (listName, setter, list, id) => {
    if (!currentUser) {
      openAuth();                       // sin sesión, los botones invitan a entrar
      return;
    }
    const toggled = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    const next = overridesLoaded ? toggled.filter((x) => catalogIds.has(x)) : toggled;
    setter(next);
    supabase
      .from("profiles")
      .update({ [LIST_COLUMNS[listName]]: next })
      .eq("id", currentUser.id)
      .then(({ error }) => {
        if (error) setSyncError("No se pudo guardar el cambio en tu cuenta. Comprueba tu conexión.");
      });
  };
  const toggleFavorite = (id) => toggleInList("favorites", setFavorites, favorites, id);
  const toggleWatchLater = (id) => toggleInList("watchLater", setWatchLater, watchLater, id);
  const toggleCompleted = (id) => toggleInList("completed", setCompleted, completed, id);

  const goTo = (tabId) => {
    setSelectedTutorial(null);
    setEditingTutorial(null);
    setActiveTab(tabId);
  };

  // Entrar al catálogo desde la barra superior: vista por cursos y sin filtros
  const openCatalog = () => {
    setCatalogMode("cursos");
    setSelectedCollection("");
    setSearchQuery("");
    setFilters(EMPTY_FILTERS);
    goTo("catalogo");
  };

  const navigate = (tabId) => (tabId === "catalogo" ? openCatalog() : goTo(tabId));

  // Abre "Mis Recursos" en una pestaña concreta (p. ej. desde Mi Perfil)
  const openResources = (tab = "favoritos") => {
    setResourcesTab(tab);
    goTo("recursos");
  };

  // Cerrar sesión: Supabase avisa con onAuthStateChange y el perfil se limpia
  const logout = async () => {
    await supabase.auth.signOut();
    setAuthUser(null);
    applyProfile(null);
    goTo("inicio");
  };

  const updateAlias = async (alias) => {
    if (!currentUser) return;
    setProfileRow((prev) => (prev ? { ...prev, alias } : prev));
    const { error } = await supabase.from("profiles").update({ alias }).eq("id", currentUser.id);
    if (error) setSyncError("No se pudo guardar el alias. Inténtalo de nuevo.");
  };

  // Al cerrar el modal de acceso se relee el perfil: tras "Crear cuenta", el modal
  // guarda nombre y alias en `profiles` justo después de iniciar la sesión
  const closeAuth = () => {
    setAuthOpen(false);
    if (authUser) refreshProfile(authUser);
  };

  // Desde Inicio: la búsqueda abre el catálogo en modo vídeos con los resultados
  const searchFromHome = (query) => {
    setSearchQuery(query);
    setSelectedCollection("");
    setFilters(EMPTY_FILTERS);
    setCatalogMode(query ? "videos" : "cursos");
    goTo("catalogo");
  };

  // Buscar o filtrar mientras se ven los cursos pasa a mostrar las clases
  const changeSearch = (value) => {
    setSearchQuery(value);
    if (catalogMode === "cursos" && value.trim()) setCatalogMode("videos");
  };

  const toggleFilter = (group, value) => {
    setFilters((prev) => ({ ...prev, [group]: prev[group] === value ? "" : value }));
    if (catalogMode === "cursos") setCatalogMode("videos");
  };

  const clearAllFilters = () => {
    setFilters(EMPTY_FILTERS);
    setSearchQuery("");
  };

  const changeCatalogMode = (mode) => {
    setCatalogMode(mode);
    if (mode === "cursos") setSelectedCollection("");
  };

  const enterCourse = (name) => {
    setSelectedCollection(name);
    setCatalogMode("videos");
  };

  const backToCourses = () => {
    setSelectedCollection("");
    setCatalogMode("cursos");
  };

  // Abre un recurso en el formulario de edición (desde el detalle o el panel)
  const startEditing = (tutorial) => {
    if (!isAdmin) return;
    setSelectedTutorial(null);
    setEditingTutorial(tutorial);
    setActiveTab("admin");
  };

  const cancelEditing = () => {
    const original = editingTutorial;
    setEditingTutorial(null);
    // Si se entró desde un tutorial, se vuelve a él
    if (original && catalog.some((r) => r.id === original.id)) setSelectedTutorial(original);
  };

  // Guarda la edición de un recurso.
  // Si se editó desde "Editar este recurso", se vuelve al tutorial ya actualizado;
  // si se editó desde el propio panel ({ stayInPanel: true }), se sigue en el panel.
  const updateResource = (record, { stayInPanel = false } = {}) => {
    const current = catalogRef.current;
    const exists = current.some((r) => r.id === record.id);
    handleSaveCatalog(exists ? current.map((r) => (r.id === record.id ? record : r)) : [...current, record]);
    setEditingTutorial(null);
    if (!stayInPanel) setSelectedTutorial(record);
  };

  // Vuelve a la versión de catalogo.json de un recurso editado
  const restoreOriginal = (id) => {
    const original = INITIAL_BY_ID.get(id);
    if (!original) return;
    handleSaveCatalog(catalogRef.current.map((r) => (r.id === id ? original : r)));
    if (selectedTutorial?.id === id) setSelectedTutorial(original);
  };

  // Eliminar recursos (de catalogo.json o añadidos desde la web). Las listas de los
  // usuarios se filtran contra el catálogo, así que ningún contador se queda colgado.
  const deleteResources = (ids) => {
    const toDelete = new Set(ids);
    if (toDelete.size === 0) return;
    handleSaveCatalog(catalogRef.current.filter((r) => !toDelete.has(r.id)));
    if (selectedTutorial && toDelete.has(selectedTutorial.id)) setSelectedTutorial(null);
  };

  const deleteResource = (id) => deleteResources([id]);

  // Importación masiva (JSON o "Importar Curso desde URL"): si el mismo vídeo ya
  // existe en el mismo curso se actualiza conservando su id; si no, se añade.
  const importResources = (items) => {
    const keyOf = (r) => `${r.dc_relation_isPartOf || ""}::${getYouTubeId(r) || r.id}`;
    const next = [...catalogRef.current];
    const indexByKey = new Map(next.map((r, i) => [keyOf(r), i]));
    const indexById = new Map(next.map((r, i) => [r.id, i]));
    const usedIds = new Set(next.map((r) => r.id));
    let added = 0;
    let updated = 0;

    for (const item of items) {
      const index = indexByKey.get(keyOf(item)) ?? (item.id ? indexById.get(item.id) : undefined);
      if (index !== undefined) {
        next[index] = { ...item, id: next[index].id };
        updated += 1;
        continue;
      }
      // Un recurso de catalogo.json que se había eliminado conserva su id al volver
      const base = item.id || `import-${getYouTubeId(item) || Date.now()}`;
      let id = base;
      for (let n = 2; usedIds.has(id); n += 1) id = `${base}-${n}`;
      usedIds.add(id);
      const record = { ...item, id };
      indexByKey.set(keyOf(record), next.length);
      indexById.set(id, next.length);
      next.push(record);
      added += 1;
    }

    handleSaveCatalog(next);
    return { added, updated };
  };

  // Restaurar una copia de seguridad: el catálogo pasa a ser exactamente el del archivo
  const restoreCatalog = (items) => {
    const seen = new Set();
    const next = items.map((item, index) => {
      let id = item.id || `copia-${Date.now()}-${index}`;
      while (seen.has(id)) id = `${id}-${index}`;
      seen.add(id);
      return { ...item, id };
    });
    handleSaveCatalog(next);
    setSelectedCollection("");
  };

  // Renombrar un curso: cambia dc_relation_isPartOf en todos sus recursos.
  // Si el nombre nuevo ya existe, los dos cursos se unen.
  const renameCollection = (oldName, newName) => {
    handleSaveCatalog(
      catalogRef.current.map((r) =>
        (r.dc_relation_isPartOf || "Sin colección") === oldName ? { ...r, dc_relation_isPartOf: newName } : r
      )
    );
    if (selectedCollection === oldName) setSelectedCollection(newName);
  };

  // Eliminar un curso completo con todas sus clases
  const deleteCollection = (name) => {
    deleteResources(
      catalogRef.current.filter((r) => (r.dc_relation_isPartOf || "Sin colección") === name).map((r) => r.id)
    );
    if (selectedCollection === name) setSelectedCollection("");
  };

  // Recursos de catalogo.json que tienen una versión editada en Supabase
  const editedResources = useMemo(() => {
    const upsertedIds = new Set(overrides.upserted.map((r) => r.id));
    return catalog.filter((r) => ORIGINAL_IDS.has(r.id) && upsertedIds.has(r.id));
  }, [catalog, overrides]);

  /* --------------------------------- Render --------------------------------- */

  const cardProps = (item) => ({
    item,
    loggedIn: Boolean(currentUser),
    isFavorite: validFavoriteIds.includes(item.resource.id),
    isWatchLater: validWatchLaterIds.includes(item.resource.id),
    isCompleted: validCompletedIds.includes(item.resource.id),
    onToggleFavorite: () => toggleFavorite(item.resource.id),
    onToggleWatchLater: () => toggleWatchLater(item.resource.id),
    onOpen: () => setSelectedTutorial(item.resource),
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8FA] text-slate-800">
      <NavBar
        activeTab={selectedTutorial ? null : activeTab}
        onNavigate={navigate}
        currentUser={currentUser}
        onLogin={openAuth}
        onLogout={logout}
      />

      {syncError && (
        <div role="alert" className="border-b border-[#C64863]/20 bg-[#C64863]/10">
          <div className="mx-auto flex max-w-7xl items-start justify-between gap-3 px-4 py-2.5 text-sm text-[#AD3B54] sm:px-6 lg:px-8">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError("")}
              aria-label="Cerrar aviso"
              className="shrink-0 rounded p-0.5 hover:bg-[#C64863]/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Con un tutorial abierto, en pantalla grande el detalle ocupa todo el alto
          bajo la cabecera (sin márgenes ni pie) y cada columna hace su propio scroll */}
      <main
        className={`mx-auto w-full flex-1 px-4 sm:px-6 lg:px-8 ${
          selectedTutorial ? "max-w-7xl py-6 lg:py-0" : "max-w-7xl py-8"
        }`}
      >
        {selectedTutorial ? (
          <TutorialDetail
            tutorial={selectedTutorial}
            onBack={() => setSelectedTutorial(null)}
            isLoggedIn={Boolean(currentUser)}
            onRequestLogin={openAuth}
            isFavorite={validFavoriteIds.includes(selectedTutorial.id)}
            onToggleFavorite={() => toggleFavorite(selectedTutorial.id)}
            isWatchLater={validWatchLaterIds.includes(selectedTutorial.id)}
            onToggleWatchLater={() => toggleWatchLater(selectedTutorial.id)}
            isCompleted={validCompletedIds.includes(selectedTutorial.id)}
            onToggleCompleted={() => toggleCompleted(selectedTutorial.id)}
            isAdmin={isAdmin}
            onEditTutorial={startEditing}
          />
        ) : (
          <>
            {activeTab === "inicio" && <HomeView currentUser={currentUser} onSearch={searchFromHome} />}

            {activeTab === "catalogo" && (
              <CatalogView
                mode={catalogMode}
                onModeChange={changeCatalogMode}
                searchQuery={searchQuery}
                onSearchChange={changeSearch}
                selectedCollection={selectedCollection}
                onEnterCourse={enterCourse}
                onBackToCourses={backToCourses}
                courses={courses}
                items={filteredItems}
                total={catalog.length}
                facets={facets}
                filters={filters}
                onToggleFilter={toggleFilter}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={clearAllFilters}
                cardProps={cardProps}
              />
            )}

            {activeTab === "recursos" && currentUser && (
              <MyResourcesView
                currentUser={currentUser}
                activeTab={resourcesTab}
                onTabChange={setResourcesTab}
                lists={{
                  favoritos: toItems(validFavoriteIds),
                  pendientes: toItems(validWatchLaterIds),
                  completados: toItems(validCompletedIds),
                }}
                recommendations={recommendations}
                hasRecommendationSeeds={hasRecommendationSeeds}
                cardProps={cardProps}
                onExplore={openCatalog}
              />
            )}

            {activeTab === "perfil" && currentUser && (
              <MyProfile
                currentUser={currentUser}
                onUpdateAlias={updateAlias}
                favoritesCount={validFavoriteIds.length}
                watchLaterCount={validWatchLaterIds.length}
                completedCount={validCompletedIds.length}
                onOpenResources={openResources}
                onLogout={logout}
              />
            )}

            {activeTab === "admin" && isAdmin && (
              <AdminPanel
                key={editingTutorial?.id ?? "nuevo"}
                catalog={catalog}
                originalIds={ORIGINAL_IDS}
                editedResources={editedResources}
                editing={editingTutorial}
                onUpdate={updateResource}
                onCancelEdit={cancelEditing}
                onDelete={deleteResource}
                onRestore={restoreOriginal}
                onImportCatalog={importResources}
                onRestoreCatalog={restoreCatalog}
                onRenameCollection={renameCollection}
                onDeleteCollection={deleteCollection}
              />
            )}
          </>
        )}
      </main>

      <footer className={`py-8 text-center text-xs text-slate-400 ${selectedTutorial ? "lg:hidden" : ""}`}>
        CodeLib · Biblioteca Digital de Programación · Beatriz Martín Martínez y Francisco Ferro Garrido
      </footer>

      <AuthModal isOpen={authOpen} onClose={closeAuth} currentUser={currentUser} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Barra de navegación                                                        */
/* -------------------------------------------------------------------------- */

function NavBar({ activeTab, onNavigate, currentUser, onLogin, onLogout }) {
  // "Mis Recursos" solo aparece con la sesión iniciada
  const links = [
    { id: "inicio", label: "Inicio" },
    { id: "catalogo", label: "Catálogo" },
    ...(currentUser ? [{ id: "recursos", label: "Mis Recursos" }] : []),
  ];

  const renderLinks = (className) => (
    <nav className={className} aria-label="Secciones">
      {links.map(({ id, label }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={active ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
              active
                ? "border-[#D9BAD2] bg-[#E4CDDD]/70 font-medium text-[#46416E]"
                : "border-transparent text-slate-500 hover:text-[#46416E]"
            }`}
          >
            {label}
          </button>
        );
      })}
    </nav>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-[#D9BAD2]/60 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button type="button" onClick={() => onNavigate("inicio")} className="flex items-center gap-2 text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#5782A6] to-[#726CA8] text-white">
            <Code2 className="h-4 w-4" />
          </span>
          <span className="font-semibold tracking-tight">CodeLib</span>
        </button>

        {renderLinks("hidden items-center gap-1 md:flex")}

        {currentUser ? (
          <UserMenu currentUser={currentUser} onNavigate={onNavigate} onLogout={onLogout} />
        ) : (
          <button
            type="button"
            onClick={onLogin}
            className="inline-flex items-center gap-2 rounded-lg bg-[#726CA8] px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#5E5891]"
          >
            <LogIn className="h-4 w-4" />
            <span className="hidden sm:inline">Iniciar sesión / Crear cuenta</span>
            <span className="sm:hidden">Entrar</span>
          </button>
        )}
      </div>

      {renderLinks("flex gap-1 overflow-x-auto border-t border-[#D9BAD2]/40 px-4 py-2 md:hidden")}
    </header>
  );
}

function UserMenu({ currentUser, onNavigate, onLogout }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const isAdmin = currentUser.role === "admin";

  // Cerrar al hacer clic fuera o pulsar Escape
  useEffect(() => {
    if (!open) return undefined;
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const choose = (action) => {
    setOpen(false);
    action();
  };

  const items = [
    { label: "Mi Perfil", icon: UserCircle, action: () => onNavigate("perfil") },
    { label: "Mis Recursos", icon: Library, action: () => onNavigate("recursos") },
    ...(isAdmin ? [{ label: "Panel Admin", icon: ShieldCheck, action: () => onNavigate("admin") }] : []),
    { label: "Cerrar sesión", icon: LogOut, action: onLogout, divider: true },
  ];

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-[#E4CDDD]/40"
      >
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium text-white ${
            isAdmin ? "bg-[#C64863]" : "bg-[#726CA8]"
          }`}
        >
          {getInitials(currentUser.fullName)}
        </span>
        <span className="hidden max-w-[9rem] truncate text-sm text-slate-700 sm:block">{currentUser.alias}</span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-[#D9BAD2]/60 bg-white py-1 shadow-lg shadow-slate-200/50"
        >
          <div className="px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{currentUser.alias}</p>
            <p className="truncate text-xs text-slate-500">
              {getRoleLabel(currentUser.role)} · {currentUser.email}
            </p>
          </div>
          {items.map(({ label, icon: Icon, action, divider }) => (
            <div key={label} className={divider ? "border-t border-[#D9BAD2]/40" : ""}>
              <button
                type="button"
                role="menuitem"
                onClick={() => choose(action)}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-[#E4CDDD]/30"
              >
                <Icon className="h-4 w-4 text-slate-400" />
                {label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Inicio                                                                     */
/* -------------------------------------------------------------------------- */

const ABOUT_CARDS = [
  {
    title: "El problema actual",
    text:
      "En la actualidad existe una amplia oferta de recursos gratuitos en línea para aprender a programar en plataformas como YouTube, GitHub o cuadernos interactivos, pero suelen estar dispersos en pestañas separadas.",
    icon: Shuffle,
    tone: "bg-[#5782A6]/15 text-[#5782A6]",
  },
  {
    title: "Nuestra solución",
    text:
      "CodeLib es una biblioteca digital gratuita y abierta orientada a la iniciación a la programación donde los videotutoriales y sus ficheros de código asociados se almacenan y visualizan de forma conjunta en un mismo sitio.",
    icon: Library,
    tone: "bg-[#726CA8]/15 text-[#726CA8]",
  },
  {
    title: "Aprende practicando",
    text:
      "Visualiza la clase, explora el código fuente, ábrelo en Google Colab o pruébalo directamente desde el navegador sin instalar nada.",
    icon: Rocket,
    tone: "bg-[#C64863]/15 text-[#C64863]",
  },
];

function HomeView({ currentUser, onSearch }) {
  const [query, setQuery] = useState("");
  const greeting = currentUser
    ? `Hola ${currentUser.alias}, ¿qué quieres aprender hoy?`
    : "Hola, ¿qué quieres aprender hoy?";

  return (
    <div className="space-y-14">
      {/* Cabecera con degradado y buscador */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#5782A6] via-[#726CA8] to-[#C64863] px-6 py-16 text-center text-white shadow-lg shadow-[#726CA8]/20 sm:px-12 sm:py-20">
        <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-10 h-72 w-72 rounded-full bg-[#E4CDDD]/25 blur-3xl" />

        <div className="relative mx-auto max-w-3xl">
          <p className="text-sm font-medium uppercase tracking-widest text-white/80">CodeLib</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">{greeting}</h1>
          <p className="mx-auto mt-4 max-w-xl text-white/85">
            Videotutoriales y su código fuente, juntos y listos para practicar.
          </p>

          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              onSearch(query.trim());
            }}
            className="relative mx-auto mt-10 max-w-2xl"
          >
            <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Busca un tema, un lenguaje o un autor…"
              aria-label="Buscar en el catálogo"
              className="w-full rounded-2xl border-0 bg-white py-4 pl-14 pr-32 text-base text-slate-900 shadow-xl outline-none ring-4 ring-white/20 placeholder:text-slate-400 focus:ring-white/40"
            />
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-[#C64863] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#AD3B54]"
            >
              Buscar
            </button>
          </form>
        </div>
      </section>

      {/* Motivación del proyecto */}
      <section>
        <h2 className="text-center text-2xl font-bold tracking-tight text-slate-900">¿De qué trata CodeLib?</h2>
        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {ABOUT_CARDS.map(({ title, text, icon: Icon, tone }) => (
            <article key={title} className="rounded-2xl border border-[#D9BAD2]/60 bg-white p-6">
              <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-5 font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Catálogo                                                                   */
/* -------------------------------------------------------------------------- */

function CatalogView({
  mode,
  onModeChange,
  searchQuery,
  onSearchChange,
  selectedCollection,
  onEnterCourse,
  onBackToCourses,
  courses,
  items,
  total,
  facets,
  filters,
  onToggleFilter,
  hasActiveFilters,
  onClearFilters,
  cardProps,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeCount = Object.values(filters).filter(Boolean).length;
  const showingCourses = mode === "cursos";

  return (
    <section>
      {/* Cabecera: título, modo de exploración y buscador */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Catálogo</h1>
          <p className="mt-1 text-sm text-slate-500">
            {showingCourses
              ? `${courses.length} ${courses.length === 1 ? "curso" : "cursos"} · ${total} clases`
              : `${items.length} de ${total} clases`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value)}
            aria-label="Qué quieres explorar"
            className="rounded-lg border border-[#D9BAD2]/60 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-[#726CA8] focus:ring-4 focus:ring-[#E4CDDD]"
          >
            {CATALOG_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <div className="relative sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar en el catálogo…"
              aria-label="Buscar en el catálogo"
              className="w-full rounded-lg border border-[#D9BAD2]/60 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#726CA8] focus:ring-4 focus:ring-[#E4CDDD]"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D9BAD2]/60 bg-white px-3 py-2.5 text-sm text-slate-700 lg:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filtros{activeCount > 0 && ` (${activeCount})`}
          </button>
        </div>
      </div>

      {/* Barra de curso seleccionado */}
      {selectedCollection && !showingCourses && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-[#5782A6] to-[#726CA8] px-5 py-3 text-white">
          <p className="min-w-0 text-sm">
            Viendo curso: <strong className="font-semibold">{selectedCollection}</strong>
          </p>
          <button
            type="button"
            onClick={onBackToCourses}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium transition hover:bg-white/25"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver a todos los cursos
          </button>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Menú lateral de filtros */}
        <aside className={`w-full shrink-0 lg:block lg:w-64 ${filtersOpen ? "block" : "hidden"}`}>
          <div className="space-y-6 rounded-2xl border border-[#D9BAD2]/60 bg-white p-5 lg:sticky lg:top-24">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Filtrar</h2>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#726CA8] hover:text-[#5E5891]"
                >
                  <X className="h-3.5 w-3.5" />
                  Limpiar todos los filtros
                </button>
              )}
            </div>

            <FilterGroup
              title="Lenguaje"
              options={facets.language.map(([id, count]) => ({
                value: id,
                count,
                label: <LanguageBadge language={id} size="sm" />,
              }))}
              active={filters.language}
              onToggle={(v) => onToggleFilter("language", v)}
            />
            <FilterGroup
              title="Temática"
              options={facets.subject.map(([subject, count]) => ({ value: subject, count, label: subject }))}
              active={filters.subject}
              onToggle={(v) => onToggleFilter("subject", v)}
              initialVisible={8}
            />
            <FilterGroup
              title="Idioma"
              options={facets.idioma.map(([code, count]) => ({
                value: code,
                count,
                label: LANGUAGE_NAMES[code] || code.toUpperCase(),
              }))}
              active={filters.idioma}
              onToggle={(v) => onToggleFilter("idioma", v)}
            />
            <FilterGroup
              title="Plataforma / Autor"
              options={facets.author.map(([author, count]) => ({ value: author, count, label: author }))}
              active={filters.author}
              onToggle={(v) => onToggleFilter("author", v)}
              initialVisible={6}
            />
          </div>
        </aside>

        {/* Resultados */}
        <div className="min-w-0 flex-1">
          {showingCourses ? (
            courses.length === 0 ? (
              <EmptyState title="Todavía no hay cursos" text="Ejecuta el ETL o importa un curso desde el panel de administración." />
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {courses.map((course) => (
                  <CourseCard key={course.name} course={course} onEnter={() => onEnterCourse(course.name)} />
                ))}
              </div>
            )
          ) : items.length === 0 ? (
            <EmptyState
              title="Sin resultados"
              text="Ninguna clase coincide con la búsqueda y los filtros."
              actionLabel={hasActiveFilters ? "Limpiar todos los filtros" : undefined}
              onAction={hasActiveFilters ? onClearFilters : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => (
                <ClassCard key={item.resource.id} {...cardProps(item)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function FilterGroup({ title, options, active, onToggle, initialVisible = 10 }) {
  const [expanded, setExpanded] = useState(false);
  if (options.length === 0) return null;
  // La opción activa siempre se ve, aunque esté en la parte plegada
  const visible = expanded ? [...options] : options.slice(0, initialVisible);
  if (active && !visible.some((o) => o.value === active)) {
    const activeOption = options.find((o) => o.value === active);
    if (activeOption) visible.push(activeOption);
  }

  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
      <ul className="space-y-0.5">
        {visible.map(({ value, label, count }) => {
          const isActive = active === value;
          return (
            <li key={value}>
              <button
                type="button"
                onClick={() => onToggle(value)}
                aria-pressed={isActive}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${
                  isActive
                    ? "bg-[#E4CDDD]/70 font-medium text-[#46416E] ring-1 ring-[#D9BAD2]"
                    : "text-slate-600 hover:bg-[#E4CDDD]/30"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      isActive ? "border-[#726CA8] bg-[#726CA8] text-white" : "border-[#D9BAD2] bg-white"
                    }`}
                  >
                    {isActive && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 truncate">{label}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-slate-400">({count})</span>
              </button>
            </li>
          );
        })}
      </ul>
      {options.length > initialVisible && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 px-2 text-xs font-medium text-[#726CA8] hover:text-[#5E5891]"
        >
          {expanded ? "Ver menos" : `Ver ${options.length - initialVisible} más`}
        </button>
      )}
    </div>
  );
}

function CourseCard({ course, onEnter }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#D9BAD2]/60 bg-white transition hover:-translate-y-0.5 hover:shadow-md">
      <div className={`bg-gradient-to-br ${accentFor(course.mainLang)} px-5 pb-5 pt-4 text-white`}>
        <p className="text-xs font-medium uppercase tracking-wide text-white/80">Curso</p>
        <h3 className="mt-1 line-clamp-2 text-lg font-semibold leading-snug">{course.name}</h3>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="truncate text-sm text-slate-600">{course.authors.join(", ") || "Autor desconocido"}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {course.langs.map((lang) => (
            <LanguageBadge key={lang} language={lang} size="sm" />
          ))}
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-sm text-slate-500">
          <PlayCircle className="h-4 w-4" />
          {course.count} {course.count === 1 ? "clase" : "clases"}
          {course.withCode > 0 && ` · ${course.withCode} con código`}
        </p>
        <div className="mt-auto pt-5">
          <button
            type="button"
            onClick={onEnter}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#726CA8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5E5891]"
          >
            Entrar al curso
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}

function ClassCard({
  item,
  loggedIn,
  isFavorite,
  isWatchLater,
  isCompleted,
  onToggleFavorite,
  onToggleWatchLater,
  onOpen,
  reason,
}) {
  const { resource, lang, hasCode, subjects } = item;
  const style = LANGUAGE_STYLES[lang] || LANGUAGE_STYLES.general;
  // No repetir como etiqueta el lenguaje que ya muestra la insignia
  const tags = subjects.filter((s) => normalize(s) !== lang && normalize(s) !== normalize(style.label));
  const showCompleted = loggedIn && isCompleted;

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#D9BAD2]/60 bg-white transition hover:-translate-y-0.5 hover:shadow-md">
      <div className={`h-1.5 bg-gradient-to-r ${accentFor(lang)}`} />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <LanguageBadge language={lang} size="sm" />
            {showCompleted && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#726CA8] px-2 py-0.5 text-xs font-medium text-white">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Completado
              </span>
            )}
          </div>

          {/* Iconos rápidos. Sin sesión, la estrella invita a iniciar sesión */}
          <div className="-m-1 flex shrink-0 items-center">
            {loggedIn && (
              <button
                type="button"
                onClick={onToggleWatchLater}
                aria-label={isWatchLater ? "Quitar de pendientes de ver" : "Marcar como pendiente de ver"}
                title={isWatchLater ? "Quitar de pendientes de ver" : "Pendiente de ver"}
                aria-pressed={isWatchLater}
                className={`rounded-md p-1 transition-colors ${
                  isWatchLater ? "text-[#5782A6]" : "text-[#D9BAD2] hover:text-[#5782A6]"
                }`}
              >
                <Clock className="h-5 w-5" strokeWidth={isWatchLater ? 2.6 : 2} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={
                loggedIn ? (isFavorite ? "Quitar de favoritos" : "Añadir a favoritos") : "Inicia sesión para guardar favoritos"
              }
              title={loggedIn ? (isFavorite ? "Quitar de favoritos" : "Favorito") : "Inicia sesión para guardar favoritos"}
              aria-pressed={loggedIn ? isFavorite : undefined}
              className="rounded-md p-1 text-[#D9BAD2] transition-colors hover:text-[#C64863]"
            >
              <Star className={`h-5 w-5 ${loggedIn && isFavorite ? "fill-[#C64863] text-[#C64863]" : ""}`} />
            </button>
          </div>
        </div>

        <p className="mt-3 max-w-full self-start truncate rounded-full border border-[#D9BAD2] bg-[#E4CDDD]/70 px-2 py-0.5 text-xs text-[#46416E]">
          {resource.dc_relation_isPartOf || "Sin curso"}
        </p>
        <h3 className="mt-1 line-clamp-2 font-semibold leading-snug text-slate-900">{resource.dc_title}</h3>
        <p className="mt-1 truncate text-sm text-slate-500">{resource.dc_creator}</p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.slice(0, 3).map((s) => (
            <span key={s} className={`rounded-full px-2 py-0.5 text-xs ${tagColor(s)}`}>
              {s}
            </span>
          ))}
          {!hasCode && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Solo vídeo</span>}
        </div>

        {reason && (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
            <Sparkles className="mt-px h-3.5 w-3.5 shrink-0 text-[#C64863]" />
            {reason}
          </p>
        )}

        <div className="mt-auto pt-5">
          <button
            type="button"
            onClick={onOpen}
            className="w-full rounded-lg bg-[#726CA8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5E5891]"
          >
            Ver clase
          </button>
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Mis Recursos                                                               */
/* -------------------------------------------------------------------------- */

const EMPTY_TEXTS = {
  favoritos: {
    icon: Star,
    title: "Aún no tienes favoritos",
    text: "Pulsa la estrella de cualquier clase para guardarla aquí.",
  },
  pendientes: {
    icon: Clock,
    title: "No tienes nada pendiente de ver",
    text: "Pulsa el reloj de una clase para guardarla y verla más tarde.",
  },
  completados: {
    icon: CheckCircle2,
    title: "Todavía no has completado ninguna clase",
    text: "Dentro de cada clase, pulsa «Completado» cuando la termines.",
  },
  recomendados: {
    icon: Sparkles,
    title: "Nada nuevo por ahora",
    text: "Ya tienes todo lo relacionado con tus favoritos y completados.",
  },
};

function MyResourcesView({
  currentUser,
  activeTab,
  onTabChange,
  lists,
  recommendations,
  hasRecommendationSeeds,
  cardProps,
  onExplore,
}) {
  const counts = {
    favoritos: lists.favoritos.length,
    pendientes: lists.pendientes.length,
    completados: lists.completados.length,
    recomendados: recommendations.length,
  };
  const current = RESOURCE_TABS.some((t) => t.id === activeTab) ? activeTab : "favoritos";
  const empty = EMPTY_TEXTS[current];

  const cards =
    current === "recomendados"
      ? recommendations.map(({ item, reason }) => <ClassCard key={item.resource.id} {...cardProps(item)} reason={reason} />)
      : lists[current].map((item) => <ClassCard key={item.resource.id} {...cardProps(item)} />);

  return (
    <section>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Mis Recursos</h1>
        <p className="mt-1 text-sm text-slate-500">
          Todo lo que has guardado, {currentUser.alias}, organizado en un solo sitio.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Listas de Mis Recursos"
        className="mt-6 flex gap-1 overflow-x-auto rounded-xl border border-[#D9BAD2]/60 bg-white p-1.5"
      >
        {RESOURCE_TABS.map(({ id, label, icon: Icon }) => {
          const active = current === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(id)}
              className={`flex flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                active ? "bg-[#726CA8] text-white" : "text-slate-500 hover:bg-[#E4CDDD]/30 hover:text-[#46416E]"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-[#E4CDDD]/60 text-[#46416E]"
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>

      {current === "recomendados" && (
        <p className="mt-4 text-sm text-slate-500">
          {hasRecommendationSeeds
            ? "Calculados a partir de las temáticas y cursos de tus favoritos y completados."
            : "Marca clases como favoritas o completadas para personalizar tus recomendaciones. Mientras tanto, aquí tienes unas de iniciación."}
        </p>
      )}

      <div className="mt-6" role="tabpanel">
        {cards.length === 0 ? (
          <EmptyState
            icon={empty.icon}
            title={current === "recomendados" && !hasRecommendationSeeds ? "El catálogo está vacío" : empty.title}
            text={current === "recomendados" && !hasRecommendationSeeds ? "Ejecuta el ETL para poblar la biblioteca." : empty.text}
            actionLabel="Ir al catálogo"
            onAction={onExplore}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{cards}</div>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Auxiliares                                                                 */
/* -------------------------------------------------------------------------- */

function EmptyState({ icon: Icon, title, text, actionLabel, onAction }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#D9BAD2]/60 bg-white px-6 py-14 text-center">
      {Icon && <Icon className="mx-auto h-6 w-6 text-slate-300" />}
      <p className={`font-medium text-slate-700 ${Icon ? "mt-3" : ""}`}>{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{text}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 rounded-lg bg-[#726CA8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#5E5891]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
