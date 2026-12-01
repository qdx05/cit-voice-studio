import { type FormEvent, useEffect, useState } from "react";
import { TtsStudio } from "@/features/tts/TtsStudio";

type AuthState = "checking" | "local" | "login" | "ready" | "unconfigured";

const pageStyle = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  padding: "24px",
  color: "var(--foreground)",
  background: "var(--background)",
} as const;

const panelStyle = {
  width: "100%",
  maxWidth: "420px",
  padding: "32px",
  border: "1px solid var(--border)",
  borderRadius: "16px",
  background: "var(--card)",
  boxShadow: "0 16px 40px rgb(0 0 0 / 10%)",
  display: "grid",
  gap: "18px",
} as const;

const inputStyle = {
  display: "block",
  width: "100%",
  marginTop: "8px",
  padding: "11px 12px",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--foreground)",
  background: "var(--background)",
} as const;

const buttonStyle = {
  width: "100%",
  padding: "12px",
  border: 0,
  borderRadius: "8px",
  color: "var(--primary-foreground)",
  background: "var(--primary)",
  fontWeight: 700,
  cursor: "pointer",
} as const;

function AdminGate() {
  const isLocal =
    window.location.protocol === "file:" ||
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const [state, setState] = useState<AuthState>(isLocal ? "local" : "checking");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isLocal) {
      return;
    }
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/auth/status", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("Không kiểm tra được trạng thái đăng nhập.");
        }
        const data = await response.json();
        if (active) {
          if (!data.configured) {
            setState("unconfigured");
          } else if (data.authenticated) {
            setState("ready");
          } else {
            setState("login");
          }
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Không kết nối được máy chủ"
          );
          setState("login");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isLocal]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.detail || "Đăng nhập thất bại.");
      }
      setPassword("");
      setState("ready");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể đăng nhập.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    }).catch(() => undefined);
    setState("login");
  }

  if (state === "local") {
    return <TtsStudio />;
  }
  if (state === "checking") {
    return <main style={pageStyle}>Đang kiểm tra phiên Admin…</main>;
  }
  if (state === "unconfigured") {
    return (
      <main style={pageStyle}>
        <section style={panelStyle}>
          <h1 style={{ fontSize: "24px", fontWeight: 700 }}>
            CIT Voice Studio
          </h1>
          <p
            style={{
              fontSize: "14px",
              lineHeight: 1.7,
              color: "var(--muted-foreground)",
            }}
          >
            Quản trị viên chưa cấu hình thông tin đăng nhập. Hãy thêm các biến
            môi trường
            <code> CIT_ADMIN_USERNAME</code>, <code>CIT_ADMIN_PASSWORD</code> và
            <code> CIT_AUTH_SECRET</code> (ít nhất 32 ký tự) trong Coolify rồi
            khởi động lại ứng dụng.
          </p>
        </section>
      </main>
    );
  }
  if (state === "ready") {
    return (
      <>
        <TtsStudio />
        <button
          onClick={logout}
          style={{
            position: "fixed",
            zIndex: 100,
            top: "12px",
            right: "16px",
            padding: "8px 12px",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--card)",
            color: "var(--foreground)",
            cursor: "pointer",
          }}
          type="button"
        >
          Đăng xuất Admin
        </button>
      </>
    );
  }

  return (
    <main style={pageStyle}>
      <form onSubmit={submit} style={panelStyle}>
        <div>
          <div
            style={{
              marginBottom: "14px",
              fontSize: "13px",
              fontWeight: 800,
              color: "var(--primary)",
            }}
          >
            CIT VOICE STUDIO
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: 700 }}>
            Đăng nhập quản trị
          </h1>
          <p
            style={{
              marginTop: "8px",
              fontSize: "14px",
              color: "var(--muted-foreground)",
            }}
          >
            Chỉ dành cho Admin
          </p>
        </div>
        <label style={{ fontSize: "14px", fontWeight: 600 }}>
          Tên đăng nhập
          <input
            autoComplete="username"
            onChange={(event) => setUsername(event.target.value)}
            required
            style={inputStyle}
            value={username}
          />
        </label>
        <label style={{ fontSize: "14px", fontWeight: 600 }}>
          Mật khẩu
          <input
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
            required
            style={inputStyle}
            type="password"
            value={password}
          />
        </label>
        {error ? (
          <p
            role="alert"
            style={{ color: "var(--destructive)", fontSize: "13px" }}
          >
            {error}
          </p>
        ) : null}
        <button
          disabled={busy}
          style={{ ...buttonStyle, opacity: busy ? 0.65 : 1 }}
          type="submit"
        >
          {busy ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
      </form>
    </main>
  );
}

export function HomePage() {
  return <AdminGate />;
}

// Necessary for react router to lazy load.
export const Component = HomePage;
