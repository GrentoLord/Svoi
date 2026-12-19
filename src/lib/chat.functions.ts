import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

import { NICK_HINT, NICK_RE, normalizeNick } from "@/lib/nick";

function cleanName(raw: string) {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 24) throw new Error("Имя: от 2 до 24 символов");
  return name;
}

function cleanUsername(raw: string) {
  const nick = normalizeNick(raw);
  if (!NICK_RE.test(nick)) throw new Error(NICK_HINT);
  return nick;
}

function cleanBody(raw: string) {
  const body = raw.replace(/\s+/g, " ").trim();
  if (!body || body.length > 2000) throw new Error("Сообщение пустое или слишком длинное");
  return body;
}

async function assertMember(sql: Awaited<ReturnType<typeof getSql>>, chatId: number, userId: string) {
  const rows = await sql<{ ok: number }>`
    select 1 as ok from chat_members where chat_id = ${chatId} and user_id = ${userId}
  `;
  if (!rows.length) throw new Error("Нет доступа к этому чату");
}

export type Profile = { username: string; displayName: string; bio: string };
export type ChatRow = {
  id: number;
  kind: "direct" | "group";
  title: string;
  memberCount: number;
  lastBody: string | null;
  lastAt: string | null;
};
export type MessageRow = {
  id: number;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  mine: boolean;
};

type SqlT = Awaited<ReturnType<typeof getSql>>;

async function isBlockedBetween(sql: SqlT, a: string, b: string) {
  const rows = await sql<{ ok: number }>`
    select 1 as ok from blocks
    where (user_id = ${a} and blocked_id = ${b}) or (user_id = ${b} and blocked_id = ${a})
  `;
  return rows.length > 0;
}

async function requireProfile(sql: SqlT, userId: string) {
  const me = await sql<{ ok: number }>`select 1 as ok from profiles where user_id = ${userId}`;
  if (!me.length) throw new Error("Сначала выберите ник");
}

function isUniqueViolation(err: unknown) {
  const text = err instanceof Error ? `${err.message} ${(err as { code?: string }).code ?? ""}` : "";
  return /duplicate|unique|23505/i.test(text);
}

export const getMe = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Profile | null> => {
    const sql = await getSql();
    const rows = await sql<{ username: string; display_name: string; bio: string }>`
      select username, display_name, bio from profiles where user_id = ${context.userId}
    `;
    const row = rows[0];
    if (!row) return null;
    return { username: row.username, displayName: row.display_name, bio: row.bio };
  });

export const saveProfile = createServerFn({ method: "POST" })
  .validator((input: { username?: string; displayName?: string; bio?: string }) => ({
    username: input.username ? cleanUsername(input.username) : undefined,
    displayName: input.displayName ? cleanName(input.displayName) : undefined,
    bio: input.bio === undefined ? undefined : input.bio.replace(/\s+/g, " ").trim().slice(0, 160),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<Profile> => {
    const sql = await getSql();
    const existing = await sql<{ username: string; display_name: string; bio: string }>`
      select username, display_name, bio from profiles where user_id = ${context.userId}
    `;
    const row = existing[0];
    if (row) {
      const displayName = data.displayName ?? row.display_name;
      const bio = data.bio ?? row.bio;
      await sql`
        update profiles set display_name = ${displayName}, bio = ${bio}
        where user_id = ${context.userId}
      `;
      return { username: row.username, displayName, bio };
    }
    if (!data.username) throw new Error(NICK_HINT);
    const displayName = data.displayName ?? data.username;
    const bio = data.bio ?? "";
    try {
      await sql`
        insert into profiles (user_id, username, display_name, bio)
        values (${context.userId}, ${data.username}, ${displayName}, ${bio})
      `;
    } catch (err) {
      if (isUniqueViolation(err)) throw new Error("Этот ник уже занят");
      throw err;
    }
    return { username: data.username, displayName, bio };
  });

export const listChats = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ChatRow[]> => {
    const sql = await getSql();
    const rows = await sql<{
      id: number;
      kind: "direct" | "group";
      title: string | null;
      members: number;
      last_body: string | null;
      last_at: string | null;
    }>`
      select c.id, c.kind, c.title,
        (select count(*)::int from chat_members x where x.chat_id = c.id) as members,
        (select m.body from messages m where m.chat_id = c.id order by m.id desc limit 1) as last_body,
        (select m.created_at from messages m where m.chat_id = c.id order by m.id desc limit 1) as last_at
      from chats c
      join chat_members me on me.chat_id = c.id and me.user_id = ${context.userId}
      order by coalesce(
        (select m.created_at from messages m where m.chat_id = c.id order by m.id desc limit 1),
        c.created_at
      ) desc
    `;
    const ids = rows.map((r) => r.id);
    const peers =
      ids.length === 0
        ? []
        : await sql.query<{ chat_id: number; display_name: string }>(
            `select cm.chat_id, p.display_name
             from chat_members cm
             join profiles p on p.user_id = cm.user_id
             where cm.user_id <> $1
               and cm.chat_id = any($2::int[])`,
            [context.userId, ids],
          );
    const byChat = new Map<number, string[]>();
    for (const p of peers) {
      const list = byChat.get(p.chat_id) ?? [];
      list.push(p.display_name);
      byChat.set(p.chat_id, list);
    }
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.kind === "group" ? r.title || "Группа" : byChat.get(r.id)?.join(", ") || "Диалог",
      memberCount: r.members,
      lastBody: r.last_body,
      lastAt: r.last_at ? new Date(r.last_at).toISOString() : null,
    }));
  });

export const openDirect = createServerFn({ method: "POST" })
  .validator((input: { username: string }) => ({ username: cleanUsername(input.username) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ chatId: number }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    const other = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${data.username.toLowerCase()}
    `;
    const peer = other[0];
    if (!peer) throw new Error("Пользователя с таким ником нет");
    if (peer.user_id === context.userId) throw new Error("Это ваш собственный ник");
    if (await isBlockedBetween(sql, context.userId, peer.user_id)) {
      throw new Error("Связь закрыта: кто-то из вас заблокировал другого");
    }
    const pair = [context.userId, peer.user_id].sort().join("|");
    const found = await sql<{ id: number }>`select id from chats where pair_key = ${pair}`;
    if (found[0]) {
      await sql`
        insert into chat_members (chat_id, user_id)
        values (${found[0].id}, ${context.userId})
        on conflict do nothing
      `;
      return { chatId: found[0].id };
    }
    const created = await sql<{ id: number }>`
      insert into chats (kind, pair_key, created_by)
      values ('direct', ${pair}, ${context.userId})
      returning id
    `;
    const chatId = created[0]!.id;
    await sql`
      insert into chat_members (chat_id, user_id) values (${chatId}, ${context.userId}), (${chatId}, ${peer.user_id})
    `;
    return { chatId };
  });

export const createGroup = createServerFn({ method: "POST" })
  .validator((input: { title: string; members?: string[] }) => ({
    title: cleanName(input.title),
    members: Array.from(
      new Set((input.members ?? []).map((m) => normalizeNick(m).toLowerCase()).filter(Boolean)),
    ).slice(0, 30),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ chatId: number }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    let memberIds: string[] = [];
    if (data.members.length) {
      const found = await sql.query<{ user_id: string; username: string }>(
        `select user_id, username from profiles where lower(username) = any($1::text[])`,
        [data.members],
      );
      const foundNames = new Set(found.map((f) => f.username.toLowerCase()));
      const missing = data.members.filter((m) => !foundNames.has(m));
      if (missing.length) throw new Error(`Не нашли: ${missing.map((m) => "@" + m).join(", ")}`);
      for (const f of found) {
        if (f.user_id === context.userId) continue;
        if (await isBlockedBetween(sql, context.userId, f.user_id)) {
          throw new Error(`Связь с @${f.username} закрыта`);
        }
        memberIds.push(f.user_id);
      }
    }
    memberIds = Array.from(new Set(memberIds));
    const created = await sql<{ id: number }>`
      insert into chats (kind, title, created_by)
      values ('group', ${data.title}, ${context.userId})
      returning id
    `;
    const chatId = created[0]!.id;
    await sql`insert into chat_members (chat_id, user_id) values (${chatId}, ${context.userId})`;
    for (const id of memberIds) {
      await sql`insert into chat_members (chat_id, user_id) values (${chatId}, ${id}) on conflict do nothing`;
    }
    return { chatId };
  });

export const addToGroup = createServerFn({ method: "POST" })
  .validator((input: { chatId: number; username: string }) => ({
    chatId: Number(input.chatId),
    username: cleanUsername(input.username),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const sql = await getSql();
    await assertMember(sql, data.chatId, context.userId);
    const chat = await sql<{ kind: string }>`select kind from chats where id = ${data.chatId}`;
    if (chat[0]?.kind !== "group") throw new Error("Добавлять можно только в группу");
    const people = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${data.username.toLowerCase()}
    `;
    const person = people[0];
    if (!person) throw new Error("Пользователя с таким ником нет");
    const members = await sql<{ user_id: string }>`
      select user_id from chat_members where chat_id = ${data.chatId}
    `;
    for (const m of members) {
      if (m.user_id !== person.user_id && (await isBlockedBetween(sql, m.user_id, person.user_id))) {
        throw new Error("В группе есть человек, с которым связь закрыта");
      }
    }
    await sql`
      insert into chat_members (chat_id, user_id) values (${data.chatId}, ${person.user_id})
      on conflict do nothing
    `;
    return { ok: true };
  });

export const listMessages = createServerFn({ method: "POST" })
  .validator((input: { chatId: number; afterId?: number }) => ({
    chatId: Number(input.chatId),
    afterId: Number(input.afterId ?? 0),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<MessageRow[]> => {
    if (!Number.isFinite(data.chatId)) throw new Error("Чат не найден");
    const sql = await getSql();
    await assertMember(sql, data.chatId, context.userId);
    const rows = await sql<{
      id: number;
      author_id: string;
      body: string;
      created_at: string;
      display_name: string | null;
    }>`
      select m.id, m.author_id, m.body, m.created_at, p.display_name
      from messages m
      left join profiles p on p.user_id = m.author_id
      where m.chat_id = ${data.chatId} and m.id > ${data.afterId}
      order by m.id asc
      limit 200
    `;
    return rows.map((r) => ({
      id: r.id,
      authorId: r.author_id,
      authorName: r.display_name || "Без имени",
      body: r.body,
      createdAt: new Date(r.created_at).toISOString(),
      mine: r.author_id === context.userId,
    }));
  });

export const sendMessage = createServerFn({ method: "POST" })
  .validator((input: { chatId: number; body: string }) => ({
    chatId: Number(input.chatId),
    body: cleanBody(input.body),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ id: number }> => {
    const sql = await getSql();
    await assertMember(sql, data.chatId, context.userId);
    const inserted = await sql<{ id: number }>`
      insert into messages (chat_id, author_id, body)
      values (${data.chatId}, ${context.userId}, ${data.body})
      returning id
    `;
    return { id: inserted[0]!.id };
  });

export const leaveChat = createServerFn({ method: "POST" })
  .validator((input: { chatId: number }) => ({ chatId: Number(input.chatId) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`delete from chat_members where chat_id = ${data.chatId} and user_id = ${context.userId}`;
    return { ok: true };
  });

export const blockPeer = createServerFn({ method: "POST" })
  .validator((input: { chatId: number }) => ({ chatId: Number(input.chatId) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertMember(sql, data.chatId, context.userId);
    const peers = await sql<{ user_id: string }>`
      select user_id from chat_members where chat_id = ${data.chatId} and user_id <> ${context.userId}
    `;
    for (const peer of peers) {
      await sql`
        insert into blocks (user_id, blocked_id) values (${context.userId}, ${peer.user_id})
        on conflict do nothing
      `;
    }
    await sql`delete from chat_members where chat_id = ${data.chatId} and user_id = ${context.userId}`;
    return { ok: true };
  });
