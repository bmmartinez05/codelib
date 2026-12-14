import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, LogIn, Mail, UserPlus, X } from "lucide-react";
import { supabase } from "../supabase";

/* -------------------------------------------------------------------------- */
/* Configuración                                                              */
/* -------------------------------------------------------------------------- */

const MIN_PASSWORD_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_ERROR = "Correo o contraseña incorrectos";

const EMPTY_LOGIN = { email: "", password: "" };
const EMPTY_REGISTER = { fullName: "", alias: "", email: "", password: "" };

/* -------------------------------------------------------------------------- */
/* Mensajes de Supabase en español                                            */
/* -------------------------------------------------------------------------- */

function translateError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  if (!message) return "Ha ocurrido un error inesperado. Inténtalo de nuevo.";
  if (message.includes("already registered") || message.includes("already been registered") || message.includes("already exists"))
    return "Ya existe una cuenta con ese correo electrónico.";
  if (message.includes("password should be at least") || message.includes("weak password"))
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (message.includes("invalid format") || message.includes("unable to validate email") || (message.includes("email address") && message.includes("invalid")))
    return "El formato del correo electrónico no es válido.";
  if (message.includes("rate limit") || message.includes("too many requests") || message.includes("for security purposes"))
    return "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.";
  if (message.includes("signups not allowed") || message.includes("signup is disabled"))
    return "El registro de cuentas nuevas está desactivado en este momento.";
  if (message.includes("failed to fetch") || message.includes("network"))
    return "No se pudo conectar con el servidor. Revisa tu conexión a internet.";
  if (message.includes("row-level security") || message.includes("permission denied"))
    return "La cuenta se ha creado, pero no se pudo guardar el perfil (permisos de la tabla «profiles»).";
  return "No se pudo completar la operación. Inténtalo de nuevo en unos segundos.";
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                 */
/* -------------------------------------------------------------------------- */

export default function AuthModal({ isOpen, onClose, currentUser }) {
  const [activeTab, setActiveTab] = useState("login");
  const [loginForm, setLoginForm] = useState(EMPTY_LOGIN);
  const [registerForm, setRegisterForm] = useState(EMPTY_REGISTER);
  const [loginError, setLoginError] = useState("");
  const [registerErrors, setRegisterErrors] = useState({});
  const [registerError, setRegisterError] = useState("");
  // Aviso tras registrarse si Supabase pide confirmar el correo
  const [registerNotice, setRegisterNotice] = useState("");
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
    setRegisterError("");
    setRegisterNotice("");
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

  /* -------------------------------- Acciones -------------------------------- */

  const handleLogin = async (e) => {
    e.preventDefault();
    if (busy) return;
    const email = loginForm.email.trim();
    const { password } = loginForm;
    if (!email || !password) {
      setLoginError("Introduce tu correo electrónico y tu contraseña.");
      return;
    }

    setBusy(true);
    setLoginError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const message = String(error.message || "").toLowerCase();
        if (message.includes("email not confirmed")) {
          setLoginError("Tienes que confirmar tu correo antes de entrar. Revisa tu bandeja de entrada.");
        } else if (message.includes("failed to fetch") || message.includes("network")) {
          setLoginError(translateError(error));
        } else {
          setLoginError(LOGIN_ERROR);
        }
        return;
      }
      onClose();
    } catch (err) {
      setLoginError(translateError(err));
    } finally {
      setBusy(false);
    }
  };

  const validateRegister = () => {
    const next = {};
    const fullName = registerForm.fullName.trim();
    const alias = registerForm.alias.trim();
    const email = registerForm.email.trim();

    if (!fullName) next.fullName = "Introduce tu nombre y apellidos.";
    else if (fullName.split(/\s+/).length < 2) next.fullName = "Escribe al menos un nombre y un apellido.";

    if (!alias) next.alias = "Introduce un alias.";
    else if (alias.length > 30) next.alias = "El alias no puede superar los 30 caracteres.";

    if (!email) next.email = "Introduce tu correo electrónico.";
    else if (!EMAIL_PATTERN.test(email)) next.email = "El formato del correo no es válido.";

    if (!registerForm.password) next.password = "Introduce una contraseña.";
    else if (registerForm.password.length < MIN_PASSWORD_LENGTH)
      next.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;

    setRegisterErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (busy) return;
    setRegisterError("");
    setRegisterNotice("");
    if (!validateRegister()) return;

    const email = registerForm.email.trim();
    const fullName = registerForm.fullName.trim().replace(/\s+/g, " ");
    const alias = registerForm.alias.trim();

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email, password: registerForm.password });
      if (error) {
        setRegisterError(translateError(error));
        return;
      }

      // Si el correo ya está registrado, Supabase puede devolver un usuario sin
      // identidades en lugar de un error (para no revelar qué correos existen)
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setRegisterError("Ya existe una cuenta con ese correo electrónico.");
        return;
      }

      if (data?.user) {
        const { error: profileError } = await supabase.from("profiles").upsert({
          id: data.user.id,
          email,
          full_name: fullName,
          alias,
          role: "estudiante",
          favs: [],
          later: [],
          done: [],
        });

        // Sin sesión (Supabase pide confirmar el correo) la tabla puede rechazar la
        // escritura: se avisa al usuario de que confirme su correo
        if (!data.session) {
          setRegisterNotice(
            `Te hemos enviado un correo a ${email}. Ábrelo y pulsa el enlace de confirmación; después ya podrás iniciar sesión.`
          );
          setRegisterForm(EMPTY_REGISTER);
          return;
        }

        if (profileError) {
          setRegisterError(translateError(profileError));
          return;
        }
      }

      onClose();
    } catch (err) {
      setRegisterError(translateError(err));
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
    setRegisterError("");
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
              {currentUser
                ? `Sesión actual: ${currentUser.alias || currentUser.email}`
                : "Entra con tu cuenta o crea una nueva."}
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
                {busy ? "Entrando…" : "Entrar"}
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
          ) : registerNotice ? (
            <div className="space-y-4 py-2 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#5782A6]/15 text-[#3F6382]">
                <Mail className="h-6 w-6" />
              </span>
              <h3 className="font-semibold text-slate-900">Confirma tu correo</h3>
              <p role="status" className="text-sm text-slate-600">
                {registerNotice}
              </p>
              <button
                type="button"
                onClick={() => {
                  setRegisterNotice("");
                  setActiveTab("login");
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#726CA8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5E5891]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Ir a Iniciar sesión
              </button>
            </div>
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

              {registerError && <FieldError>{registerError}</FieldError>}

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
                  {busy ? "Creando cuenta…" : "Crear cuenta"}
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
