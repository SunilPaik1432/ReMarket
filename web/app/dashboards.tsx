"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCheck,
  Eye,
  Flag,
  History,
  ShieldAlert,
  ShieldBan,
  Trash2,
} from "lucide-react";
import {
  api,
  base,
  useData,
  money,
  shortDate,
  User,
  Item,
  Chat,
  Message,
  Offer,
  OfferEvent,
  Report,
  UserReport,
  PublicSeller,
  BlockedUser,
  SellerAnalytics,
  AdminAnalytics,
  AdminUser,
  AdminListing,
  AuditLog,
  SUBCATEGORIES,
  SPEC_FIELDS,
  INDIAN_STATES,
} from "./client";
import {
  useMarket,
  go,
  State,
  Link,
  Badge,
  Card,
} from "./components";

const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return new FormData(e.currentTarget);
};

export function Editor({ item: x }: { item?: Item }) {
  const { cats, act } = useMarket();
  const [step, setStep] = useState(1);
  const [catId, setCatId] = useState<number>(x?.category || cats[0]?.id || 1);
  const [subcat, setSubcat] = useState(x?.subcategory || "");
  const [kept, setKept] = useState<string[]>(x?.photos || []);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [specs, setSpecs] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (x?.specs) {
      for (const [k, v] of Object.entries(x.specs)) out[k] = String(v);
    }
    return out;
  });
  const [previewData, setPreviewData] = useState<{
    title: string;
    price: number;
    condition: string;
    city: string;
    description: string;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(
    () => () => previews.forEach((u) => URL.revokeObjectURL(u)),
    [previews],
  );

  const catName = cats.find((c) => c.id === catId)?.name || "Electronics";
  const subList = SUBCATEGORIES[catName] || [];
  const specKeys = SPEC_FIELDS[catName] || ["Brand", "Model", "Usage"];

  const moveKept = (idx: number, dir: -1 | 1) => {
    const next = [...kept];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setKept(next);
  };

  const submitListing = (publishStatus: "AVAILABLE" | "DRAFT") => {
    if (!formRef.current) return;
    if (publishStatus === "AVAILABLE" && !formRef.current.reportValidity())
      return;
    const f = new FormData(formRef.current);
    const payload = new FormData();
    for (const file of newFiles) payload.append("photos", file);
    const cleanSpecs: Record<string, string> = {};
    for (const [k, v] of Object.entries(specs)) {
      if (v.trim()) cleanSpecs[k] = v.trim();
    }
    const body = {
      title: String(f.get("title") || ""),
      description: String(f.get("description") || ""),
      category: Number(f.get("category") || catId),
      subcategory: String(f.get("subcategory") || subcat),
      condition: String(f.get("condition") || "Good"),
      city: String(f.get("city") || ""),
      state: String(f.get("state") || ""),
      locality: String(f.get("locality") || ""),
      price: Number(f.get("price") || 1),
      negotiable: f.get("negotiable") === "on",
      usage_age: String(f.get("usage_age") || ""),
      defects: String(f.get("defects") || ""),
      specs: cleanSpecs,
      status: publishStatus,
      ...(x ? { keep_photos: kept } : {}),
    };
    payload.append("data", JSON.stringify(body));
    act(async () => {
      const res = await api<{ id: number }>(
        x ? "/listings/" + x.id : "/listings",
        payload,
        x ? "PUT" : "POST",
      );
      go(publishStatus === "DRAFT" ? "mine" : "item/" + res.id);
    }, publishStatus === "DRAFT" ? "Draft saved" : "Listing saved");
  };

  return (
    <section className="panel wizard">
      <div className="line m-0 mb-4">
        <h1 className="m-0">{x ? "Edit listing" : "Sell an item"}</h1>
        <div className="wizard-steps" role="tablist" aria-label="Listing steps">
          {[
            [1, "1. Category"],
            [2, "2. Details"],
            [3, "3. Price & Location"],
            [4, "4. Photos"],
          ].map(([n, label]) => (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={step === n}
              className={step === n ? "sm-btn" : "ghost sm-btn"}
              onClick={() => setStep(Number(n))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          submitListing("AVAILABLE");
        }}
      >
        <div className={"wizard-card " + (step === 1 ? "active-step" : "")}>
          <h3>Step 1 · Category &amp; Specifications</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label>
              Category
              <select
                name="category"
                value={catId}
                onChange={(e) => {
                  setCatId(Number(e.target.value));
                  setSubcat("");
                }}
              >
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Item type
              <select
                name="subcategory"
                value={subcat}
                onChange={(e) => setSubcat(e.target.value)}
              >
                <option value="">General {catName}</option>
                {subList.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Condition
              <select name="condition" defaultValue={x?.condition || "Good"}>
                {["Like new", "Good", "Fair", "Poor"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
            {specKeys.map((sk) => (
              <label key={sk}>
                {sk}
                <input
                  value={specs[sk] || ""}
                  placeholder={sk}
                  maxLength={80}
                  onChange={(e) =>
                    setSpecs((prev) => ({ ...prev, [sk]: e.target.value }))
                  }
                />
              </label>
            ))}
          </div>
        </div>

        <div className={"wizard-card " + (step === 2 ? "active-step" : "")}>
          <h3>Step 2 · Title, Usage &amp; Condition Disclosure</h3>
          <label>
            Title
            <input
              name="title"
              required
              minLength={3}
              maxLength={100}
              placeholder="e.g. Sony DSLR camera kit with 18-55mm lens"
              defaultValue={x?.title}
            />
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
            <label>
              Product age / usage history
              <input
                name="usage_age"
                maxLength={80}
                placeholder="e.g. 2 years old, weekend use"
                defaultValue={x?.usage_age}
              />
            </label>
            <label>
              Disclosed defects or wear
              <input
                name="defects"
                maxLength={500}
                placeholder="e.g. Light corner scuff, battery holds 3h"
                defaultValue={x?.defects}
              />
            </label>
          </div>
          <label className="mt-3">
            Description
            <textarea
              name="description"
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              placeholder="Describe working condition, included accessories, and reason for selling."
              defaultValue={x?.description}
            />
          </label>
        </div>

        <div className={"wizard-card " + (step === 3 ? "active-step" : "")}>
          <h3>Step 3 · Pricing &amp; Location</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <label>
              Price (₹)
              <input
                type="number"
                name="price"
                min="1"
                max="999999999"
                required
                defaultValue={x?.price}
              />
            </label>
            <label>
              City
              <input
                name="city"
                required
                minLength={2}
                maxLength={60}
                placeholder="e.g. Bengaluru"
                defaultValue={x?.city}
              />
            </label>
            <label>
              State
              <input
                name="state"
                list="indian-states"
                maxLength={60}
                placeholder="e.g. Karnataka"
                defaultValue={x?.state}
              />
              <datalist id="indian-states">
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            <label>
              Locality / Neighbourhood
              <input
                name="locality"
                maxLength={80}
                placeholder="e.g. Indiranagar"
                defaultValue={x?.locality}
              />
            </label>
          </div>
          <label className="check-label mt-3">
            <input
              type="checkbox"
              name="negotiable"
              defaultChecked={x?.negotiable ?? true}
            />
            Negotiable (allow buyer offers)
          </label>
        </div>

        <div className={"wizard-card " + (step === 4 ? "active-step" : "")}>
          <h3>Step 4 · Photographs &amp; Publish</h3>
          {kept.length > 0 && (
            <div className="mb-3">
              <small>CURRENT PHOTOS (REORDER OR REMOVE)</small>
              <div className="thumbs">
                {kept.map((p, idx) => (
                  <div key={p} className="thumb-edit">
                    <img src={base + "/images/" + p} alt={"Saved " + (idx + 1)} />
                    <div className="thumb-actions">
                      <button
                        type="button"
                        className="ghost sm-btn"
                        aria-label={"Move photo " + (idx + 1) + " left"}
                        disabled={idx === 0}
                        onClick={() => moveKept(idx, -1)}
                      >
                        <ArrowLeft size={13} />
                      </button>
                      <button
                        type="button"
                        className="ghost sm-btn"
                        aria-label={"Move photo " + (idx + 1) + " right"}
                        disabled={idx === kept.length - 1}
                        onClick={() => moveKept(idx, 1)}
                      >
                        <ArrowRight size={13} />
                      </button>
                      <button
                        type="button"
                        className="ghost sm-btn"
                        aria-label={"Remove photo " + (idx + 1)}
                        onClick={() =>
                          setKept((prev) => prev.filter((k) => k !== p))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <label>
            {x ? "Add or replace photos (optional)" : "Photos"}
            <input
              type="file"
              name="photos"
              accept="image/png,image/jpeg,image/webp"
              multiple
              required={!x && kept.length === 0}
              onChange={(e) => {
                const files = Array.from(e.target.files || []).slice(0, 4);
                setNewFiles(files);
                setPreviews(files.map((f) => URL.createObjectURL(f)));
              }}
            />
          </label>
          <span className="text-sm text-gray-600">
            Up to 4 still images · 5 MB each · 15 MB total
          </span>
          {previews.length > 0 && (
            <div className="thumbs">
              {previews.map((p) => (
                <img key={p} alt="Preview" src={p} />
              ))}
            </div>
          )}
        </div>

        <div className="actions justify-between">
          <div className="actions m-0">
            <button
              type="button"
              className="ghost"
              onClick={() => {
                if (previewData) {
                  setPreviewData(null);
                } else if (formRef.current) {
                  const fd = new FormData(formRef.current);
                  setPreviewData({
                    title: String(fd.get("title") || "Untitled"),
                    price: Number(fd.get("price") || 0),
                    condition: String(fd.get("condition") || "Good"),
                    city: String(fd.get("city") || "City"),
                    description: String(fd.get("description") || ""),
                  });
                }
              }}
            >
              <Eye size={16} />
              {previewData ? "Hide preview" : "Preview listing"}
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => submitListing("DRAFT")}
            >
              Save draft
            </button>
          </div>
          <button>{x ? "Save changes" : "Publish listing"}</button>
        </div>
      </form>

      {previewData && (
        <div className="panel mt-4 preview-box">
          <small>LISTING PREVIEW</small>
          <h3>{previewData.title}</h3>
          <p>
            {money(previewData.price)} · {previewData.condition} ·{" "}
            {previewData.city}
          </p>
          <p className="whitespace-pre-wrap">{previewData.description}</p>
        </div>
      )}
    </section>
  );
}

export function Offers({ seller }: { seller: boolean }) {
  const { me, act } = useMarket();
  const { data, error } = useData<Offer[]>("/offers");
  const analytics = useData<SellerAnalytics>(
    seller ? "/listings/analytics" : "/offers",
  );
  const [incoming, set] = useState(seller);
  const [counterId, setCounterId] = useState<number | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [historyRows, setHistoryRows] = useState<OfferEvent[]>([]);

  const list = data?.filter((o) => (o.seller === me!.id) === incoming);

  const openHistory = async (oid: number) => {
    if (historyId === oid) {
      setHistoryId(null);
      return;
    }
    const rows = await api<OfferEvent[]>(`/offers/${oid}/history`);
    setHistoryRows(rows);
    setHistoryId(oid);
  };

  return (
    <>
      <h1>{seller ? "Seller dashboard" : "My offers"}</h1>
      <div className="actions">
        <Link style="btn ghost" to="mine">
          My listings
        </Link>
        <Link style="btn" to="new">
          + Sell an item
        </Link>
      </div>

      {seller && analytics.data && "summary" in analytics.data && (
        <section className="kpi-grid mb-6" aria-label="Seller analytics">
          {[
            ["Active", analytics.data.summary.active],
            ["Drafts", analytics.data.summary.drafts],
            ["Reserved", analytics.data.summary.reserved],
            ["Sold", analytics.data.summary.sold],
            ["Total views", analytics.data.summary.total_views],
            ["Favourites", analytics.data.summary.total_favourites],
            ["Open offers", analytics.data.summary.open_offers],
          ].map(([label, val]) => (
            <div key={String(label)} className="panel kpi-card">
              <small>{label}</small>
              <strong>{val}</strong>
            </div>
          ))}
        </section>
      )}

      <div className="chips">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            className={incoming === v ? "" : "ghost"}
            onClick={() => set(v)}
          >
            {v ? "Incoming" : "Outgoing"} (
            {data?.filter((o) => (o.seller === me!.id) === v).length || 0})
          </button>
        ))}
      </div>

      {list?.length ? (
        list.map((o) => {
          const canDecide =
            !o.hidden &&
            o.listing_status === "AVAILABLE" &&
            ((incoming && o.status === "PENDING") ||
              (o.status === "COUNTERED" && o.counter_by !== me!.id));
          const canCounter = canDecide;
          const canWithdraw =
            !incoming &&
            !o.hidden &&
            ["PENDING", "COUNTERED"].includes(o.status);

          return (
            <section key={o.id} className="panel mb-4">
              <div className="line m-0">
                <div>
                  <Badge s={o.status} />{" "}
                  {o.listing_status !== "AVAILABLE" && (
                    <Badge s={o.listing_status} />
                  )}
                  <h3>
                    {o.hidden ? (
                      "Hidden listing"
                    ) : (
                      <Link to={"item/" + o.listing}>{o.title}</Link>
                    )}
                  </h3>
                  <p className="m-0">
                    {incoming ? o.bidder : "Your offer"} ·{" "}
                    <strong>{money(o.amount)}</strong>
                    {o.note ? ` — “${o.note}”` : ""}
                  </p>
                </div>

                <div className="actions m-0">
                  {canDecide &&
                    ["Accept", "Reject"].map((d) => (
                      <button
                        className={d === "Reject" ? "ghost" : ""}
                        key={d}
                        onClick={() => {
                          if (
                            confirm(
                              d +
                                " this offer?" +
                                (d === "Accept"
                                  ? " All other pending offers will close."
                                  : ""),
                            )
                          )
                            act(
                              () =>
                                api(
                                  "/offers/" + o.id + "/" + d.toLowerCase(),
                                  {},
                                ),
                              "Decision saved",
                              seller ? "seller" : "offers",
                            );
                        }}
                      >
                        {d}
                      </button>
                    ))}
                  {canCounter && (
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        setCounterId(counterId === o.id ? null : o.id)
                      }
                    >
                      Counter
                    </button>
                  )}
                  {canWithdraw && (
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => {
                        if (confirm("Withdraw this offer?"))
                          act(
                            () => api(`/offers/${o.id}/withdraw`, {}),
                            "Offer withdrawn",
                            "offers",
                          );
                      }}
                    >
                      Withdraw
                    </button>
                  )}
                  <button
                    type="button"
                    className="ghost sm-btn"
                    onClick={() => openHistory(o.id)}
                  >
                    <History size={14} /> History
                  </button>
                </div>
              </div>

              {counterId === o.id && (
                <form
                  className="filters mt-4"
                  onSubmit={(e) => {
                    const f = values(e);
                    act(
                      () =>
                        api(`/offers/${o.id}/counter`, {
                          amount: Number(f.get("amount")),
                          note: String(f.get("note") || ""),
                        }),
                      "Counteroffer sent",
                      seller ? "seller" : "offers",
                    );
                  }}
                >
                  <label>
                    Counter amount (₹)
                    <input
                      name="amount"
                      type="number"
                      min="1"
                      max="999999999"
                      required
                      defaultValue={o.amount}
                    />
                  </label>
                  <label>
                    Note (optional)
                    <input
                      name="note"
                      maxLength={300}
                      placeholder="e.g. Can meet halfway"
                    />
                  </label>
                  <button>Send counter</button>
                </form>
              )}

              {historyId === o.id && (
                <div className="history-box mt-4">
                  <small>NEGOTIATION HISTORY</small>
                  <ul>
                    {historyRows.map((ev) => (
                      <li key={ev.id}>
                        <strong>{ev.event_type}</strong> by {ev.actor_name}
                        {ev.amount ? ` · ${money(ev.amount)}` : ""}
                        {ev.note ? ` — ${ev.note}` : ""} ·{" "}
                        <span>{shortDate(ev.created)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          );
        })
      ) : (
        <State error={error} empty={data ? "No offers here yet." : undefined} />
      )}
    </>
  );
}

export function Inbox({ id }: { id: number }) {
  const { refreshCounts } = useMarket();
  const { data, error } = useData<Chat[]>("/chats");
  const current = data?.find((t) => t.id === id);
  const [preview, setPreview] = useState("");
  return (
    <>
      <h1>Inbox</h1>
      {!data?.length ? (
        <State
          error={error}
          empty={data ? "Message a seller to start a conversation." : undefined}
        />
      ) : (
        <div className="inbox">
          <aside>
            {data.map((t) => (
              <Link
                style={"panel " + (t === current ? "chosen" : "")}
                key={t.id}
                to={"inbox/" + t.id}
              >
                <div className="line m-0">
                  <strong>
                    {t.name} · {t.title}
                  </strong>
                  {t.unread > 0 && t !== current && (
                    <span className="pill-count">{t.unread}</span>
                  )}
                </div>
                <p className="truncate">
                  {(t === current && preview) || t.last || "New conversation"}
                </p>
              </Link>
            ))}
          </aside>
          {current ? (
            <Thread
              chat={current}
              onPreview={(text) => {
                setPreview(text);
                refreshCounts();
              }}
            />
          ) : (
            <State empty="Select a conversation" />
          )}
        </div>
      )}
    </>
  );
}

function Thread({
  chat,
  onPreview,
}: {
  chat: Chat;
  onPreview: (text: string) => void;
}) {
  const { me, act, refreshCounts } = useMarket();
  const [messages, set] = useState<Message[]>([]);
  const [status, change] = useState("Connecting…");
  const log = useRef<HTMLDivElement>(null);
  const onPreviewRef = useRef(onPreview);
  const refreshCountsRef = useRef(refreshCounts);
  useEffect(() => {
    onPreviewRef.current = onPreview;
    refreshCountsRef.current = refreshCounts;
  });

  useEffect(() => {
    let done = false,
      last = 0,
      timer: ReturnType<typeof setTimeout>,
      socket: WebSocket;
    function offline() {
      clearTimeout(timer);
      change("Reconnecting… You are offline.");
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    }
    function connect() {
      if (done) return;
      if (!navigator.onLine) {
        offline();
        return;
      }
      if (socket && socket.readyState < WebSocket.CLOSING) return;
      socket = new WebSocket(
        base.replace(/^http/, "ws") + "/live/" + chat.id + "?after=" + last,
      );
      socket.onopen = () => {
        change("Live");
        api(`/chats/${chat.id}/read`, {})
          .then(() => refreshCountsRef.current())
          .catch(() => {});
      };
      socket.onmessage = (e) => {
        const msg: Message = JSON.parse(e.data);
        if (msg.id > last) {
          last = msg.id;
          onPreviewRef.current(msg.body);
          set((m) => [...m, msg]);
        }
      };
      socket.onclose = () => {
        if (!done) {
          change("Reconnecting… Check your sign-in if this persists.");
          api<User | null>("/session")
            .then((account) => {
              if (done) return;
              if (account?.id !== me?.id)
                window.dispatchEvent(new Event("session-expired"));
              else timer = setTimeout(connect, 3000);
            })
            .catch(() => {
              if (!done) timer = setTimeout(connect, 3000);
            });
        }
      };
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", connect);
    connect();
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", connect);
      done = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [chat.id, me?.id]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  return (
    <section className="panel">
      <div className="line m-0">
        <div>
          <h3 className="m-0">
            <Link to={"item/" + chat.listing}>{chat.title}</Link>
          </h3>
          <small>
            <Link to={"user/" + chat.other_id}>{chat.name}</Link> · {status}
          </small>
        </div>
        {chat.listing_status !== "AVAILABLE" && (
          <Badge s={chat.listing_status} />
        )}
      </div>
      <div className="log" ref={log} role="log">
        {messages.map((m) => (
          <div key={m.id} className={m.sender === me!.id ? "sent" : "received"}>
            {m.body}
            <time>
              {new Date(m.created).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
              {m.sender === me!.id && (
                <span className="receipt" title="Delivery status">
                  {m.id <= chat.other_read_id ? (
                    <CheckCheck size={12} />
                  ) : (
                    <Check size={12} />
                  )}
                </span>
              )}
            </time>
          </div>
        ))}
      </div>
      {chat.hidden ? (
        "Read-only · listing hidden"
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            const form = e.currentTarget,
              body = values(e).get("body");
            act(async () => {
              await api("/chats/" + chat.id, { body });
              form.reset();
            });
          }}
        >
          <input
            aria-label="Message"
            placeholder="Write a message"
            name="body"
            required
            maxLength={2000}
          />
          <button>Send</button>
        </form>
      )}
    </section>
  );
}

export function ProfilePage({ onLogout }: { onLogout: () => void }) {
  const { me, setMe, act } = useMarket();
  const blocks = useData<BlockedUser[]>("/blocks");
  if (!me) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <section className="panel">
        <div className="line m-0 mb-4">
          <div className="flex items-center gap-4">
            <div className="avatar-lg">
              {me.avatar ? (
                <img src={base + "/avatars/" + me.avatar} alt={me.name} />
              ) : (
                me.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div>
              <small>YOUR PROFILE</small>
              <h1 className="m-0">{me.name}</h1>
              <p className="m-0">{me.email}</p>
              {me.created_at && (
                <small>Member since {shortDate(me.created_at)}</small>
              )}
              <div className="mt-1 flex items-center gap-2">
                <Badge s={me.email_verified ? "AVAILABLE" : "PENDING"} />
                <span className="text-xs">
                  {me.email_verified ? "Email verified" : "Email unverified"}
                </span>
                {!me.email_verified && (
                  <button
                    type="button"
                    className="ghost sm-btn"
                    onClick={() =>
                      act(
                        () => api("/resend-verification", {}),
                        "Verification email sent",
                      )
                    }
                  >
                    Resend
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <label className="mb-4">
          Profile photo
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const fd = new FormData();
              fd.append("avatar", file);
              act(async () => {
                const updated = await api<User>("/me/avatar", fd, "POST");
                setMe(updated);
              }, "Profile photo updated");
            }}
          />
        </label>

        <form
          onSubmit={(e) => {
            const f = values(e);
            act(async () => {
              const updated = await api<User>(
                "/me",
                {
                  name: String(f.get("name") || ""),
                  bio: String(f.get("bio") || ""),
                  city: String(f.get("city") || ""),
                  state: String(f.get("state") || ""),
                  privacy_hide_city: f.get("privacy_hide_city") === "on",
                },
                "PUT",
              );
              setMe(updated);
            }, "Profile updated");
          }}
        >
          <label>
            Display name
            <input
              name="name"
              required
              minLength={2}
              maxLength={60}
              defaultValue={me.name}
            />
          </label>
          <label>
            Bio
            <textarea
              name="bio"
              maxLength={500}
              rows={3}
              defaultValue={me.bio || ""}
              placeholder="Tell buyers or sellers a bit about yourself"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>
              City
              <input name="city" maxLength={60} defaultValue={me.city || ""} />
            </label>
            <label>
              State
              <input
                name="state"
                maxLength={60}
                defaultValue={me.state || ""}
              />
            </label>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              name="privacy_hide_city"
              defaultChecked={Boolean(me.privacy_hide_city)}
            />
            Hide my city on my public profile
          </label>
          <button>Save profile</button>
        </form>
      </section>

      <section className="panel">
        <small>WORKSPACE &amp; SHORTCUTS</small>
        <div className="grid gap-3 my-4">
          {[
            ["user/" + me.id, "View public seller profile"],
            ["seller", "Seller dashboard & analytics"],
            ["mine", "My listings (Active, Drafts, Sold)"],
            ["buyer", "Buyer dashboard & recently viewed"],
            ["offers", "My offers"],
            ["saved", "Favourites"],
            ["inbox", "Messages"],
            ...(me.admin ? [["reports", "Moderate reports & Admin"]] : []),
          ].map(([a, b]) => (
            <Link key={a} to={a} style="shortcut-link">
              {b} →
            </Link>
          ))}
        </div>

        <hr />
        <h3>Blocked users</h3>
        {!blocks.data?.length ? (
          <p className="text-sm">No blocked users.</p>
        ) : (
          <div className="grid gap-2 mb-4">
            {blocks.data.map((b) => (
              <div key={b.id} className="line m-0">
                <span>{b.name}</span>
                <button
                  type="button"
                  className="ghost sm-btn"
                  onClick={() =>
                    act(
                      () => api(`/users/${b.id}/block`, undefined, "DELETE"),
                      "User unblocked",
                      "profile",
                    )
                  }
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}

        <button className="ghost mt-4" onClick={onLogout}>
          Sign out
        </button>
      </section>
    </div>
  );
}

export function PublicSellerPage({ id }: { id: string }) {
  const { me, act } = useMarket();
  const { data, error } = useData<PublicSeller>("/users/" + id);
  if (!data) return <State error={error} />;

  const { user: u, stats, listings, blocked } = data;
  return (
    <>
      <section className="panel mb-6">
        <div className="line m-0">
          <div className="flex items-center gap-4">
            <div className="avatar-lg">
              {u.avatar ? (
                <img src={base + "/avatars/" + u.avatar} alt={u.name} />
              ) : (
                u.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div>
              <small>PUBLIC SELLER PROFILE</small>
              <h1 className="m-0">{u.name}</h1>
              <p className="m-0">
                {u.city ? `${u.city}${u.state ? `, ${u.state}` : ""} · ` : ""}
                Member since {shortDate(u.created_at)}
              </p>
              <p className="m-0 text-sm">
                <strong>{stats.active_count}</strong> active ·{" "}
                <strong>{stats.sold_count}</strong> sold
              </p>
            </div>
          </div>

          {me && me.id !== u.id && (
            <div className="actions m-0">
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  act(
                    () =>
                      api(
                        `/users/${u.id}/block`,
                        blocked ? undefined : {},
                        blocked ? "DELETE" : "POST",
                      ),
                    blocked ? "User unblocked" : "User blocked",
                    "user/" + id,
                  )
                }
              >
                <ShieldBan size={16} />
                {blocked ? "Unblock user" : "Block user"}
              </button>
            </div>
          )}
        </div>
        {u.bio && <p className="mt-4 mb-0">{u.bio}</p>}

        {me && me.id !== u.id && (
          <details className="mt-4">
            <summary>
              <Flag size={14} className="inline" /> Report this user
            </summary>
            <form
              className="mt-3"
              onSubmit={(e) => {
                const reason = String(values(e).get("reason") || "");
                act(
                  () => api(`/users/${u.id}/report`, { reason }),
                  "User report submitted",
                  "user/" + id,
                );
              }}
            >
              <label>
                Reason
                <textarea name="reason" required minLength={5} maxLength={500} />
              </label>
              <button>Submit user report</button>
            </form>
          </details>
        )}
      </section>

      <h2>Listings by {u.name}</h2>
      {!listings.length ? (
        <State empty="No active listings from this seller." />
      ) : (
        <div className="cards">
          {listings.map((item) => (
            <Card key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}

export function BuyerHub({
  recentIds,
  recentSearches,
}: {
  recentIds: number[];
  recentSearches: string[];
}) {
  const { saved } = useMarket();
  const offers = useData<Offer[]>("/offers");
  const { data: recentItems } = useData<Item[]>(
    recentIds.length ? "/listings?scope=all" : "/listings?scope=all",
  );
  const [viewed, setViewed] = useState<Item[]>([]);

  useEffect(() => {
    if (!recentIds.length) return;
    let active = true;
    Promise.all(
      recentIds.slice(0, 8).map((id) =>
        api<Item>("/listings/" + id).catch(() => null),
      ),
    ).then((res) => {
      if (active) setViewed(res.filter((x): x is Item => Boolean(x)));
    });
    return () => {
      active = false;
    };
  }, [recentIds]);

  const myOffers = offers.data || [];
  const activeOffers = myOffers.filter((o) =>
    ["PENDING", "COUNTERED"].includes(o.status),
  );

  return (
    <>
      <h1>Buyer dashboard</h1>
      <section className="kpi-grid mb-6">
        <div className="panel kpi-card">
          <small>Saved items</small>
          <strong>{saved.length}</strong>
          <Link to="saved">View saved →</Link>
        </div>
        <div className="panel kpi-card">
          <small>Active offers</small>
          <strong>{activeOffers.length}</strong>
          <Link to="offers">Manage offers →</Link>
        </div>
        <div className="panel kpi-card">
          <small>Recently viewed</small>
          <strong>{viewed.length}</strong>
        </div>
      </section>

      {recentSearches.length > 0 && (
        <section className="panel mb-6">
          <small>RECENT SEARCHES</small>
          <div className="chips m-0 mt-2">
            {recentSearches.map((term) => (
              <Link
                key={term}
                to={"browse?q=" + encodeURIComponent(term)}
                style="btn ghost sm-btn"
              >
                {term}
              </Link>
            ))}
          </div>
        </section>
      )}

      <h2>Recently viewed</h2>
      {!viewed.length ? (
        <State
          empty={
            recentItems
              ? "Open any listing to see it here."
              : "Loading recently viewed…"
          }
        />
      ) : (
        <div className="cards">
          {viewed.map((item) => (
            <Card key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}

export function AdminConsole() {
  const { act } = useMarket();
  const [tab, setTab] = useState<
    "reports" | "users" | "listings" | "user-reports" | "analytics" | "audit"
  >("reports");
  const reports = useData<Report[]>("/reports");
  const userReports = useData<UserReport[]>("/admin/user-reports");
  const users = useData<AdminUser[]>("/admin/users");
  const listings = useData<AdminListing[]>("/admin/listings");
  const analytics = useData<AdminAnalytics>("/admin/analytics");
  const auditLogs = useData<AuditLog[]>("/admin/audit-logs");

  return (
    <>
      <h1>Moderate reports &amp; Admin console</h1>
      <div className="chips">
        {[
          ["reports", "Listing reports"],
          ["user-reports", "User reports"],
          ["users", "Users"],
          ["listings", "All listings"],
          ["analytics", "Analytics"],
          ["audit", "Audit log"],
        ].map(([k, label]) => (
          <button
            key={k}
            className={tab === k ? "" : "ghost"}
            onClick={() => setTab(k as typeof tab)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "reports" &&
        (reports.data?.length ? (
          reports.data.map((r) => (
            <section className="panel line" key={r.id}>
              <div>
                <Badge s={r.status || "OPEN"} />{" "}
                {r.listing_status !== "AVAILABLE" && (
                  <Badge s={r.listing_status} />
                )}
                <h3>
                  {r.hidden ? (
                    r.title
                  ) : (
                    <Link to={"item/" + r.listing}>{r.title}</Link>
                  )}
                </h3>
                <p className="m-0">{r.reason}</p>
                {r.reporter_name && (
                  <small>
                    Reported by {r.reporter_name} · Seller: {r.seller_name}
                  </small>
                )}
              </div>
              <div className="actions m-0">
                {r.hidden ? (
                  <Badge s={r.deleted_at ? "DELETED" : "HIDDEN"} />
                ) : (
                  <button
                    onClick={() => {
                      if (confirm("Hide listing and close pending offers?"))
                        act(
                          () => api("/listings/" + r.listing + "/hide", {}),
                          "Listing hidden",
                          "reports",
                        );
                    }}
                  >
                    Hide listing
                  </button>
                )}
                {r.status === "OPEN" && (
                  <button
                    className="ghost"
                    onClick={() =>
                      act(
                        () =>
                          api(`/admin/reports/${r.id}/resolve`, {
                            status: "DISMISSED",
                            note: "Reviewed by admin",
                          }),
                        "Report dismissed",
                        "reports",
                      )
                    }
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </section>
          ))
        ) : (
          <State
            error={reports.error}
            empty={reports.data ? "No reports." : undefined}
          />
        ))}

      {tab === "user-reports" &&
        (userReports.data?.length ? (
          userReports.data.map((ur) => (
            <section className="panel line" key={ur.id}>
              <div>
                <Badge s={ur.status} />{" "}
                {ur.suspended && <Badge s="HIDDEN" />}
                <h3>
                  <Link to={"user/" + ur.reported_user}>
                    {ur.reported_name}
                  </Link>
                </h3>
                <p className="m-0">{ur.reason}</p>
                <small>Reported by {ur.reporter_name}</small>
              </div>
              {ur.status === "OPEN" && (
                <div className="actions m-0">
                  {!ur.suspended && (
                    <button
                      onClick={() =>
                        act(
                          () =>
                            api(`/admin/users/${ur.reported_user}/suspend`, {
                              reason: ur.reason,
                            }),
                          "User suspended",
                          "reports",
                        )
                      }
                    >
                      Suspend user
                    </button>
                  )}
                  <button
                    className="ghost"
                    onClick={() =>
                      act(
                        () =>
                          api(`/admin/user-reports/${ur.id}/resolve`, {
                            status: "DISMISSED",
                            note: "Dismissed by admin",
                          }),
                        "User report dismissed",
                        "reports",
                      )
                    }
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </section>
          ))
        ) : (
          <State
            error={userReports.error}
            empty={userReports.data ? "No user reports." : undefined}
          />
        ))}

      {tab === "users" &&
        (users.data ? (
          <div className="panel table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Listings</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.data.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>
                      <Link to={"user/" + u.id}>{u.name}</Link>
                    </td>
                    <td>{u.email}</td>
                    <td>{u.listings_count}</td>
                    <td>
                      {u.admin
                        ? "Admin"
                        : u.suspended
                          ? "Suspended"
                          : "Active"}
                    </td>
                    <td>
                      {!u.admin &&
                        (u.suspended ? (
                          <button
                            className="ghost sm-btn"
                            onClick={() =>
                              act(
                                () => api(`/admin/users/${u.id}/unsuspend`, {}),
                                "Account restored",
                                "reports",
                              )
                            }
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            className="ghost sm-btn"
                            onClick={() => {
                              const reason = prompt(
                                "Suspension reason:",
                                "Policy violation",
                              );
                              if (reason !== null)
                                act(
                                  () =>
                                    api(`/admin/users/${u.id}/suspend`, {
                                      reason,
                                    }),
                                  "User suspended",
                                  "reports",
                                );
                            }}
                          >
                            Suspend
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <State error={users.error} />
        ))}

      {tab === "listings" &&
        (listings.data ? (
          <div className="panel table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title</th>
                  <th>Seller</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {listings.data.map((l) => (
                  <tr key={l.id}>
                    <td>{l.id}</td>
                    <td>
                      {l.hidden ? (
                        l.title
                      ) : (
                        <Link to={"item/" + l.id}>{l.title}</Link>
                      )}
                    </td>
                    <td>{l.owner}</td>
                    <td>{money(l.price)}</td>
                    <td>
                      {l.deleted_at
                        ? "DELETED"
                        : l.hidden
                          ? "HIDDEN"
                          : l.status}
                    </td>
                    <td>
                      {l.hidden && !l.deleted_at && (
                        <button
                          className="ghost sm-btn"
                          onClick={() =>
                            act(
                              () => api(`/admin/listings/${l.id}/unhide`, {}),
                              "Listing restored",
                              "reports",
                            )
                          }
                        >
                          Unhide
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <State error={listings.error} />
        ))}

      {tab === "analytics" &&
        (analytics.data ? (
          <>
            <section className="kpi-grid mb-6">
              {Object.entries(analytics.data.totals).map(([k, v]) => (
                <div key={k} className="panel kpi-card">
                  <small>{k.replaceAll("_", " ")}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </section>
            <section className="panel">
              <h3>
                <BarChart3 size={18} className="inline" /> Listings by category
              </h3>
              <div className="grid gap-2 mt-3">
                {analytics.data.by_category.map((c) => (
                  <div key={c.name} className="line m-0">
                    <span>{c.name}</span>
                    <strong>{c.count}</strong>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : (
          <State error={analytics.error} />
        ))}

      {tab === "audit" &&
        (auditLogs.data?.length ? (
          <div className="panel table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Admin</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.data.map((a) => (
                  <tr key={a.id}>
                    <td>{shortDate(a.created)}</td>
                    <td>{a.actor_name}</td>
                    <td>
                      <ShieldAlert size={13} className="inline" /> {a.action}
                    </td>
                    <td>
                      {a.target_type} #{a.target_id}
                    </td>
                    <td>{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <State
            error={auditLogs.error}
            empty={auditLogs.data ? "No audit logs yet." : undefined}
          />
        ))}
    </>
  );
}
