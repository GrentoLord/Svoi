/** Ник → служебный email для Better Auth (письма не отправляются, домен вымышленный). */
export const NICK_RE = /^[A-Za-z0-9_]{3,20}$/;
export const NICK_HINT = "Ник: 3–20 символов, латинские буквы, цифры и _";

export function normalizeNick(raw: string): string {
  return raw.trim().replace(/^@/, "");
}

export function nickToEmail(nick: string): string {
  return `${normalizeNick(nick).toLowerCase()}@svoi.invalid`;
}

export function isNickEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.endsWith("@svoi.invalid"));
}
