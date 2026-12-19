import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Send, UserPlus, Users } from "lucide-react";
import {
  addToGroup,
  blockPeer,
  createGroup,
  leaveChat,
  listChats,
  listMessages,
  openDirect,
  sendMessage,
  type ChatRow,
  type MessageRow,
} from "@/lib/chat.functions";
import { Avatar } from "@/components/ui-bits";

export function ChatsTab({
  openChatId,
  onOpenedChat,
}: {
  openChatId: number | null;
  onOpenedChat: () => void;
}) {
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [composer, setComposer] = useState<"none" | "direct" | "group">("none");
  const [nick, setNick] = useState("");
  const [title, setTitle] = useState("");
  const [members, setMembers] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setChats(await listChats());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить чаты");
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (openChatId !== null) {
      setActiveId(openChatId);
      onOpenedChat();
      void load();
    }
  }, [openChatId, onOpenedChat, load]);

  const active = chats.find((c) => c.id === activeId) ?? null;

  async function start() {
    setError("");
    try {
      if (composer === "direct") {
        const { chatId } = await openDirect({ data: { username: nick } });
        setActiveId(chatId);
      } else {
        const list = members
          .split(/[\s,;]+/)
          .map((m) => m.trim())
          .filter(Boolean);
        const { chatId } = await createGroup({ data: { title, members: list } });
        setActiveId(chatId);
      }
      setComposer("none");
      setNick("");
      setTitle("");
      setMembers("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не получилось");
    }
  }

  return (
    <div className="grid min-h-0 flex-1 md:grid-cols-[320px_1fr]">
      <aside className={`flex min-h-0 flex-col border-line md:border-r ${active ? "hidden md:flex" : "flex"}`}>
        <div className="border-b border-line p-3">
          <div className="grid grid-cols-2 gap-2">
            <Mini onClick={() => setComposer(composer === "direct" ? "none" : "direct")}>
              <Plus className="mr-1 inline h-3.5 w-3.5" />
              Личный чат
            </Mini>
            <Mini onClick={() => setComposer(composer === "group" ? "none" : "group")}>
              <Users className="mr-1 inline h-3.5 w-3.5" />
              Группа
            </Mini>
          </div>
          {composer !== "none" ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void start();
              }}
            >
              {composer === "direct" ? (
                <input
                  value={nick}
                  onChange={(e) => setNick(e.target.value)}
                  placeholder="Ник, например @misha_05"
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-accent"
                  autoFocus
                />
              ) : (
                <>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Название группы"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-accent"
                    autoFocus
                  />
                  <input
                    value={members}
                    onChange={(e) => setMembers(e.target.value)}
                    placeholder="Ники участников через пробел"
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-accent"
                  />
                </>
              )}
              <div className="flex gap-2">
                <button type="submit" className="flex-1 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-bg">
                  {composer === "group" ? "Создать" : "Открыть"}
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-line px-3 py-2.5 text-sm"
                  onClick={() => setComposer("none")}
                >
                  Отмена
                </button>
              </div>
            </form>
          ) : null}
          {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {chats.length === 0 ? (
            <li className="p-6 text-sm leading-relaxed text-muted">
              Пока пусто. Найдите человека по нику во вкладке «Поиск» или нажмите «Личный чат».
            </li>
          ) : (
            chats.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left ${
                    c.id === activeId ? "bg-accent-soft" : "hover:bg-surface"
                  }`}
                >
                  <Avatar name={c.title} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {c.kind === "group" ? <Users className="h-3.5 w-3.5 shrink-0 text-accent" /> : null}
                      <span className="truncate">{c.title}</span>
                    </span>
                    <span className="line-clamp-1 text-sm text-muted">{c.lastBody || "Нет сообщений"}</span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </aside>

      <section className={`min-h-0 flex-col ${active ? "flex" : "hidden md:flex"}`}>
        {active ? (
          <Thread
            chat={active}
            onBack={() => setActiveId(null)}
            onLeft={() => {
              setActiveId(null);
              void load();
            }}
            onChanged={() => void load()}
          />
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div className="max-w-sm">
              <Users className="mx-auto mb-3 h-6 w-6 text-accent" />
              <h2 className="text-xl font-semibold tracking-tight">Выберите чат</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Сообщения видят только участники чата. Написать человеку можно по его нику.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function Mini({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border border-line bg-surface px-2 py-2.5 text-xs font-semibold">
      {children}
    </button>
  );
}

function Thread({
  chat,
  onBack,
  onLeft,
  onChanged,
}: {
  chat: ChatRow;
  onBack: () => void;
  onLeft: () => void;
  onChanged: () => void;
}) {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [addNick, setAddNick] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const after = useRef(0);

  const pull = useCallback(async () => {
    const rows = await listMessages({ data: { chatId: chat.id, afterId: after.current } });
    if (!rows.length) return;
    after.current = rows[rows.length - 1]!.id;
    setMessages((prev) => [...prev, ...rows]);
  }, [chat.id]);

  useEffect(() => {
    after.current = 0;
    setMessages([]);
    setAdding(false);
    void pull().catch((e: Error) => setErr(e.message));
    const t = setInterval(() => {
      void pull().catch(() => {});
    }, 2500);
    return () => clearInterval(t);
  }, [pull]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-xl md:hidden" onClick={onBack} aria-label="Назад">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{chat.title}</p>
          <p className="text-xs text-muted">
            {chat.kind === "group" ? `Группа · участников: ${chat.memberCount}` : "Личный диалог"}
          </p>
        </div>
        {chat.kind === "group" ? (
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-xl text-accent"
            onClick={() => setAdding((v) => !v)}
            aria-label="Добавить участника"
          >
            <UserPlus className="h-5 w-5" />
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-xl px-3 py-2 text-xs font-semibold text-muted"
          onClick={() => {
            void leaveChat({ data: { chatId: chat.id } }).then(onLeft);
          }}
        >
          Выйти
        </button>
        {chat.kind === "direct" ? (
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-xs font-semibold text-danger"
            onClick={() => {
              void blockPeer({ data: { chatId: chat.id } }).then(onLeft);
            }}
          >
            Блок
          </button>
        ) : null}
      </div>
      {adding ? (
        <form
          className="flex gap-2 border-b border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErr("");
            void addToGroup({ data: { chatId: chat.id, username: addNick } })
              .then(() => {
                setAddNick("");
                setAdding(false);
                onChanged();
              })
              .catch((error: Error) => setErr(error.message));
          }}
        >
          <input
            value={addNick}
            onChange={(e) => setAddNick(e.target.value)}
            placeholder="Ник нового участника"
            autoCapitalize="none"
            autoCorrect="off"
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
            autoFocus
          />
          <button type="submit" className="rounded-xl bg-accent px-4 text-sm font-semibold text-bg">
            Добавить
          </button>
        </form>
      ) : null}
      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                m.mine ? "bg-accent text-bg" : "border border-line bg-surface"
              }`}
            >
              {!m.mine ? <p className="mb-0.5 text-xs font-semibold text-accent">{m.authorName}</p> : null}
              <p>{m.body}</p>
            </div>
          </div>
        ))}
      </div>
      {err ? <p className="px-4 text-sm text-danger">{err}</p> : null}
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          const body = text;
          if (!body.trim()) return;
          setText("");
          setErr("");
          void sendMessage({ data: { chatId: chat.id, body } })
            .then(() => pull())
            .catch((error: Error) => {
              setText(body);
              setErr(error.message);
            });
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Сообщение"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-accent"
        />
        <button type="submit" className="grid h-12 w-12 place-items-center rounded-xl bg-accent text-bg" aria-label="Отправить">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
