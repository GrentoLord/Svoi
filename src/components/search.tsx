import { useState } from "react";
import { Search as SearchIcon, Sparkles } from "lucide-react";
import { setFollow } from "@/lib/feed.functions";
import { openDirect } from "@/lib/chat.functions";
import { searchAll, type PersonRow, type SearchResult } from "@/lib/search.functions";
import { Avatar } from "@/components/ui-bits";
import { PostCard } from "@/components/feed";

export function SearchTab({ onOpenChat }: { onOpenChat: (chatId: number) => void }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [asked, setAsked] = useState("");

  function run() {
    const q = query.trim();
    if (q.length < 2) return;
    setBusy(true);
    setError("");
    void searchAll({ data: { query: q } })
      .then((r) => {
        setResult(r);
        setAsked(q);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(false));
  }

  function patchPerson(userId: string, following: boolean) {
    setResult((prev) =>
      prev
        ? { ...prev, people: prev.people.map((p) => (p.userId === userId ? { ...p, following } : p)) }
        : prev,
    );
  }

  const empty = result && result.people.length === 0 && result.posts.length === 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-3 md:p-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
              placeholder="Ник, имя или о чём пост"
              className="w-full rounded-xl border border-line bg-surface py-3 pr-3 pl-9 text-base outline-none focus:border-accent"
              autoFocus
            />
          </div>
          <button
            type="submit"
            disabled={busy || query.trim().length < 2}
            className="rounded-xl bg-accent px-4 text-sm font-semibold text-bg disabled:opacity-50"
          >
            {busy ? "…" : "Найти"}
          </button>
        </form>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        {!result && !busy ? (
          <p className="rounded-card border border-line bg-surface p-5 text-sm leading-relaxed text-muted">
            Нейросеть понимает запрос по смыслу: найдёт людей и посты, даже если вы ошиблись в слове или
            написали иначе. Например: «кто любит гонять мяч» найдёт посты про футбол.
          </p>
        ) : null}

        {result ? (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <Sparkles className={`h-3.5 w-3.5 ${result.smart ? "text-accent" : ""}`} />
            {result.smart
              ? result.expanded.length
                ? `Нейросеть искала ещё: ${result.expanded.join(", ")}`
                : "Умный поиск включён"
              : "Обычный поиск по словам (умный режим сейчас недоступен)"}
          </p>
        ) : null}

        {empty ? (
          <p className="rounded-card border border-line bg-surface p-5 text-center text-sm text-muted">
            По запросу «{asked}» ничего не нашлось. Попробуйте другое слово.
          </p>
        ) : null}

        {result && result.people.length > 0 ? (
          <section>
            <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Люди</h2>
            <ul className="space-y-2">
              {result.people.map((p) => (
                <PersonCard
                  key={p.userId}
                  person={p}
                  onFollow={(f) => patchPerson(p.userId, f)}
                  onOpenChat={onOpenChat}
                  onError={setError}
                />
              ))}
            </ul>
          </section>
        ) : null}

        {result && result.posts.length > 0 ? (
          <section>
            <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Посты</h2>
            <div className="space-y-3">
              {result.posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onChange={(fn) =>
                    setResult((prev) =>
                      prev ? { ...prev, posts: prev.posts.map((x) => (x.id === post.id ? fn(x) : x)) } : prev,
                    )
                  }
                  onRemoved={() =>
                    setResult((prev) => (prev ? { ...prev, posts: prev.posts.filter((x) => x.id !== post.id) } : prev))
                  }
                  onAuthorGone={() =>
                    setResult((prev) =>
                      prev ? { ...prev, posts: prev.posts.filter((x) => x.authorId !== post.authorId) } : prev,
                    )
                  }
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function PersonCard({
  person,
  onFollow,
  onOpenChat,
  onError,
}: {
  person: PersonRow;
  onFollow: (following: boolean) => void;
  onOpenChat: (chatId: number) => void;
  onError: (message: string) => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
      <Avatar name={person.displayName} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold leading-tight">{person.displayName}</p>
        <p className="truncate text-xs text-muted">@{person.username}</p>
        {person.bio ? <p className="mt-0.5 line-clamp-2 text-sm text-muted">{person.bio}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            person.following ? "border border-line text-muted" : "bg-accent text-bg"
          }`}
          onClick={() => {
            void setFollow({ data: { username: person.username, follow: !person.following } })
              .then((r) => onFollow(r.following))
              .catch((err: Error) => onError(err.message));
          }}
        >
          {person.following ? "Вы подписаны" : "Подписаться"}
        </button>
        <button
          type="button"
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
          onClick={() => {
            void openDirect({ data: { username: person.username } })
              .then((r) => onOpenChat(r.chatId))
              .catch((err: Error) => onError(err.message));
          }}
        >
          Написать
        </button>
      </div>
    </li>
  );
}
