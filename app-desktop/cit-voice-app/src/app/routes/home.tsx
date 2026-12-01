import { useEffect, useState, type FormEvent } from "react";
import { TtsStudio } from "@/features/tts/TtsStudio";

type AuthState = "checking" | "local" | "login" | "ready" | "unconfigured";

function AdminGate() {
  const isLocal = window.location.protocol === "file:" || ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const [state, setState] = useState<AuthState>(isLocal ? "local" : "checking");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isLocal) return;
    let active = true;
    fetch("/api/auth/status", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Không kiểm tra được trạng thái đăng nhập.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setState(!data.configured ? "unconfigured" : data.authenticated ? "ready" : "login");
      })
      .catch((e) => { if (active) { setError(e.message); setState("login"); } });
    return () => { active = false; };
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
      if (!response.ok) throw new Error(body.detail || "Đăng nhập thất bại.");
      setPassword("");
      setState("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể đăng nhập.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    setState("login");
  }

  if (state === "local") return <TtsStudio />;
  if (state === "checking") return <div className="min-h-screen grid place-items-center bg-background text-foreground">Đang kiểm tra phiên Admin…</div>;
  if (state === "unconfigured") return (
    <div className="min-h-screen grid place-items-center bg-background p-6 text-foreground">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 shadow-lg">
        <h1 className="text-2xl font-bold">CIT Voice Studio</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Quản trị viên chưa cấu hình thông tin đăng nhập. Hãy thêm các biến môi trường <code>CIT_ADMIN_USERNAME</code>, <code>CIT_ADMIN_PASSWORD</code> và <code>CIT_AUTH_SECRET</code> (ít nhất 32 ký tự) trong Coolify rồi khởi động lại ứng dụng.</p>
      </div>
    </div>
  );
  if (state === "ready") return (
    <>
      <TtsStudio />
      <button onClick={logout} className="fixed right-4 top-3 z-[100] rounded-lg border bg-card/95 px-3 py-2 text-xs font-semibold shadow">Đăng xuất Admin</button>
    </>
  );

  return (
    <main className="min-h-screen grid place-items-center bg-background p-6 text-foreground">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border bg-card p-8 shadow-xl">
        <div>
          <div className="mb-3 grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground font-bold">CIT</div>
          <h1 className="text-2xl font-bold">Đăng nhập quản trị</h1>
          <p className="mt-2 text-sm text-muted-foreground">CIT Voice Studio · Chỉ dành cho Admin</p>
        </div>
        <label className="block space-y-2 text-sm font-medium">Tên đăng nhập
          <input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-lg border bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-primary" />
        </label>
        <label className="block space-y-2 text-sm font-medium">Mật khẩu
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-primary" />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-60">{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </main>
  );
}

export function HomePage() {
  return <AdminGate />;
}

// Necessary for react router to lazy load.
export const Component = HomePage;
