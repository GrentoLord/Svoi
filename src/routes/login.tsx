import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Shield } from "lucide-react";
import { authEnabled } from "@/lib/auth/client";
import { loginWithNick, registerWithNick } from "@/lib/nick-auth";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [nick, setNick] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  async function submit() {
    setError("");
    if (isRegister && password !== repeat) {
      setError("Пароли не совпадают");
      return;
    }
    setBusy(true);
    try {
      if (isRegister) await registerWithNick(nick, password);
      else await loginWithNick(nick, password);
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не получилось");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-bg px-5 py-10 text-ink">
      <div className="w-full max-w-md rounded-card border border-line bg-surface p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-bg">
            <Shield className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Свои</p>
            <h1 className="text-2xl font-semibold tracking-tight">
              {isRegister ? "Создать аккаунт" : "Войти"}
            </h1>
          </div>
        </div>

        {authEnabled ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div>
              <label className="text-xs font-semibold tracking-wide text-muted uppercase">Ник</label>
              <input
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={21}
                placeholder="например, misha_05"
                className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-3 text-base outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="text-xs font-semibold tracking-wide text-muted uppercase">Пароль</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isRegister ? "new-password" : "current-password"}
                placeholder="минимум 8 символов"
                className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-3 text-base outline-none focus:border-accent"
              />
            </div>
            {isRegister ? (
              <div>
                <label className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Пароль ещё раз
                </label>
                <input
                  type="password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-3 text-base outline-none focus:border-accent"
                />
              </div>
            ) : null}
            {isRegister ? (
              <p className="text-xs leading-relaxed text-muted">
                Ник — это ваш логин, по нему вас найдут друзья. Настоящее имя, школу и почту указывать не нужно.
                Пароль не восстанавливается, запомните его.
              </p>
            ) : null}
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <button
              type="submit"
              disabled={busy || !nick || !password}
              className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-bg disabled:opacity-60"
            >
              {busy ? "Подождите…" : isRegister ? "Зарегистрироваться" : "Войти"}
            </button>
            <button
              type="button"
              className="w-full px-4 py-2 text-sm text-muted"
              onClick={() => {
                setMode(isRegister ? "login" : "register");
                setError("");
              }}
            >
              {isRegister ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-muted">Вход сейчас выключен.</p>
        )}
      </div>
    </main>
  );
}
