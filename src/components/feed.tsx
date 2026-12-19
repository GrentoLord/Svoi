import { useCallback, useEffect, useState } from "react";
import { Heart, MessageCircle, MoreHorizontal, Trash2 } from "lucide-react";
import {
  addComment,
  blockAuthor,
  createPost,
  deletePost,
  listComments,
  listFeed,
  setFollow,
  toggleLike,
  type CommentRow,
  type PostRow,
} from "@/lib/feed.functions";
import { Avatar, Chip, timeAgo } from "@/components/ui-bits";

export function FeedTab() {
  const [scope, setScope] = useState<"following" | "all">("following");
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (mode: "following" | "all") => {
      setLoading(true);
      setError("");
      try {
        const res = await listFeed({ data: { scope: mode } });
        setPosts(res.posts);
        setHasMore(res.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не удалось загрузить ленту");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(scope);
  }, [scope, load]);

  async function more() {
    const last = posts[posts.length - 1];
    if (!last) return;
    try {
      const res = await listFeed({ data: { scope, beforeId: last.id } });
      setPosts((prev) => [...prev, ...res.posts]);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить");
    }
  }

  function patch(id: number, fn: (p: PostRow) => PostRow) {
    setPosts((prev) => prev.map((p) => (p.id === id ? fn(p) : p)));
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-3 p-3 md:p-4">
        <Composer
          onPosted={() => {
            setScope("following");
            void load("following");
          }}
        />
        <div className="flex gap-2">
          <Chip active={scope === "following"} onClick={() => setScope("following")}>
            Подписки
          </Chip>
          <Chip active={scope === "all"} onClick={() => setScope("all")}>
            Все
          </Chip>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {loading && posts.length === 0 ? <p className="p-6 text-center text-sm text-muted">Загружаем ленту…</p> : null}
        {!loading && posts.length === 0 && !error ? (
          <div className="rounded-card border border-line bg-surface p-6 text-center text-sm leading-relaxed text-muted">
            {scope === "following"
              ? "Здесь появятся посты тех, на кого вы подпишетесь. Найдите людей во вкладке «Поиск» или загляните в «Все»."
              : "Пока никто ничего не написал. Будьте первым!"}
          </div>
        ) : null}
        {posts.map((p) => (
          <PostCard
            key={p.id}
            post={p}
            onChange={(fn) => patch(p.id, fn)}
            onRemoved={() => setPosts((prev) => prev.filter((x) => x.id !== p.id))}
            onAuthorGone={() => setPosts((prev) => prev.filter((x) => x.authorId !== p.authorId))}
          />
        ))}
        {hasMore ? (
          <button
            type="button"
            onClick={() => void more()}
            className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm font-semibold"
          >
            Показать ещё
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Composer({ onPosted }: { onPosted: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="rounded-card border border-line bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        setError("");
        void createPost({ data: { body: text } })
          .then(() => {
            setText("");
            onPosted();
          })
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Что нового?"
        className="w-full resize-none bg-transparent px-1 py-1 text-base outline-none"
      />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="mt-1 flex items-center justify-between">
        <span className="text-xs text-muted">{text.length}/1000</span>
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg disabled:opacity-50"
        >
          {busy ? "Публикуем…" : "Опубликовать"}
        </button>
      </div>
    </form>
  );
}

export function PostCard({
  post,
  onChange,
  onRemoved,
  onAuthorGone,
}: {
  post: PostRow;
  onChange: (fn: (p: PostRow) => PostRow) => void;
  onRemoved?: () => void;
  onAuthorGone?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  function like() {
    // оптимистично, потом сверяем с сервером
    onChange((p) => ({ ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) }));
    void toggleLike({ data: { postId: post.id } })
      .then((r) => onChange((p) => ({ ...p, liked: r.liked, likes: r.likes })))
      .catch((err: Error) => {
        onChange((p) => ({ ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) }));
        setError(err.message);
      });
  }

  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <header className="flex items-center gap-3">
        <Avatar name={post.authorName} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">{post.authorName}</p>
          <p className="truncate text-xs text-muted">
            @{post.authorNick} · {timeAgo(post.createdAt)}
          </p>
        </div>
        {!post.mine && !post.following ? (
          <button
            type="button"
            className="rounded-full border border-accent px-3 py-1.5 text-xs font-semibold text-accent"
            onClick={() => {
              void setFollow({ data: { username: post.authorNick, follow: true } })
                .then(() => onChange((p) => ({ ...p, following: true })))
                .catch((err: Error) => setError(err.message));
            }}
          >
            Подписаться
          </button>
        ) : null}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            className="grid h-10 w-10 place-items-center rounded-xl text-muted"
            aria-label="Меню поста"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {menu ? (
            <div className="absolute right-0 z-10 mt-1 w-52 rounded-xl border border-line bg-surface p-1 shadow-md">
              {post.mine ? (
                <MenuItem
                  danger
                  onClick={() => {
                    setMenu(false);
                    void deletePost({ data: { postId: post.id } }).then(() => onRemoved?.());
                  }}
                >
                  <Trash2 className="mr-2 inline h-4 w-4" />
                  Удалить пост
                </MenuItem>
              ) : (
                <>
                  {post.following ? (
                    <MenuItem
                      onClick={() => {
                        setMenu(false);
                        void setFollow({ data: { username: post.authorNick, follow: false } })
                          .then(() => onChange((p) => ({ ...p, following: false })))
                          .catch((err: Error) => setError(err.message));
                      }}
                    >
                      Отписаться
                    </MenuItem>
                  ) : null}
                  <MenuItem
                    danger
                    onClick={() => {
                      setMenu(false);
                      void blockAuthor({ data: { username: post.authorNick } })
                        .then(() => onAuthorGone?.())
                        .catch((err: Error) => setError(err.message));
                    }}
                  >
                    Заблокировать @{post.authorNick}
                  </MenuItem>
                </>
              )}
            </div>
          ) : null}
        </div>
      </header>
      <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">{post.body}</p>
      <footer className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={like}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ${
            post.liked ? "bg-accent-soft text-accent" : "text-muted"
          }`}
          aria-pressed={post.liked}
        >
          <Heart className={`h-4 w-4 ${post.liked ? "fill-current" : ""}`} />
          {post.likes}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ${
            open ? "bg-accent-soft text-accent" : "text-muted"
          }`}
        >
          <MessageCircle className="h-4 w-4" />
          {post.comments}
        </button>
      </footer>
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
      {open ? (
        <Comments postId={post.id} onAdded={() => onChange((p) => ({ ...p, comments: p.comments + 1 }))} />
      ) : null}
    </article>
  );
}

function MenuItem({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-bg ${
        danger ? "text-danger" : ""
      }`}
    >
      {children}
    </button>
  );
}

function Comments({ postId, onAdded }: { postId: number; onAdded: () => void }) {
  const [rows, setRows] = useState<CommentRow[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await listComments({ data: { postId } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить комментарии");
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mt-3 border-t border-line pt-3">
      {rows === null && !error ? <p className="text-sm text-muted">Загружаем…</p> : null}
      <ul className="space-y-3">
        {rows?.map((c) => (
          <li key={c.id} className="flex gap-2">
            <Avatar name={c.authorName} size={28} />
            <div className="min-w-0 flex-1 rounded-2xl bg-bg px-3 py-2">
              <p className="text-xs font-semibold">
                {c.authorName} <span className="font-normal text-muted">· {timeAgo(c.createdAt)}</span>
              </p>
              <p className="text-sm leading-relaxed break-words">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const body = text;
          if (!body.trim()) return;
          setText("");
          setError("");
          void addComment({ data: { postId, body } })
            .then(() => {
              onAdded();
              return load();
            })
            .catch((err: Error) => {
              setText(body);
              setError(err.message);
            });
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder="Комментарий"
          className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent"
        />
        <button type="submit" className="rounded-xl bg-accent px-4 text-sm font-semibold text-bg">
          Ок
        </button>
      </form>
    </div>
  );
}
