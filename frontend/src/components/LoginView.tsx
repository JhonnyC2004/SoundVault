import { Eye, EyeOff, Keyboard, LifeBuoy } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { useAuthStore } from "../stores/authStore";
import { getFavoritesStore, useFavoritesStore } from "../stores/favoritesStore";
import { useOfflineStore } from "../stores/offlineStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { handleTabListKeyDown } from "../utils/tablist";
import { openHelpModal } from "./HelpModal";
import {
  IconCheck,
  IconDownload,
  IconFolder,
  IconHeart,
  IconHelpCircle,
  IconLibrary,
  IconUpload,
  SoundVaultLogo,
} from "./Icons";
import RouteLink from "./RouteLink";

function getInitials(displayName: string): string {
  const cleaned = displayName.trim();
  if (!cleaned) {
    return "SV";
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return [...parts[0]!].slice(0, 2).join("").toLocaleUpperCase();
  }
  const first = [...parts[0]!][0] ?? "";
  const second = [...parts[1]!][0] ?? "";
  return `${first}${second}`.toLocaleUpperCase() || "SV";
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 KB";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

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
  onOpenFeedback,
  onOpenShortcuts,
}: {
  navigate: (path: string) => void;
  onOpenFeedback?: () => void;
  onOpenShortcuts?: () => void;
}) {
  const auth = useAuthStore();
  const favorites = useFavoritesStore();
  const offline = useOfflineStore();
  const [mode, setMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<"displayName" | "email" | "password" | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayNameRef = useRef<HTMLInputElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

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
        setCopiedEmail(true);
        showToast("Correo copiado.");
        if (copyTimerRef.current) {
          clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = setTimeout(() => {
          setCopiedEmail(false);
          copyTimerRef.current = null;
        }, 1800);
      }).catch(() => {
        setError("No se pudo copiar automáticamente. Selecciona tu correo y cópialo manualmente.");
      });
      return;
    }
    setError("Tu navegador no permite copiar automáticamente. Selecciona tu correo y cópialo manualmente.");
  };

  if (auth.status === "authenticated" && auth.user) {
    const palette = deriveAmbientPalette(auth.user.displayName || auth.user.email);
    const initials = getInitials(auth.user.displayName);
    const completedDownloads = offline.tracks.filter(
      (item) => item.downloadState === "completed",
    ).length;
    const favCount = favorites.ids.size;

    return (
      <section className="auth-view account-view" aria-labelledby="account-heading">
        <header
          className="account-hero-card"
          style={{
            background: `radial-gradient(circle at 88% 18%, color-mix(in srgb, ${palette.coverStart} 52%, transparent), transparent 58%), var(--sv-surface)`,
          }}
        >
          <div
            className="account-avatar"
            aria-hidden="true"
            style={{
              background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
            }}
          >
            {initials}
          </div>
          <div className="account-hero-copy">
            <p className="eyebrow account-status-eyebrow">
              <span
                className={offline.isOnline ? "account-status-dot is-online" : "account-status-dot is-offline"}
                aria-hidden="true"
              />
              {offline.isOnline ? "Sesión sincronizada" : "Modo sin conexión"}
            </p>
            <h1 id="account-heading" className="account-display-name" title={auth.user.displayName}>
              {auth.user.displayName}
            </h1>
            <p className="account-hero-subtitle">Tu santuario personal en SoundVault</p>
          </div>
        </header>

        <div className="account-stats-grid" role="group" aria-label="Resumen de tu cuenta">
          <RouteLink href="/favorites" navigate={navigate} className="account-stat-card">
            <span className="account-stat-icon" aria-hidden="true">
              <IconHeart size={18} />
            </span>
            <strong className="account-stat-value">{favCount}</strong>
            <span className="account-stat-label">
              {favCount === 1 ? "Favorito" : "Favoritos"}
            </span>
          </RouteLink>
          <RouteLink href="/downloads" navigate={navigate} className="account-stat-card">
            <span className="account-stat-icon" aria-hidden="true">
              <IconDownload size={18} />
            </span>
            <strong className="account-stat-value">{completedDownloads}</strong>
            <span className="account-stat-label">
              {completedDownloads === 1 ? "Pista offline" : "Pistas offline"}
            </span>
          </RouteLink>
          <RouteLink href="/downloads" navigate={navigate} className="account-stat-card">
            <span className="account-stat-icon" aria-hidden="true">
              <IconLibrary size={18} />
            </span>
            <strong className="account-stat-value">
              {formatBytes(offline.storage.storedBytes)}
            </strong>
            <span className="account-stat-label">En bóveda</span>
          </RouteLink>
        </div>

        <div className="account-id-card">
          <div className="account-card-head">
            <span className="account-id-label">Correo para invitaciones</span>
            <button
              type="button"
              className="inline-help-link"
              onClick={() => openHelpModal("playlists")}
            >
              Ver permisos
            </button>
          </div>
          <div className="account-id-row">
            <code className="account-id-value" title={auth.user.email}>
              {auth.user.email}
            </code>
            <button
              type="button"
              className={copiedEmail ? "button button-primary account-copy-btn" : "button button-secondary account-copy-btn"}
              aria-live="polite"
              onClick={handleCopyEmail}
            >
              {copiedEmail ? (
                <>
                  <IconCheck size={16} />
                  <span>Copiado</span>
                </>
              ) : (
                <span>Copiar</span>
              )}
            </button>
          </div>
          <small className="field-hint">
            Comparte este correo para colaborar en playlists con rol Lector o Editor.
          </small>
        </div>

        <nav className="account-links-card" aria-label="Accesos rápidos de cuenta">
          <RouteLink href="/library" navigate={navigate} className="account-link-row">
            <span className="account-link-icon" aria-hidden="true">
              <IconLibrary size={18} />
            </span>
            <span className="account-link-text">
              <strong>Biblioteca</strong>
              <span>Playlists propias y colaborativas</span>
            </span>
          </RouteLink>
          <RouteLink href="/import" navigate={navigate} className="account-link-row">
            <span className="account-link-icon" aria-hidden="true">
              <IconUpload size={18} />
            </span>
            <span className="account-link-text">
              <strong>Importar playlist</strong>
              <span>Empareja listas CSV, JSON o TXT con el catálogo</span>
            </span>
          </RouteLink>
          <RouteLink href="/local" navigate={navigate} className="account-link-row">
            <span className="account-link-icon" aria-hidden="true">
              <IconFolder size={18} />
            </span>
            <span className="account-link-text">
              <strong>Música local</strong>
              <span>Escucha tus propios archivos y letras LRC</span>
            </span>
          </RouteLink>
          <button
            type="button"
            className="account-link-row"
            onClick={() => openHelpModal("sources")}
          >
            <span className="account-link-icon" aria-hidden="true">
              <IconHelpCircle size={18} />
            </span>
            <span className="account-link-text">
              <strong>Ayuda y guía rápida</strong>
              <span>Fuentes de audio, bóveda offline y controles</span>
            </span>
          </button>
          {onOpenShortcuts && (
            <button
              type="button"
              className="account-link-row"
              onClick={onOpenShortcuts}
            >
              <span className="account-link-icon" aria-hidden="true">
                <Keyboard size={18} strokeWidth={1.85} />
              </span>
              <span className="account-link-text">
                <strong>Atajos de teclado</strong>
                <span>Controles rápidos y navegación</span>
              </span>
            </button>
          )}
          {onOpenFeedback && (
            <button
              type="button"
              className="account-link-row"
              onClick={onOpenFeedback}
            >
              <span className="account-link-icon" aria-hidden="true">
                <LifeBuoy size={18} strokeWidth={1.85} />
              </span>
              <span className="account-link-text">
                <strong>Feedback y soporte</strong>
                <span>Reportar un problema o enviar sugerencias</span>
              </span>
            </button>
          )}
        </nav>

        {status && <p className="notice" role="status">{status}</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}

        <div className="account-session-zone">
          <span className="account-session-note">
            Cerrar sesión no borra tus descargas offline verificadas de este dispositivo.
          </span>
          <button
            type="button"
            className="button button-secondary account-logout-btn"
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
    <section className="auth-view auth-card" aria-labelledby="auth-heading">
      <div className="auth-brand-header">
        <span className="brand-mark" aria-hidden="true">
          <SoundVaultLogo size={34} />
        </span>
        <span>SoundVault</span>
      </div>
      <h1 id="auth-heading" className="auth-title">
        {mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
      </h1>
      <p className="section-description">
        Sincroniza favoritos, playlists colaborativas y letras personalizadas en un santuario sin anuncios.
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
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-pressed={showPassword}
                aria-controls="auth-password"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={1.85} /> : <Eye size={18} strokeWidth={1.85} />}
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
