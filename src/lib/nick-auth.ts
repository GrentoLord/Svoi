import { authClient } from "@/lib/auth/client";
import { NICK_HINT, NICK_RE, nickToEmail, normalizeNick } from "@/lib/nick";

// Тот же ключ, что читает getBearerToken() в @/lib/auth/client.
const BEARER_KEY = "grok-auth.bearer-token";

function inLivePreview(): boolean {
  return typeof window !== "undefined" && window.location.hostname.endsWith(".grok-sandbox.com");
}

function keepPreviewToken(headers: Headers) {
  // В превью приложение живёт в iframe с партиционированными cookie —
  // сессия идёт по bearer-токену. На проде работает обычный cookie.
  if (!inLivePreview()) return;
  const token = headers.get("set-auth-token");
  if (!token) return;
  try {
    window.sessionStorage.setItem(BEARER_KEY, token);
  } catch {
    /* sessionStorage недоступен */
  }
}

function humanError(error: { code?: string; message?: string } | null | undefined): string {
  const code = error?.code ?? "";
  if (code.includes("USER_ALREADY_EXISTS") || code.includes("EMAIL_ALREADY")) return "Такой ник уже занят";
  if (code.includes("INVALID_EMAIL_OR_PASSWORD") || code.includes("INVALID_PASSWORD")) {
    return "Неверный ник или пароль";
  }
  if (code.includes("PASSWORD_TOO_SHORT")) return "Пароль: минимум 8 символов";
  if (code.includes("PASSWORD_TOO_LONG")) return "Пароль слишком длинный";
  return error?.message || "Не получилось, попробуйте ещё раз";
}

export async function registerWithNick(rawNick: string, password: string): Promise<void> {
  const nick = normalizeNick(rawNick);
  if (!NICK_RE.test(nick)) throw new Error(NICK_HINT);
  if (password.length < 8) throw new Error("Пароль: минимум 8 символов");
  const { error } = await authClient.signUp.email(
    { email: nickToEmail(nick), password, name: nick },
    { onSuccess: (ctx) => keepPreviewToken(ctx.response.headers) },
  );
  if (error) throw new Error(humanError(error));
}

export async function loginWithNick(rawNick: string, password: string): Promise<void> {
  const nick = normalizeNick(rawNick);
  if (!NICK_RE.test(nick)) throw new Error(NICK_HINT);
  const { error } = await authClient.signIn.email(
    { email: nickToEmail(nick), password },
    { onSuccess: (ctx) => keepPreviewToken(ctx.response.headers) },
  );
  if (error) throw new Error(humanError(error));
}
