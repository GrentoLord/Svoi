import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { NICK_RE, normalizeNick } from "@/lib/nick";

export type PostRow = {
  id: number;
  authorId: string;
  authorName: string;
  authorNick: string;
  body: string;
  createdAt: string;
  likes: number;
  comments: number;
  liked: boolean;
  mine: boolean;
  following: boolean;
};

export type CommentRow = {
  id: number;
  authorName: string;
  authorNick: string;
  body: string;
  createdAt: string;
  mine: boolean;
};

type SqlT = Awaited<ReturnType<typeof getSql>>;

function cleanPost(raw: string) {
  const body = raw.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!body) throw new Error("Напишите хоть что-нибудь");
  if (body.length > 1000) throw new Error("Пост слишком длинный (до 1000 символов)");
  return body;
}

function cleanComment(raw: string) {
  const body = raw.replace(/\s+/g, " ").trim();
  if (!body || body.length > 500) throw new Error("Комментарий пустой или слишком длинный");
  return body;
}

async function requireProfile(sql: SqlT, userId: string) {
  const me = await sql<{ ok: number }>`select 1 as ok from profiles where user_id = ${userId}`;
  if (!me.length) throw new Error("Сначала выберите ник");
}

type DbPost = {
  id: number;
  author_id: string;
  body: string;
  created_at: string;
  username: string;
  display_name: string;
  likes: number;
  comments: number;
  liked: boolean;
  following: boolean;
};

export function mapPost(r: DbPost, userId: string): PostRow {
  return {
    id: r.id,
    authorId: r.author_id,
    authorName: r.display_name,
    authorNick: r.username,
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
    likes: r.likes,
    comments: r.comments,
    liked: r.liked,
    mine: r.author_id === userId,
    following: r.following,
  };
}

/** Общий SELECT поста. $1 — id смотрящего. */
export const POST_SELECT = `
  select p.id, p.author_id, p.body, p.created_at, pr.username, pr.display_name,
    (select count(*)::int from post_likes l where l.post_id = p.id) as likes,
    (select count(*)::int from post_comments c where c.post_id = p.id) as comments,
    exists (select 1 from post_likes l where l.post_id = p.id and l.user_id = $1) as liked,
    exists (select 1 from follows f where f.user_id = $1 and f.followee_id = p.author_id) as following
  from posts p
  join profiles pr on pr.user_id = p.author_id
`;

/** Условие «автор не в блоке ни в одну сторону». $1 — смотрящий. */
export const NOT_BLOCKED = `
  not exists (
    select 1 from blocks b
    where (b.user_id = $1 and b.blocked_id = p.author_id)
       or (b.user_id = p.author_id and b.blocked_id = $1)
  )
`;

export const listFeed = createServerFn({ method: "POST" })
  .validator((input: { scope: "following" | "all"; beforeId?: number }) => ({
    scope: input.scope === "all" ? ("all" as const) : ("following" as const),
    beforeId: Number(input.beforeId ?? 0) || 0,
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ posts: PostRow[]; hasMore: boolean }> => {
    const sql = await getSql();
    const scopeClause =
      data.scope === "following"
        ? `and (p.author_id = $1 or p.author_id in (select followee_id from follows where user_id = $1))`
        : "";
    const rows = await sql.query<DbPost>(
      `${POST_SELECT}
       where ($2::int = 0 or p.id < $2) and ${NOT_BLOCKED} ${scopeClause}
       order by p.id desc
       limit 21`,
      [context.userId, data.beforeId],
    );
    return {
      posts: rows.slice(0, 20).map((r) => mapPost(r, context.userId)),
      hasMore: rows.length > 20,
    };
  });

export const createPost = createServerFn({ method: "POST" })
  .validator((input: { body: string }) => ({ body: cleanPost(input.body) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ id: number }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    const rows = await sql<{ id: number }>`
      insert into posts (author_id, body) values (${context.userId}, ${data.body}) returning id
    `;
    return { id: rows[0]!.id };
  });

export const deletePost = createServerFn({ method: "POST" })
  .validator((input: { postId: number }) => ({ postId: Number(input.postId) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`delete from posts where id = ${data.postId} and author_id = ${context.userId}`;
    return { ok: true as const };
  });

export const toggleLike = createServerFn({ method: "POST" })
  .validator((input: { postId: number }) => ({ postId: Number(input.postId) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ liked: boolean; likes: number }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    const post = await sql<{ id: number }>`select id from posts where id = ${data.postId}`;
    if (!post.length) throw new Error("Пост не найден");
    const had = await sql<{ ok: number }>`
      select 1 as ok from post_likes where post_id = ${data.postId} and user_id = ${context.userId}
    `;
    if (had.length) {
      await sql`delete from post_likes where post_id = ${data.postId} and user_id = ${context.userId}`;
    } else {
      await sql`
        insert into post_likes (post_id, user_id) values (${data.postId}, ${context.userId})
        on conflict do nothing
      `;
    }
    const n = await sql<{ n: number }>`
      select count(*)::int as n from post_likes where post_id = ${data.postId}
    `;
    return { liked: !had.length, likes: n[0]?.n ?? 0 };
  });

export const listComments = createServerFn({ method: "POST" })
  .validator((input: { postId: number }) => ({ postId: Number(input.postId) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<CommentRow[]> => {
    const sql = await getSql();
    const rows = await sql<{
      id: number;
      author_id: string;
      body: string;
      created_at: string;
      username: string;
      display_name: string;
    }>`
      select c.id, c.author_id, c.body, c.created_at, pr.username, pr.display_name
      from post_comments c
      join profiles pr on pr.user_id = c.author_id
      where c.post_id = ${data.postId}
        and not exists (
          select 1 from blocks b
          where (b.user_id = ${context.userId} and b.blocked_id = c.author_id)
             or (b.user_id = c.author_id and b.blocked_id = ${context.userId})
        )
      order by c.id asc
      limit 200
    `;
    return rows.map((r) => ({
      id: r.id,
      authorName: r.display_name,
      authorNick: r.username,
      body: r.body,
      createdAt: new Date(r.created_at).toISOString(),
      mine: r.author_id === context.userId,
    }));
  });

export const addComment = createServerFn({ method: "POST" })
  .validator((input: { postId: number; body: string }) => ({
    postId: Number(input.postId),
    body: cleanComment(input.body),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ id: number }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    const post = await sql<{ author_id: string }>`select author_id from posts where id = ${data.postId}`;
    if (!post[0]) throw new Error("Пост не найден");
    const blocked = await sql<{ ok: number }>`
      select 1 as ok from blocks
      where (user_id = ${context.userId} and blocked_id = ${post[0].author_id})
         or (user_id = ${post[0].author_id} and blocked_id = ${context.userId})
    `;
    if (blocked.length) throw new Error("Комментировать нельзя: связь закрыта");
    const rows = await sql<{ id: number }>`
      insert into post_comments (post_id, author_id, body)
      values (${data.postId}, ${context.userId}, ${data.body})
      returning id
    `;
    return { id: rows[0]!.id };
  });

export const setFollow = createServerFn({ method: "POST" })
  .validator((input: { username: string; follow: boolean }) => {
    const nick = normalizeNick(input.username);
    if (!NICK_RE.test(nick)) throw new Error("Некорректный ник");
    return { username: nick.toLowerCase(), follow: Boolean(input.follow) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<{ following: boolean }> => {
    const sql = await getSql();
    await requireProfile(sql, context.userId);
    const rows = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${data.username}
    `;
    const target = rows[0];
    if (!target) throw new Error("Пользователя с таким ником нет");
    if (target.user_id === context.userId) throw new Error("На себя подписываться не нужно");
    if (data.follow) {
      const blocked = await sql<{ ok: number }>`
        select 1 as ok from blocks
        where (user_id = ${context.userId} and blocked_id = ${target.user_id})
           or (user_id = ${target.user_id} and blocked_id = ${context.userId})
      `;
      if (blocked.length) throw new Error("Подписаться нельзя: связь закрыта");
      await sql`
        insert into follows (user_id, followee_id) values (${context.userId}, ${target.user_id})
        on conflict do nothing
      `;
    } else {
      await sql`delete from follows where user_id = ${context.userId} and followee_id = ${target.user_id}`;
    }
    return { following: data.follow };
  });

export const blockAuthor = createServerFn({ method: "POST" })
  .validator((input: { username: string }) => {
    const nick = normalizeNick(input.username);
    if (!NICK_RE.test(nick)) throw new Error("Некорректный ник");
    return { username: nick.toLowerCase() };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${data.username}
    `;
    const target = rows[0];
    if (!target || target.user_id === context.userId) throw new Error("Нельзя заблокировать");
    await sql`
      insert into blocks (user_id, blocked_id) values (${context.userId}, ${target.user_id})
      on conflict do nothing
    `;
    await sql`
      delete from follows
      where (user_id = ${context.userId} and followee_id = ${target.user_id})
         or (user_id = ${target.user_id} and followee_id = ${context.userId})
    `;
    return { ok: true as const };
  });
