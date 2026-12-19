import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { RedirectToSignIn, SignInGate, UserButton } from "@/lib/auth/gates";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { Newspaper, MessageCircle, Search, Shield } from "lucide-react";
import { getMe, saveProfile, type Profile } from "@/lib/chat.functions";
import { NICK_HINT, isNickEmail } from "@/lib/nick";
import { ChatsTab } from "@/components/chats";
import { FeedTab } from "@/components/feed";
import { SearchTab } from "@/components/search";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <SignInGate fallback={<RedirectToSignIn />}>
      <App />
    </SignInGate>
  );
}

function App() {
  const user = useCurrentUser();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [autoFailed, setAutoFailed] = useState(false);

  const refreshMe = useCallback(async () => {
    try {
      setProfile(await getMe());
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  // Зарегистрировались по нику и паролю — профиль создаём сами, ник уже выбран.
  useEffect(() => {
    if (profile !== null || autoFailed || !user || !isNickEmail(user.primaryEmail) || !user.displayName) return;
    void saveProfile({ data: { username: user.displayName } })
      .then(setProfile)
      .catch(() => setAutoFailed(true));
  }, [profile, autoFailed, user]);

  if (profile === undefined) return <Splash note="Открываем Свои…" />;
  if (!profile) {
    if (user && isNickEmail(user.primaryEmail) && !autoFailed) return <Splash note="Создаём профиль…" />;
    return <Setup onDone={setProfile} />;
  }
  return <Main profile={profile} onProfile={setProfile} />;
}

function Splash({ note }: { note: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-bg text-sm text-muted">
      <p>{note}</p>
    </main>
  );
}

function Setup({ onDone }: { onDone: (p: Profile) => void }) {
  const [nick, setNick] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <main className="grid min-h-screen place-items-center bg-bg px-5 text-ink">
      <form
        className="w-full max-w-md rounded-card border border-line bg-surface p-8"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          void saveProfile({ data: { username: nick } })
            .then(onDone)
            .catch((err: Error) => setError(err.message || "Не получилось сохранить"))
            .finally(() => setBusy(false));
        }}
      >
        <h1 className="text-2xl font-semibold tracking-tight">Выберите ник</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          По нему вас найдут друзья. Настоящую фамилию и школу писать не нужно.
        </p>
        <input
          value={nick}
          onChange={(e) => setNick(e.target.value)}
          maxLength={21}
          autoCapitalize="none"
          autoCorrect="off"
          className="mt-6 w-full rounded-xl border border-line bg-bg px-3 py-3 text-base outline-none focus:border-accent"
          placeholder="например, misha_05"
          autoFocus
        />
        <p className="mt-2 text-xs text-muted">{NICK_HINT}</p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={busy || nick.trim().length < 3}
          className="mt-5 w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-bg disabled:opacity-60"
        >
          {busy ? "Сохраняем…" : "Продолжить"}
        </button>
        <div className="mt-4 flex justify-center">
          <UserButton />
        </div>
      </form>
    </main>
  );
}

type TabId = "feed" | "chats" | "search";

function Main({ profile, onProfile }: { profile: Profile; onProfile: (p: Profile) => void }) {
  const [tab, setTab] = useState<TabId>("feed");
  const [openChatId, setOpenChatId] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);

  const clearOpen = useCallback(() => setOpenChatId(null), []);

  const tabs: { id: TabId; label: string; icon: typeof Newspaper }[] = [
    { id: "feed", label: "Лента", icon: Newspaper },
    { id: "chats", label: "Чаты", icon: MessageCircle },
    { id: "search", label: "Поиск", icon: Search },
  ];

  return (
    <main className="mx-auto flex h-dvh max-w-5xl flex-col bg-bg text-ink">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-bg">
            <Shield className="h-4 w-4" />
          </span>
          <button type="button" className="min-w-0 text-left" onClick={() => setEditing((v) => !v)}>
            <p className="truncate font-semibold tracking-tight">Свои</p>
            <p className="truncate text-xs text-muted">
              {profile.displayName} · @{profile.username} · изменить
            </p>
          </button>
        </div>
        <UserButton />
      </header>

      {editing ? (
        <ProfileEditor
          profile={profile}
          onSaved={(p) => {
            onProfile(p);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col">
        {tab === "feed" ? <FeedTab /> : null}
        {tab === "chats" ? <ChatsTab openChatId={openChatId} onOpenedChat={clearOpen} /> : null}
        {tab === "search" ? (
          <SearchTab
            onOpenChat={(id) => {
              setOpenChatId(id);
              setTab("chats");
            }}
          />
        ) : null}
      </div>

      <nav className="grid grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${
              tab === id ? "text-accent" : "text-muted"
            }`}
            aria-current={tab === id ? "page" : undefined}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>
    </main>
  );
}

function ProfileEditor({
  profile,
  onSaved,
  onCancel,
}: {
  profile: Profile;
  onSaved: (p: Profile) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="space-y-2 border-b border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        void saveProfile({ data: { displayName: name, bio } })
          .then(onSaved)
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <label className="text-xs font-semibold tracking-wide text-muted uppercase">Имя в профиле</label>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={24}
        className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent"
      />
      <label className="text-xs font-semibold tracking-wide text-muted uppercase">О себе (по этому тексту вас тоже находят)</label>
      <textarea
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        maxLength={160}
        rows={2}
        placeholder="Например: люблю футбол и рисовать"
        className="w-full resize-none rounded-xl border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent"
      />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-bg disabled:opacity-60">
          {busy ? "Сохраняем…" : "Сохранить"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-xl border border-line px-4 py-2.5 text-sm">
          Отмена
        </button>
      </div>
    </form>
  );
}
