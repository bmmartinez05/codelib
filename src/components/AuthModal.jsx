import { useEffect, useRef, useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, LogIn, UserPlus, X } from "lucide-react";

/* -------------------------------------------------------------------------- */
/* Configuración                                                              */
/* -------------------------------------------------------------------------- */

const MIN_PASSWORD_LENGTH = 4;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_ERROR = "Correo o contraseña incorrectos";

const EMPTY_LOGIN = { email: "", password: "" };
const EMPTY_REGISTER = { fullName: "", alias: "", email: "", password: "" };

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                 */
/* -------------------------------------------------------------------------- */

// Correo comparable: sin espacios y en minúsculas
function normalizeEmail(email) {
  return String(email || "").replace(/\s+/g, "").toLowerCase();
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return toHex(bytes);
}

/**
 * Hash de la contraseña con su sal: las cuentas nuevas nunca guardan la contraseña en claro.
 * Usa SHA-256 (Web Crypto, disponible en https y en localhost). Si el navegador
 * no lo ofrece, recurre a un hash simple no criptográfico.
 */
async function hashPassword(password, salt) {
  const text = `${salt}:${password}`;
  if (window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return `sha256:${toHex(digest)}`;
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a:${hash.toString(16)}`;
}

// ¿Coincide la contraseña con la del perfil? Los perfiles por defecto guardan
// `password` en claro; las cuentas creadas aquí, `passwordHash` + `passwordSalt`.
async function passwordMatches(profile, password) {
  if (!profile) return false;
  if (profile.passwordHash && profile.passwordSalt) {
    return (await hashPassword(password, profile.passwordSalt)) === profile.passwordHash;
  }
  return typeof profile.password === "string" && profile.password === password;
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                 */
/* -------------------------------------------------------------------------- */

export default function AuthModal({
  isOpen,
  onClose,
  profiles = [],
  currentUser,
  onSelectUser,
  onRegister,
  onRegisterUser, // nombre anterior de `onRegister`, por compatibilidad
}) {
  const register = onRegister || onRegisterUser;

  const [activeTab, setActiveTab] = useState("login");
  const [loginForm, setLoginForm] = useState(EMPTY_LOGIN);
  const [registerForm, setRegisterForm] = useState(EMPTY_REGISTER);
  const [loginError, setLoginError] = useState("");
  const [registerErrors, setRegisterErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef(null);
  const loginEmailRef = useRef(null);
  const registerNameRef = useRef(null);

  // Al cerrar se vacían los formularios: la próxima vez se abre limpio y en "Iniciar sesión"
  useEffect(() => {
    if (isOpen) return;
    setActiveTab("login");
    setLoginForm(EMPTY_LOGIN);
    setRegisterForm(EMPTY_REGISTER);
    setLoginError("");
    setRegisterErrors({});
    setShowPassword(false);
    setBusy(false);
  }, [isOpen]);

  // Escape para cerrar y bloqueo del scroll de fondo
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, onClose]);

  // Foco en el primer campo de la pestaña visible
  useEffect(() => {
    if (!isOpen) return;
    const target = activeTab === "login" ? loginEmailRef.current : registerNameRef.current;
    (target || dialogRef.current)?.focus();
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const findByEmail = (email) => profiles.find((p) => normalizeEmail(p.email) === normalizeEmail(email));

  /* -------------------------------- Acciones -------------------------------- */

  const handleLogin = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!normalizeEmail(loginForm.email) || !loginForm.password) {
      setLoginError("Introduce tu correo electrónico y tu contraseña.");
      return;
    }
    setBusy(true);
    try {
      const profile = findByEmail(loginForm.email);
      // Mismo mensaje si el correo no existe o si la contraseña no coincide
      if (!(await passwordMatches(profile, loginForm.password))) {
        setLoginError(LOGIN_ERROR);
        return;
      }
      onSelectUser(profile);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const validateRegister = () => {
    const next = {};
    const fullName = registerForm.fullName.trim();
    const alias = registerForm.alias.trim();
    const email = normalizeEmail(registerForm.email);

    if (!fullName) next.fullName = "Introduce tu nombre y apellidos.";
    else if (fullName.split(/\s+/).length < 2) next.fullName = "Escribe al menos un nombre y un apellido.";

    if (!alias) next.alias = "Introduce un alias.";
    else if (alias.length > 30) next.alias = "El alias no puede superar los 30 caracteres.";

    if (!email) next.email = "Introduce tu correo electrónico.";
    else if (!EMAIL_PATTERN.test(email)) next.email = "El formato del correo no es válido.";
    else if (findByEmail(email)) next.email = "Este correo electrónico ya está registrado.";

    if (!registerForm.password) next.password = "Introduce una contraseña.";
    else if (registerForm.password.length < MIN_PASSWORD_LENGTH)
      next.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;

    setRegisterErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (busy || !validateRegister()) return;
    setBusy(true);
    try {
      const passwordSalt = randomSalt();
      const passwordHash = await hashPassword(registerForm.password, passwordSalt);
      // Las cuentas creadas aquí siempre son de estudiante; App la guarda y abre la sesión
      register?.({
        id: `user-${Date.now()}`,
        fullName: registerForm.fullName.trim().replace(/\s+/g, " "),
        alias: registerForm.alias.trim(),
        email: normalizeEmail(registerForm.email),
        role: "estudiante",
        passwordHash,
        passwordSalt,
        createdAt: new Date().toISOString(),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const updateLogin = (field) => (e) => {
    setLoginForm((prev) => ({ ...prev, [field]: e.target.value }));
    setLoginError("");
  };

  const updateRegister = (field) => (e) => {
    setRegisterForm((prev) => ({ ...prev, [field]: e.target.value }));
    setRegisterErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const inputClass = (hasError) =>
    `w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition focus:ring-4 ${
      hasError
        ? "border-[#C64863]/60 focus:border-[#C64863] focus:ring-[#C64863]/20"
        : "border-[#D9BAD2] focus:border-[#726CA8] focus:ring-[#E4CDDD]"
    }`;

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-[#46416E]"
    >
      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  /* --------------------------------- Render --------------------------------- */

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl"
      >
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-[#D9BAD2]/60 px-6 pb-4 pt-5">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-slate-900">
              Tu cuenta en CodeLib UGR
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {currentUser ? `Sesión actual: ${currentUser.alias}` : "Las cuentas se guardan en este navegador."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-[#E4CDDD]/40 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pestañas */}
        <div className="flex gap-1 border-b border-[#D9BAD2]/60 p-1.5" role="tablist">
          {[
            { id: "login", label: "Iniciar sesión", icon: LogIn },
            { id: "register", label: "Crear cuenta", icon: UserPlus },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active ? "bg-[#E4CDDD]/70 text-[#46416E]" : "text-slate-500 hover:bg-[#E4CDDD]/30 hover:text-slate-700"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        <div className="overflow-y-auto px-6 py-5" role="tabpanel">
          {activeTab === "login" ? (
            <form onSubmit={handleLogin} noValidate className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Correo electrónico</span>
                <input
                  ref={loginEmailRef}
                  type="email"
                  value={loginForm.email}
                  onChange={updateLogin("email")}
                  autoComplete="email"
                  placeholder="nombre@correo.es"
                  className={inputClass(Boolean(loginError))}
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Contraseña</span>
                <span className="relative block">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={loginForm.password}
                    onChange={updateLogin("password")}
                    autoComplete="current-password"
                    className={`${inputClass(Boolean(loginError))} pr-10`}
                  />
                  {passwordToggle}
                </span>
              </label>

              {loginError && <FieldError>{loginError}</FieldError>}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#726CA8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5E5891] disabled:opacity-70"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                Entrar
              </button>

              <p className="text-center text-sm text-slate-500">
                ¿No tienes cuenta?{" "}
                <button
                  type="button"
                  onClick={() => setActiveTab("register")}
                  className="font-medium text-[#726CA8] hover:text-[#5E5891]"
                >
                  Crea una
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRegister} noValidate className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Nombre y apellidos <span className="text-[#C64863]">*</span>
                </span>
                <input
                  ref={registerNameRef}
                  value={registerForm.fullName}
                  onChange={updateRegister("fullName")}
                  autoComplete="name"
                  placeholder="Laura Gómez Pérez"
                  className={inputClass(Boolean(registerErrors.fullName))}
                />
                {registerErrors.fullName && <FieldError>{registerErrors.fullName}</FieldError>}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Alias <span className="text-[#C64863]">*</span>
                </span>
                <input
                  value={registerForm.alias}
                  onChange={updateRegister("alias")}
                  maxLength={30}
                  autoComplete="nickname"
                  placeholder="Laura"
                  className={inputClass(Boolean(registerErrors.alias))}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Nombre por el que la biblioteca se dirigirá a ti
                </span>
                {registerErrors.alias && <FieldError>{registerErrors.alias}</FieldError>}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Correo electrónico <span className="text-[#C64863]">*</span>
                </span>
                <input
                  type="email"
                  value={registerForm.email}
                  onChange={updateRegister("email")}
                  autoComplete="email"
                  placeholder="nombre@correo.es"
                  className={inputClass(Boolean(registerErrors.email))}
                />
                {registerErrors.email && <FieldError>{registerErrors.email}</FieldError>}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Contraseña <span className="text-[#C64863]">*</span>
                </span>
                <span className="relative block">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={registerForm.password}
                    onChange={updateRegister("password")}
                    autoComplete="new-password"
                    className={`${inputClass(Boolean(registerErrors.password))} pr-10`}
                  />
                  {passwordToggle}
                </span>
                <span className="mt-1 block text-xs text-slate-500">Mínimo {MIN_PASSWORD_LENGTH} caracteres.</span>
                {registerErrors.password && <FieldError>{registerErrors.password}</FieldError>}
              </label>

              <div className="flex justify-end gap-3 border-t border-[#D9BAD2]/40 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#D9BAD2] px-4 py-2 text-sm font-medium text-slate-600 hover:bg-[#E4CDDD]/30"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#726CA8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#5E5891] disabled:opacity-70"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                  Crear cuenta y entrar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldError({ children }) {
  return (
    <span role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-[#C64863]">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      {children}
    </span>
  );
}
