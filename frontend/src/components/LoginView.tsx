import { useRef, useState, type FormEvent } from "react";

import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { useAuthStore } from "../stores/authStore";
import { getFavoritesStore } from "../stores/favoritesStore";
import { showToast } from "../stores/toastStore";
import { handleTabListKeyDown } from "../utils/tablist";
import { SoundVaultLogo } from "./Icons";
import RouteLink from "./RouteLink";

type AuthMode = "login" | "register";
const AUTH_TABS: readonly AuthMode[] = ["login", "register"];

function resolveAuthErrorMessage(error: unknown, mode: AuthMode): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) {
      return "Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.";
    }
    if (error.status === 409) {
      return "Ya existe una cuenta registrada con ese correo.";
    }
    if (error.status === 429) {
      return "Demasiados intentos en poco tiempo. Espera unos minutos antes de reintentar.";
    }
    if (error.status === 400) {
      return error.message || "Revisa que el correo y la contraseña (mínimo 12 caracteres) sean válidos.";
    }
    return error.message;
  }
  return mode === "login"
    ? "No se pudo conectar para iniciar sesión. Comprueba tu conexión e inténtalo de nuevo."
    : "No se pudo crear la cuenta. Comprueba tu conexión e inténtalo de nuevo.";
}

export default function LoginView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const auth = useAuthStore();
  const [mode, setMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<"displayName" | "email" | "password" | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const displayNameRef = useRef<HTMLInputElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const handleLogout = (): void => {
    setBusy(true);
    setError(null);
    setStatus(null);
    void getAuthService().logout().then(() => {
      getFavoritesStore().clear();
      setStatus("Sesión cerrada correctamente.");
    }).catch((logoutError: unknown) => {
      setError(resolveAuthErrorMessage(logoutError, "login"));
    }).finally(() => setBusy(false));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (mode === "register" && trimmedName.length === 0) {
      setInvalidField("displayName");
      setError("Introduce un nombre visible para tu perfil.");
      displayNameRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setInvalidField("email");
      setError("Introduce un correo electrónico válido.");
      emailRef.current?.focus();
      return;
    }
    if (mode === "register" && password.length < 12) {
      setInvalidField("password");
      setError("La contraseña debe tener al menos 12 caracteres.");
      passwordRef.current?.focus();
      return;
    }
    if (mode === "login" && password.length === 0) {
      setInvalidField("password");
      setError("Introduce tu contraseña.");
      passwordRef.current?.focus();
      return;
    }

    setBusy(true);
    setError(null);
    setInvalidField(null);
    setStatus(null);

    const request = mode === "login"
      ? getAuthService().login({ email: trimmedEmail, password })
      : getAuthService().register({
        email: trimmedEmail,
        password,
        displayName: trimmedName,
      });

    void request.then(() => {
      setPassword("");
      void getFavoritesStore().hydrate(true);
      const nextParam = typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
      const safeNext = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
        ? nextParam
        : "/";
      navigate(safeNext);
    }).catch((requestError: unknown) => {
      setError(resolveAuthErrorMessage(requestError, mode));
    }).finally(() => setBusy(false));
  };

  const handleCopyEmail = (): void => {
    const value = auth.user?.email;
    if (!value) {
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(() => {
        showToast("Correo copiado.");
      }).catch(() => {
        setError("No se pudo copiar automáticamente. Selecciona tu correo y cópialo manualmente.");
      });
      return;
    }
    setError("Tu navegador no permite copiar automáticamente. Selecciona tu correo y cópialo manualmente.");
  };

  if (auth.status === "authenticated" && auth.user) {
    return (
      <section className="auth-view" aria-labelledby="account-heading">
        <div className="auth-brand-header">
          <span className="brand-mark" aria-hidden="true">
            <SoundVaultLogo size={34} />
          </span>
          <span>SoundVault</span>
        </div>
        <h1 id="account-heading">Tu cuenta</h1>
        <p className="section-description">
          Has iniciado sesión como <strong>{auth.user.displayName}</strong>.
        </p>
        <div className="account-id-card">
          <span className="account-id-label">Correo para invitaciones</span>
          <div className="account-id-row">
            <code className="account-id-value">{auth.user.email}</code>
            <button
              type="button"
              className="button button-secondary"
              onClick={handleCopyEmail}
            >
              Copiar correo
            </button>
          </div>
          <small className="field-hint">
            Comparte este correo para que te inviten a playlists colaborativas.
          </small>
        </div>
        {status && <p className="notice" role="status">{status}</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <div className="form-actions">
          <RouteLink href="/library" navigate={navigate} className="button button-primary">
            Ir a Biblioteca
          </RouteLink>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={handleLogout}
          >
            {busy ? "Cerrando…" : "Cerrar sesión"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-view" aria-labelledby="auth-heading">
      <div className="auth-brand-header">
        <span className="brand-mark" aria-hidden="true">
          <SoundVaultLogo size={34} />
        </span>
        <span>SoundVault</span>
      </div>
      <h1 id="auth-heading">{mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</h1>
      <p className="section-description">
        Sincroniza favoritos, historial de escucha, playlists colaborativas y letras personalizadas.
      </p>

      {auth.status === "unavailable" && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>No se pudo conectar con el servidor de autenticación. Comprueba tu conexión.</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void getAuthService().refresh()}
          >
            Reintentar
          </button>
        </div>
      )}

      <div
        className="search-source-tabs auth-mode-tabs"
        role="tablist"
        aria-label="Opciones de acceso"
        onKeyDown={(event) => handleTabListKeyDown(event, AUTH_TABS, mode, (next) => {
          setMode(next);
          setError(null);
          setStatus(null);
          setInvalidField(null);
        })}
      >
        <button
          type="button"
          id="auth-tab-login"
          role="tab"
          aria-selected={mode === "login"}
          aria-controls="auth-panel-form"
          tabIndex={mode === "login" ? 0 : -1}
          className={mode === "login" ? "source-tab active" : "source-tab"}
          onClick={() => {
            setMode("login");
            setError(null);
            setStatus(null);
            setInvalidField(null);
          }}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          id="auth-tab-register"
          role="tab"
          aria-selected={mode === "register"}
          aria-controls="auth-panel-form"
          tabIndex={mode === "register" ? 0 : -1}
          className={mode === "register" ? "source-tab active" : "source-tab"}
          onClick={() => {
            setMode("register");
            setError(null);
            setStatus(null);
            setInvalidField(null);
          }}
        >
          Crear cuenta
        </button>
      </div>

      <div
        key={mode}
        id="auth-panel-form"
        role="tabpanel"
        aria-labelledby={mode === "login" ? "auth-tab-login" : "auth-tab-register"}
        className="tab-panel-view"
      >
        <form className="playlist-create-form auth-form" onSubmit={handleSubmit} noValidate>
          {mode === "register" && (
            <label htmlFor="auth-display-name">
              Nombre visible
              <input
                ref={displayNameRef}
                id="auth-display-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                required
                aria-invalid={invalidField === "displayName" ? "true" : undefined}
                aria-describedby={invalidField === "displayName" && error ? "auth-form-error" : undefined}
                placeholder="Cómo aparecerás en playlists"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.currentTarget.value);
                  if (invalidField === "displayName") {
                    setInvalidField(null);
                  }
                }}
              />
            </label>
          )}
          <label htmlFor="auth-email">
            Correo electrónico
            <input
              ref={emailRef}
              id="auth-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              aria-invalid={invalidField === "email" ? "true" : undefined}
              aria-describedby={invalidField === "email" && error ? "auth-form-error" : undefined}
              placeholder="tu@correo.com"
              value={email}
              onChange={(event) => {
                setEmail(event.currentTarget.value);
                if (invalidField === "email") {
                  setInvalidField(null);
                }
              }}
            />
          </label>
          <label htmlFor="auth-password">
            Contraseña
            <div className="password-input-wrap">
              <input
                ref={passwordRef}
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={mode === "register" ? 12 : undefined}
                maxLength={128}
                required
                aria-invalid={invalidField === "password" ? "true" : undefined}
                aria-describedby={[
                  mode === "register" ? "auth-password-hint" : null,
                  invalidField === "password" && error ? "auth-form-error" : null,
                ].filter(Boolean).join(" ") || undefined}
                placeholder={mode === "register" ? "Mínimo 12 caracteres" : "Tu contraseña"}
                value={password}
                onChange={(event) => {
                  setPassword(event.currentTarget.value);
                  if (invalidField === "password") {
                    setInvalidField(null);
                  }
                }}
              />
              <button
                type="button"
                className="password-toggle-btn"
                aria-pressed={showPassword}
                aria-controls="auth-password"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
            {mode === "register" && (
              <small id="auth-password-hint" className="field-hint">
                Usa al menos 12 caracteres.
              </small>
            )}
          </label>

          {status && <p className="notice" role="status">{status}</p>}
          {error && <p id="auth-form-error" className="notice notice-error" role="alert">{error}</p>}

          <div className="form-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={busy || auth.status === "unavailable"}
            >
              {busy
                ? (mode === "login" ? "Entrando…" : "Creando cuenta…")
                : (mode === "login" ? "Entrar" : "Crear cuenta")}
            </button>
            <RouteLink href="/" navigate={navigate} className="button button-secondary">
              Volver al inicio
            </RouteLink>
          </div>
        </form>
      </div>
    </section>
  );
}
