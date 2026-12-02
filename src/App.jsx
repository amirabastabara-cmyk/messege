
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "./supabase";
import {
  MessageCircle, Send, LogOut, Plus, Search, ShieldCheck,
  Copy, Check, UserRound, LoaderCircle, MessagesSquare
} from "lucide-react";
function usernameToEmail(username = "") {
  return `${username.trim().toLowerCase()}@users.hamsohbat.invalid`;
}
function shortId(id = "") {
  return id ? `${id.slice(0, 8)}…${id.slice(-5)}` : "";
}

// Merge messages without duplicates and keep chronological order.
function mergeMessages(current, incoming) {
  const map = new Map();

  for (const message of current) {
    map.set(message.id, message);
  }

  for (const message of incoming) {
    map.set(message.id, message);
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(a.created_at) - new Date(b.created_at)
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState([]);

  const [friendId, setFriendId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [realtimeStatus, setRealtimeStatus] = useState("CLOSED");

  const bottomRef = useRef(null);

  const user = session?.user;

  // Authentication
  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data, error: authError }) => {
      if (!mounted) return;

      if (authError) setError(authError.message);

      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (mounted) setSession(nextSession);
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load conversations
  const loadConversations = useCallback(async () => {
    if (!user || !supabase) return;

    const { data, error: e } = await supabase
      .from("conversation_members")
      .select("conversation_id, conversations(id, created_at, created_by)")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: false });

    if (e) {
      setError(e.message);
      return;
    }

    const rows = (data || [])
      .map((item) => item.conversations)
      .filter(Boolean);

    setConversations(rows);

    setActiveId((current) => {
      if (rows.some((item) => item.id === current)) return current;
      return rows[0]?.id || "";
    });

    if (!rows.length) setMessages([]);
  }, [user]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // REALTIME MESSAGES
  // Subscribe first, then load old messages.
  // This prevents missing messages during initial loading.
  useEffect(() => {
    if (!activeId || !supabase) {
      setMessages([]);
      setRealtimeStatus("CLOSED");
      return;
    }

    let disposed = false;

    setMessages([]);
    setRealtimeStatus("CONNECTING");

    const channel = supabase
      .channel(`messages-${activeId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeId}`,
        },
        (payload) => {
          if (disposed) return;

          const newMessage = payload.new;

          setMessages((previous) =>
            mergeMessages(previous, [newMessage])
          );
        }
      )
      .subscribe(async (status) => {
        if (disposed) return;

        setRealtimeStatus(status);

        // Load history only after the realtime subscription is active.
        if (status === "SUBSCRIBED") {
          const { data, error: fetchError } = await supabase
            .from("messages")
            .select("id, conversation_id, sender_id, content, created_at")
            .eq("conversation_id", activeId)
            .order("created_at", { ascending: true })
            .limit(200);

          if (disposed) return;

          if (fetchError) {
            setError(fetchError.message);
            return;
          }

          // Merge instead of replacing: events may arrive while history loads.
          setMessages((previous) =>
            mergeMessages(previous, data || [])
          );
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT"
        ) {
          setError("اتصال زنده برقرار نشد. در حال تلاش برای اتصال مجدد...");
        }
      });

    return () => {
      disposed = true;
      supabase.removeChannel(channel);
    };
  }, [activeId]);

  // Scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  // Authentication form
  async function handleAuth(e) {
  e.preventDefault();

  setError("");
  setNotice("");
  setAuthBusy(true);

  try {
    const normalizedUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)) {
      throw new Error(
        "نام کاربری باید ۳ تا ۲۰ نویسه و شامل حروف انگلیسی، عدد یا _ باشد."
      );
    }

    if (password.length < 6) {
      throw new Error("رمز عبور باید حداقل ۶ کاراکتر باشد.");
    }

    const authEmail = usernameToEmail(normalizedUsername);

    if (authMode === "signup") {
      const { data, error: authError } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          data: {
            username: normalizedUsername,
          },
        },
      });

      if (authError) throw authError;

      if (data.session) {
        setNotice("حساب ساخته شد و وارد شدی!");
      } else {
        setNotice(
          "حساب ساخته شد؛ تنظیم Confirm Email در Supabase را بررسی کن."
        );
      }
    } else {
      const { error: authError } =
        await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });

      if (authError) throw authError;
    }
  } catch (err) {
    setError(err.message || "مشکلی پیش آمد.");
  } finally {
    setAuthBusy(false);
  }
}

  // Sign out
  async function signOut() {
    await supabase.auth.signOut();

    setConversations([]);
    setMessages([]);
    setActiveId("");
  }

  // Create conversation
  async function createConversation(e) {
    e.preventDefault();

    setError("");
    setNotice("");

    const normalized = friendId.trim();

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalized)
    ) {
      setError("شناسه کاربری دوستت باید یک UUID معتبر باشد.");
      return;
    }

    setBusy(true);

    try {
      const { data, error: e1 } = await supabase.rpc(
        "create_direct_conversation",
        { friend_id: normalized }
      );

      if (e1) throw e1;

      setFriendId("");
      setActiveId(data);

      await loadConversations();

      setNotice("گفتگوی خصوصی ساخته شد؛ حالا پیام بفرست!");
    } catch (e1) {
      setError(e1.message || "ساخت گفتگو ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  // Send message
  async function sendMessage(e) {
    e.preventDefault();

    const content = messageText.trim();

    if (!content || !activeId || !user || busy) return;

    setBusy(true);
    setError("");

    try {
      const { data, error: e1 } = await supabase
        .from("messages")
        .insert({
          conversation_id: activeId,
          sender_id: user.id,
          content,
        })
        .select("id, conversation_id, sender_id, content, created_at")
        .single();

      if (e1) throw e1;

      // Add locally immediately.
      // Realtime event will be deduplicated by message ID.
      setMessages((previous) =>
        mergeMessages(previous, [data])
      );

      setMessageText("");
    } catch (e1) {
      setError(e1.message || "ارسال پیام ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  // Copy user ID
  async function copyId() {
    try {
      await navigator.clipboard.writeText(user.id);

      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setNotice("کپی خودکار در این مرورگر فعال نیست؛ شناسه را دستی کپی کن.");
    }
  }

  const realtimeLabel =
    realtimeStatus === "SUBSCRIBED"
      ? "اتصال زنده برقرار است"
      : realtimeStatus === "CONNECTING"
      ? "در حال اتصال..."
      : "اتصال موقتاً قطع است";

  if (!isSupabaseConfigured) {
    return (
      <main className="setup-screen">
        <div className="setup-card">
          <div className="brand-mark"><MessageCircle /></div>
          <h1>هم‌صحبت</h1>
          <p>برای اجرای پیام‌رسان، تنظیمات Supabase را وارد کن.</p>
          <code>VITE_SUPABASE_URL</code>
          <code>VITE_SUPABASE_ANON_KEY</code>
          <small>
            فایل .env.example را به .env.local تغییر نام بده و مقادیر را در آن قرار بده.
          </small>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="center-screen">
        <LoaderCircle className="spin" />
        در حال اتصال…
      </div>
    );
  }

  if (!session) {
    return (
      <main className="auth-screen">
        <div className="auth-glow glow-one" />
        <div className="auth-glow glow-two" />

        <form className="auth-card" onSubmit={handleAuth}>
          <div className="brand-mark"><MessageCircle /></div>
          <div className="eyebrow">PRIVATE MESSENGER</div>
          <h1>هم‌صحبت</h1>
          <p className="muted">
            یک فضای ساده و خصوصی برای گفت‌وگوهای تو.
          </p>

          <div className="auth-tabs">
            <button
              type="button"
              className={authMode === "login" ? "selected" : ""}
              onClick={() => setAuthMode("login")}
            >
              ورود
            </button>

            <button
              type="button"
              className={authMode === "signup" ? "selected" : ""}
              onClick={() => setAuthMode("signup")}
            >
              ساخت حساب
            </button>
          </div>

          <label>نام کاربری</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="مثلاً amir_123"
            minLength={3}
            maxLength={20}
            required
            autoComplete="username"
            dir="ltr"
          />

          <label>رمز عبور</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="حداقل ۶ کاراکتر"
            minLength={6}
            required
            autoComplete={
              authMode === "login"
                ? "current-password"
                : "new-password"
            }
          />

          {error && <div className="alert error">{error}</div>}
          {notice && <div className="alert success">{notice}</div>}

          <button className="primary-btn" disabled={authBusy}>
            {authBusy ? <LoaderCircle className="spin" /> : null}
            {authMode === "login"
              ? "ورود به پیام‌رسان"
              : "ساخت حساب رایگان"}
          </button>

          <div className="secure-note">
            <ShieldCheck size={15} />
            گفتگوها فقط برای اعضای همان گفتگو قابل مشاهده‌اند.
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand-lockup">
            <div className="brand-mark small"><MessageCircle /></div>
            <div>
              <b>هم‌صحبت</b>
              <small>پیام‌رسان خصوصی</small>
            </div>
          </div>

          <button
            className="icon-btn"
            title="گفتگوی جدید"
            onClick={() => document.getElementById("friend-id")?.focus()}
          >
            <Plus />
          </button>
        </div>

        <div className="search-box">
          <Search size={17} />
          <span>گفتگوهای تو</span>
        </div>

        <div className="conversation-list">
          {conversations.map((c) => (
            <button
              key={c.id}
              className={`conversation-item ${activeId === c.id ? "active" : ""}`}
              onClick={() => setActiveId(c.id)}
            >
              <div className="avatar"><UserRound /></div>

              <div className="conversation-meta">
                <b>گفتگوی خصوصی</b>
                <small>{shortId(c.id)}</small>
              </div>

              <span className="online-dot" />
            </button>
          ))}

          {!conversations.length && (
            <div className="empty-list">
              <MessagesSquare />
              <b>هنوز گفتگویی نداری</b>
              <small>با شناسه دوستت یک گفتگوی جدید بساز.</small>
            </div>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="my-account">
            <div className="avatar mine"><UserRound /></div>
            <div className="account-meta">
              <b>{user.user_metadata?.username || "حساب کاربری"}</b>
              <small>حساب کاربری تو</small>
            </div>
          </div>

          <button className="logout-btn" onClick={signOut}>
            <LogOut size={17} />
            خروج
          </button>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="topbar-title">
            <div className="avatar"><UserRound /></div>

            <div>
              <b>
                {activeId
                  ? "گفتگوی خصوصی"
                  : "به هم‌صحبت خوش آمدی"}
              </b>

              <small>
                {activeId
                  ? realtimeLabel
                  : "شروع یک گفت‌وگوی تازه"}
              </small>
            </div>
          </div>

          <div className="privacy-pill">
            <span />
            رمزنگاری انتقال داده
          </div>
        </header>

        <div className="workspace">
          {!activeId ? (
            <div className="welcome-panel">
              <div className="welcome-icon"><MessageCircle /></div>
              <div className="eyebrow">YOUR PRIVATE SPACE</div>
              <h2>گفت‌وگو از اینجا شروع می‌شه.</h2>
              <p>
                شناسه کاربری‌ات را برای دوستت بفرست و شناسه او را اینجا وارد کن.
              </p>

              <div className="my-id-card">
                <div>
                  <small>شناسه کاربری تو</small>
                  <b>{shortId(user.id)}</b>
                </div>

                <button onClick={copyId}>
                  {copied ? <Check /> : <Copy />}
                  {copied ? "کپی شد" : "کپی شناسه"}
                </button>
              </div>

              <form className="new-chat-form" onSubmit={createConversation}>
                <input
                  id="friend-id"
                  value={friendId}
                  onChange={(e) => setFriendId(e.target.value)}
                  placeholder="شناسه UUID دوستت را وارد کن"
                />

                <button
                  className="primary-btn"
                  disabled={busy || !friendId.trim()}
                >
                  <Plus size={18} />
                  ساخت گفتگو
                </button>
              </form>
            </div>
          ) : (
            <>
              <div className="messages-area">
                {messages.length === 0 && (
                  <div className="empty-messages">
                    <MessageCircle />
                    <b>اولین پیام رو بفرست!</b>
                    <small>این گفتگو آماده است.</small>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`message-row ${
                      m.sender_id === user.id ? "mine" : "theirs"
                    }`}
                  >
                    <div className="bubble">
                      {m.content}
                      <time>
                        {new Date(m.created_at).toLocaleTimeString(
                          "fa-IR",
                          {
                            hour: "2-digit",
                            minute: "2-digit",
                          }
                        )}
                      </time>
                    </div>
                  </div>
                ))}

                <div ref={bottomRef} />
              </div>

              <form className="composer" onSubmit={sendMessage}>
                <input
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="پیامت رو بنویس…"
                  maxLength={5000}
                />

                <button
                  className="send-btn"
                  disabled={!messageText.trim() || busy}
                  aria-label="ارسال پیام"
                >
                  <Send size={19} />
                </button>
              </form>
            </>
          )}
        </div>

        {(error || notice) && (
          <div className={`toast ${error ? "toast-error" : ""}`}>
            {error || notice}
            <button
              onClick={() => {
                setError("");
                setNotice("");
              }}
            >
              ×
            </button>
          </div>
        )}

        <footer className="app-footer">
          <span>هم‌صحبت</span>
          <span>نسخه آزمایشی · پیام‌رسان خصوصی</span>
        </footer>
      </section>
    </main>
  );
}
