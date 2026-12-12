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
import catalogoData from "./data/catalogo.json";
import {
  describeReason,
  getInitials,
  getRecommendations,
  getRoleLabel,
  getStarterTutorials,
  normalize,
} from "./utils/catalogUtils";

/* -------------------------------------------------------------------------- */
/* Persistencia en localStorage                                               */
/* -------------------------------------------------------------------------- */

const PROFILES_KEY = "codelib_profiles";
const CURRENT_USER_KEY = "codelib_current_user_id";
const favoritesKey = (userId) => `codelib_favs_${userId}`;
// Listas de seguimiento por usuario: "Pendiente de ver" y "Completado"
const watchLaterKey = (userId) => `codelib_later_${userId}`;
const completedKey = (userId) => `codelib_done_${userId}`;
// Nombres de la versión anterior: se leen una vez para no perder lo ya marcado
const LEGACY_KEYS = new Map([
  [watchLaterKey, (userId) => `codelib_watchlater_${userId}`],
  [completedKey, (userId) => `codelib_completed_${userId}`],
]);
const TRACKING_KEYS = [favoritesKey, watchLaterKey, completedKey];
const CUSTOM_RESOURCES_KEY = "codelib-recursos-admin";
// Versiones editadas por un administrador de recursos que vienen del ETL
// ({ id: registro completo }). Tienen prioridad sobre catalogo.json.
const EDITED_RESOURCES_KEY = "codelib-recursos-editados";
// IDs de recursos de catalogo.json eliminados desde el panel (no se borran del
// archivo: se ocultan; restaurar una copia de seguridad puede recuperarlos)
const HIDDEN_RESOURCES_KEY = "codelib-recursos-ocultos";
const ORIGINAL_IDS = new Set(catalogoData.map((r) => r.id));

// Cuentas por defecto: se fusionan siempre con las guardadas, así que estas dos
// funcionan siempre al iniciar sesión. La contraseña va en claro solo porque son
// cuentas de prueba; las creadas desde "Crear cuenta" guardan un hash con sal.
const DEFAULT_PROFILES = [
  {
    id: "default-admin",
    fullName: "Administrador Biblioteca",
    alias: "Admin",
    email: "admin@codelib.es",
    password: "1234",
    role: "admin",
  },
  {
    id: "default-student",
    fullName: "Estudiante prueba",
    alias: "Estudiante",
    email: "estudiante@codelib.es",
    password: "1234",
    role: "estudiante",
  },
];

// Pestañas internas de "Mis Recursos"
const RESOURCE_TABS = [
  { id: "favoritos", label: "Favoritos", icon: Star },
  { id: "pendientes", label: "Pendientes de ver", icon: Clock },
  { id: "completados", label: "Completados", icon: CheckCircle2 },
  { id: "recomendados", label: "Recomendados", icon: Sparkles },
];

// localStorage puede fallar (modo privado, cuota llena...): nunca rompemos la app
function loadFromStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveToStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin persistencia: la app sigue funcionando en memoria */
  }
}

const emailKey = (email) => String(email || "").replace(/\s+/g, "").toLowerCase();

// Une DEFAULT_PROFILES con los perfiles guardados, sin duplicados por correo.
// Las cuentas por defecto conservan siempre su id, correo, contraseña y rol
// (si el usuario les cambió el alias, se respeta). El resto se mantiene tal cual.
function mergeWithDefaults(stored) {
  const list = Array.isArray(stored) ? stored.filter((p) => p && p.id && p.email) : [];
  const defaultEmails = new Set(DEFAULT_PROFILES.map((p) => emailKey(p.email)));
  const merged = DEFAULT_PROFILES.map((def) => {
    const saved = list.find((p) => p.id === def.id && emailKey(p.email) === emailKey(def.email));
    return saved?.alias ? { ...def, alias: saved.alias } : def;
  });
  const seen = new Set(defaultEmails);
  for (const p of list) {
    const key = emailKey(p.email);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(p);
  }
  return merged;
}

function loadProfiles() {
  const merged = mergeWithDefaults(loadFromStorage(PROFILES_KEY, []));
  saveToStorage(PROFILES_KEY, merged);
  return merged;
}

// Sin sesión guardada (o con un id que ya no existe) se navega como invitado
function loadCurrentUserId(profiles) {
  let storedId = null;
  try {
    storedId = window.localStorage.getItem(CURRENT_USER_KEY);
  } catch {
    /* ignorado */
  }
  return profiles.some((p) => p.id === storedId) ? storedId : null;
}

// Al cerrar sesión la clave se borra de localStorage
function saveCurrentUserId(id) {
  try {
    if (id) window.localStorage.setItem(CURRENT_USER_KEY, id);
    else window.localStorage.removeItem(CURRENT_USER_KEY);
  } catch {
    /* ignorado */
  }
}

function loadIdList(key, userId) {
  if (!userId) return [];
  let list = loadFromStorage(key(userId), null);
  const legacy = LEGACY_KEYS.get(key);
  if (list === null && legacy) {
    list = loadFromStorage(legacy(userId), []);
    if (Array.isArray(list) && list.length) saveToStorage(key(userId), list);
  }
  return Array.isArray(list) ? list : [];
}

const loadFavorites = (userId) => loadIdList(favoritesKey, userId);
const loadWatchLater = (userId) => loadIdList(watchLaterKey, userId);
const loadCompleted = (userId) => loadIdList(completedKey, userId);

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
  // Perfiles y sesión
  const [profiles, setProfiles] = useState(loadProfiles);
  const [currentUserId, setCurrentUserId] = useState(() => loadCurrentUserId(profiles));
  const currentUser = profiles.find((p) => p.id === currentUserId) || null;
  const isAdmin = currentUser?.role === "admin";

  // Favoritos del usuario activo (cada perfil tiene su propia clave)
  const [favorites, setFavorites] = useState(() => loadFavorites(currentUserId));
  const [watchLater, setWatchLater] = useState(() => loadWatchLater(currentUserId));
  const [completed, setCompleted] = useState(() => loadCompleted(currentUserId));

  // Catálogo = datos del ETL (con las ediciones de los administradores aplicadas)
  // + recursos añadidos por administradores
  const [customResources, setCustomResources] = useState(() => {
    const stored = loadFromStorage(CUSTOM_RESOURCES_KEY, []);
    return Array.isArray(stored) ? stored : [];
  });
  const [editedResources, setEditedResources] = useState(() => {
    const stored = loadFromStorage(EDITED_RESOURCES_KEY, {});
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  });
  const [hiddenIds, setHiddenIds] = useState(() => {
    const stored = loadFromStorage(HIDDEN_RESOURCES_KEY, []);
    return Array.isArray(stored) ? stored : [];
  });
  const catalog = useMemo(() => {
    const hidden = new Set(hiddenIds);
    return [
      ...catalogoData.filter((r) => !hidden.has(r.id)).map((r) => editedResources[r.id] || r),
      ...customResources.filter((r) => !ORIGINAL_IDS.has(r.id)),
    ];
  }, [customResources, editedResources, hiddenIds]);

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

  useEffect(() => {
    saveToStorage(PROFILES_KEY, profiles);
  }, [profiles]);

  useEffect(() => {
    saveToStorage(CUSTOM_RESOURCES_KEY, customResources);
  }, [customResources]);

  useEffect(() => {
    saveToStorage(EDITED_RESOURCES_KEY, editedResources);
  }, [editedResources]);

  useEffect(() => {
    saveToStorage(HIDDEN_RESOURCES_KEY, hiddenIds);
  }, [hiddenIds]);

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

  const toggleFavorite = (id) => {
    if (!currentUser) {
      openAuth();                       // sin sesión, la estrella invita a entrar
      return;
    }
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
      saveToStorage(favoritesKey(currentUser.id), next);
      return next;
    });
  };

  // Añade o quita un recurso de una lista de seguimiento del usuario activo
  const toggleInList = (setter, key, id) => {
    if (!currentUser) {
      openAuth();
      return;
    }
    setter((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveToStorage(key(currentUser.id), next);
      return next;
    });
  };
  const toggleWatchLater = (id) => toggleInList(setWatchLater, watchLaterKey, id);
  const toggleCompleted = (id) => toggleInList(setCompleted, completedKey, id);

  // Carga las tres listas de un perfil (o las vacía al cerrar sesión)
  const loadTracking = (userId) => {
    setFavorites(loadFavorites(userId));
    setWatchLater(loadWatchLater(userId));
    setCompleted(loadCompleted(userId));
  };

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

  // Iniciar sesión o cambiar de cuenta: se cargan los favoritos de ese perfil.
  // Se queda en la vista actual (p. ej. si se entró desde la estrella de una tarjeta).
  const selectUser = (profile) => {
    const id = typeof profile === "string" ? profile : profile?.id;
    if (!id) return;
    setCurrentUserId(id);
    saveCurrentUserId(id);
    loadTracking(id);
  };

  // Cuenta nueva desde "Crear cuenta": siempre estudiante. Se guarda (el efecto de
  // `profiles` la persiste en localStorage) y se inicia sesión automáticamente.
  const registerUser = (newUser) => {
    const user = { ...newUser, email: emailKey(newUser.email), role: "estudiante" };
    if (profiles.some((p) => emailKey(p.email) === user.email)) return;
    setProfiles((prev) => [...prev, user]);
    setCurrentUserId(user.id);
    saveCurrentUserId(user.id);
    loadTracking(user.id);
  };

  const logout = () => {
    setCurrentUserId(null);
    saveCurrentUserId(null);
    loadTracking(null);
    goTo("inicio");
  };

  const updateAlias = (alias) => {
    if (!currentUser) return;
    setProfiles((prev) => prev.map((p) => (p.id === currentUser.id ? { ...p, alias } : p)));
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

  // Guarda la edición: los del ETL como versión editada, los propios en su lista.
  // Si se editó desde "Editar este recurso", se vuelve al tutorial ya actualizado;
  // si se editó desde el propio panel ({ stayInPanel: true }), se sigue en el panel.
  const updateResource = (record, { stayInPanel = false } = {}) => {
    if (ORIGINAL_IDS.has(record.id)) {
      setEditedResources((prev) => ({ ...prev, [record.id]: record }));
    } else {
      setCustomResources((prev) => prev.map((r) => (r.id === record.id ? record : r)));
    }
    setEditingTutorial(null);
    if (!stayInPanel) setSelectedTutorial(record);
  };

  const restoreOriginal = (id) => {
    setEditedResources((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  // Eliminar recursos: los añadidos desde la web se borran; los de catalogo.json se
  // ocultan (y se descarta su versión editada). En ambos casos se quitan de las
  // listas (favoritos, pendientes, completados) de todos los perfiles.
  const deleteResources = (ids) => {
    const toDelete = new Set(ids);
    if (toDelete.size === 0) return;
    const originals = ids.filter((id) => ORIGINAL_IDS.has(id));
    setCustomResources((prev) => prev.filter((r) => !toDelete.has(r.id)));
    if (originals.length) {
      setHiddenIds((prev) => [...new Set([...prev, ...originals])]);
      setEditedResources((prev) => {
        const next = { ...prev };
        for (const id of originals) delete next[id];
        return next;
      });
    }
    if (selectedTutorial && toDelete.has(selectedTutorial.id)) setSelectedTutorial(null);
    for (const p of profiles) {
      for (const key of TRACKING_KEYS) {
        const list = loadIdList(key, p.id);
        if (list.some((f) => toDelete.has(f))) {
          saveToStorage(key(p.id), list.filter((f) => !toDelete.has(f)));
        }
      }
    }
    const keep = (prev) => prev.filter((f) => !toDelete.has(f));
    setFavorites(keep);
    setWatchLater(keep);
    setCompleted(keep);
  };

  const deleteResource = (id) => deleteResources([id]);

  // Importación masiva (JSON o "Importar Curso desde URL"): si el mismo vídeo ya
  // existe en el mismo curso se actualiza conservando su id; si no, se añade.
  const importResources = (items) => {
    const keyOf = (r) => `${r.dc_relation_isPartOf || ""}::${getYouTubeId(r) || r.id}`;
    const byKey = new Map(catalog.map((r) => [keyOf(r), r]));
    const byId = new Map(catalog.map((r) => [r.id, r]));
    const usedIds = new Set(catalog.map((r) => r.id));
    const edits = {};
    const customUpdates = new Map();
    const additions = [];
    let added = 0;
    let updated = 0;

    // Un recurso de catalogo.json que se había eliminado vuelve si se importa de nuevo
    const hidden = new Set(hiddenIds);
    const revived = [];

    for (const item of items) {
      if (item.id && hidden.has(item.id) && ORIGINAL_IDS.has(item.id)) {
        edits[item.id] = item;
        revived.push(item.id);
        added += 1;
        continue;
      }
      const existing = byKey.get(keyOf(item)) || (item.id && byId.get(item.id));
      if (existing) {
        const record = { ...item, id: existing.id };
        if (ORIGINAL_IDS.has(existing.id)) edits[existing.id] = record;
        else customUpdates.set(existing.id, record);
        updated += 1;
        continue;
      }
      const base = item.id || `import-${getYouTubeId(item) || Date.now()}`;
      let id = base;
      for (let n = 2; usedIds.has(id); n += 1) id = `${base}-${n}`;
      usedIds.add(id);
      const record = { ...item, id };
      byKey.set(keyOf(record), record);
      additions.push(record);
      added += 1;
    }

    if (Object.keys(edits).length) setEditedResources((prev) => ({ ...prev, ...edits }));
    if (revived.length) setHiddenIds((prev) => prev.filter((id) => !revived.includes(id)));
    setCustomResources((prev) => [...prev.map((r) => customUpdates.get(r.id) || r), ...additions]);
    return { added, updated };
  };

  // Restaurar una copia de seguridad: el catálogo pasa a ser exactamente el del archivo.
  // Los recursos de catalogo.json que no están en la copia se ocultan; los que están,
  // se guardan como versión editada solo si cambian respecto al original.
  const restoreCatalog = (items) => {
    const originalsById = new Map(catalogoData.map((r) => [r.id, r]));
    const seen = new Set();
    const edits = {};
    const customs = [];
    items.forEach((item, index) => {
      let id = item.id || `copia-${Date.now()}-${index}`;
      while (seen.has(id)) id = `${id}-${index}`;
      seen.add(id);
      const record = { ...item, id };
      if (originalsById.has(id)) {
        if (JSON.stringify(originalsById.get(id)) !== JSON.stringify(record)) edits[id] = record;
      } else {
        customs.push(record);
      }
    });
    setEditedResources(edits);
    setCustomResources(customs);
    setHiddenIds(catalogoData.filter((r) => !seen.has(r.id)).map((r) => r.id));
    setSelectedCollection("");
  };

  // Renombrar un curso: cambia dc_relation_isPartOf en todos sus recursos
  // (en los del ETL se guarda como versión editada). Si el nombre ya existe, se unen.
  const renameCollection = (oldName, newName) => {
    setCustomResources((prev) =>
      prev.map((r) => (r.dc_relation_isPartOf === oldName ? { ...r, dc_relation_isPartOf: newName } : r))
    );
    setEditedResources((prev) => {
      const next = { ...prev };
      for (const original of catalogoData) {
        const current = next[original.id] || original;
        if (current.dc_relation_isPartOf === oldName) {
          next[original.id] = { ...current, dc_relation_isPartOf: newName };
        }
      }
      return next;
    });
    if (selectedCollection === oldName) setSelectedCollection(newName);
  };

  // Eliminar un curso completo con todas sus clases
  const deleteCollection = (name) => {
    const items = catalog.filter((r) => (r.dc_relation_isPartOf || "Sin colección") === name);
    deleteResources(items.map((r) => r.id));
    if (selectedCollection === name) setSelectedCollection("");
  };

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
                editedResources={catalog.filter((r) => editedResources[r.id])}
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
        · CodeLib · Biblioteca Digital de Programación · Beatriz Martín y Francisco Ferro ·
      </footer>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        profiles={profiles}
        currentUser={currentUser}
        onSelectUser={selectUser}
        onRegister={registerUser}
      />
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
          <span className="font-semibold tracking-tight">CodeLib </span>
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
          <p className="text-sm font-medium uppercase tracking-widest text-white/80">CodeLib </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">{greeting}</h1>
          <p className="mx-auto mt-4 max-w-xl text-white/85">
            Videotutoriales junto con su código fuente listos para practicar.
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
              placeholder="Busca un tema, autor…"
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
