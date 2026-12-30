"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  FormEvent,
  ReactNode,
} from "react";
import {
  Recycle,
  Heart,
  Search,
  Plus,
  MessageCircle,
  UserRound,
  MapPin,
  SlidersHorizontal,
  ArrowRight,
  Headphones,
  Armchair,
  Bike,
  Lamp,
  Guitar,
  Watch,
  LayoutGrid,
  Car,
  WashingMachine,
  HandCoins,
  Flag,
} from "lucide-react";
import {
  api,
  base,
  useData,
  money,
  User,
  Item,
  Page,
  Chat,
  Message,
  Offer,
  Report,
  Category,
} from "./client";

const go = (path: string) => {
  location.hash = path;
};
const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return new FormData(e.currentTarget);
};
type Action = (
  job: () => Promise<unknown>,
  note?: string,
  target?: string,
) => void;
type Session = {
  me: User | null;
  saved: number[];
  cats: Category[];
  act: Action;
  refresh: () => void;
  save: (i: number) => void;
};
const Context = createContext<Session>(null!);
const useMarket = () => useContext(Context);
function State({ error, empty }: { error?: string; empty?: string }) {
  return (
    <div className="state" role={error ? "alert" : "status"}>
      {error || empty || "Loading…"}
    </div>
  );
}
function Link({
  to,
  children,
  style = "",
}: {
  to: string;
  children: ReactNode;
  style?: string;
}) {
  return (
    <a className={style} href={"#" + to}>
      {children}
    </a>
  );
}
export default function Market() {
  const [me, setMe] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [saved, setSaved] = useState<number[]>([]),
    [route, setRoute] = useState(""),
    [version, bump] = useState(0),
    [feedback, setFeedback] = useState({ text: "", bad: false });
  const cats = useData<Category[]>("/categories");
  const busy = useRef(false);
  const refresh = () => bump((x) => x + 1);
  useEffect(() => {
    function sync() {
      setRoute(location.hash.slice(1));
      window.scrollTo(0, 0);
    }
    sync();
    window.addEventListener("hashchange", sync);
    function expired() {
      setMe(null);
      setSaved([]);
      setFeedback({ text: "Session expired. Sign in again.", bad: true });
      go("login");
    }
    window.addEventListener("session-expired", expired);
    api<User | null>("/session")
      .then(async (u) => {
        if (!u) return;
        setMe(u);
        setSaved(await api<number[]>("/favourites"));
      })
      .catch(() => {})
      .finally(() => setReady(true));
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("session-expired", expired);
    };
  }, []);
  useEffect(() => {
    if (feedback.text) {
      const timer = setTimeout(
        () => setFeedback({ text: "", bad: false }),
        4500,
      );
      return () => clearTimeout(timer);
    }
  }, [feedback]);
  const act: Action = async (job, note = "", target) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await job();
      if (target !== undefined) {
        refresh();
        go(target);
      }
      setFeedback({ text: note, bad: false });
    } catch (e) {
      setFeedback({
        text: e instanceof Error ? e.message : "Please retry",
        bad: true,
      });
    } finally {
      busy.current = false;
    }
  };
  const save = (i: number) => {
    if (!me) return go("login");
    const has = saved.includes(i);
    act(
      async () => {
        await api("/favourites/" + i, undefined, has ? "DELETE" : "PUT");
        setSaved(has ? saved.filter((x) => x !== i) : [...saved, i]);
        if (route.startsWith("saved")) refresh();
      },
      has ? "Removed from favourites" : "Saved to favourites",
    );
  };
  const [path, query = ""] = route.split("?"),
    [screen, key] = path.split("/");
  const params = new URLSearchParams(query);
  const login = async (data: FormData) => {
    const u = await api<User>("/" + screen, Object.fromEntries(data));
    setMe(u);
    setSaved(await api<number[]>("/favourites"));
  };
  const logout = () =>
    act(
      async () => {
        await api("/logout", {});
        setMe(null);
        setSaved([]);
      },
      "Signed out",
      "",
    );
  let content: ReactNode;
  if (!ready || !cats.data) content = <State error={cats.error} />;
  else if (screen === "login" || screen === "register")
    content = (
      <section className="panel narrow">
        <h1>{screen === "login" ? "Welcome back" : "Join ReMarket"}</h1>
        <form
          onSubmit={(e) => {
            const data = values(e);
            act(() => login(data), "Signed in", "");
          }}
        >
          {screen === "register" && (
            <label>
              Full name
              <input name="name" required minLength={2} maxLength={60} />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={
                screen === "register" ? "new-password" : "current-password"
              }
              minLength={10}
              maxLength={128}
              placeholder="10 or more characters"
              required
            />
          </label>
          <button>{screen === "login" ? "Sign in" : "Register"}</button>
          {screen === "login" ? (
            <Link to="register">Create an account →</Link>
          ) : (
            <Link to="login">Already registered? Sign in</Link>
          )}
        </form>
      </section>
    );
  else if (
    ["", "browse", "saved", "mine"].includes(screen) &&
    (!["saved", "mine"].includes(screen) || me)
  )
    content = <Catalog screen={screen} params={params} />;
  else if (screen === "item") content = <Details id={key} />;
  else if (!me)
    content = (
      <section className="panel narrow">
        <h2>Sign in to continue</h2>
        <Link style="btn" to="login">
          Sign in
        </Link>{" "}
        <Link to="register">Register</Link>
      </section>
    );
  else if (screen === "new") content = <Editor />;
  else if (screen === "edit") content = <Details id={key} edit />;
  else if (screen === "offers" || screen === "seller")
    content = <Offers seller={screen === "seller"} />;
  else if (screen === "inbox") content = <Inbox id={Number(key)} />;
  else if (screen === "reports" && me.admin) content = <Reports />;
  else if (screen === "profile")
    content = (
      <section className="panel narrow">
        <small>YOUR PROFILE</small>
        <h1>{me.name}</h1>
        <p>{me.email}</p>
        <div className="grid gap-4 my-6">
          {[
            ["seller", "Seller dashboard"],
            ["mine", "My listings"],
            ["offers", "My offers"],
            ["saved", "Favourites"],
            ["inbox", "Messages"],
            ...(me.admin ? [["reports", "Moderate reports"]] : []),
          ].map(([a, b]) => (
            <Link key={a} to={a}>
              {b} →
            </Link>
          ))}
        </div>
        <button className="ghost" onClick={logout}>
          Sign out
        </button>
      </section>
    );
  else content = <State error="Page unavailable" />;
  return (
    <Context.Provider
      value={{ me, saved, cats: cats.data || [], act, save, refresh }}
    >
      <header>
        <div className="wrap bar">
          <Link to="" style="logo">
            <Recycle size={31} strokeWidth={2.6} />
            ReMarket
          </Link>
          <form
            className="search"
            key={screen + ":" + (params.get("q") || "")}
            onSubmit={(e) => {
              const f = values(e);
              const next = new URLSearchParams(
                screen === "browse" ? query : "",
              );
              next.delete("page");
              next.set("q", String(f.get("q")));
              go("browse?" + next);
            }}
          >
            <Search />
            <input
              name="q"
              placeholder="Search for anything"
              aria-label="Search listings"
              maxLength={100}
              defaultValue={params.get("q") || ""}
            />
            <button aria-label="Search">
              <ArrowRight />
            </button>
          </form>
          <nav>
            <Link to="saved">
              <Heart />
              Saved
            </Link>
            <Link to="inbox">
              <MessageCircle />
              Inbox
            </Link>
            <Link to="offers">
              <HandCoins />
              Offers
            </Link>
            <Link to={me ? "profile" : "login"}>
              <UserRound />
              {me ? "Profile" : "Sign in"}
            </Link>
          </nav>
          <Link to="new" style="btn">
            <Plus />
            Sell
          </Link>
        </div>
      </header>
      {feedback.text && (
        <div
          role={feedback.bad ? "alert" : "status"}
          className={"toast " + (feedback.bad ? "bad" : "")}
        >
          {feedback.text}
        </div>
      )}
      <main className="wrap" key={route + ":" + version}>
        {content}
      </main>
    </Context.Provider>
  );
}
const icons = [
  LayoutGrid,
  Headphones,
  Armchair,
  Bike,
  Lamp,
  Guitar,
  Watch,
  Car,
  WashingMachine,
];
function Catalog({
  screen,
  params,
}: {
  screen: string;
  params: URLSearchParams;
}) {
  const { cats } = useMarket();
  const scope = ["mine", "saved"].includes(screen) ? screen : "all";
  params.set("scope", scope);
  const { data, error } = useData<Page>("/listings?" + params);
  const [filter, set] = useState(
    ["low", "high", "city"].some((k) => params.has(k)),
  );
  const page = Number(params.get("page") || 1);
  function change(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    go((screen || "browse") + "?" + next);
  }
  const q = params.get("q");
  return (
    <>
      {!screen && (
        <section className="hero">
          <div>
            <small>THE LOCAL MARKETPLACE</small>
            <h1>
              Good finds.
              <br />
              Second lives.
            </h1>
            <p>Buy and sell pre-loved things in your city.</p>
            <Link style="btn" to="browse">
              Explore listings <ArrowRight />
            </Link>
          </div>
          <Landscape />
        </section>
      )}
      <div className="chips">
        {[{ id: 0, name: "All items" }, ...cats].map(({ id, name }) => {
          const Icon = icons[id] || LayoutGrid;
          return (
            <button
              key={id}
              className={Number(params.get("category")) === id ? "" : "ghost"}
              onClick={() => change({ category: id ? String(id) : "" })}
            >
              <Icon />
              {name}
            </button>
          );
        })}
      </div>
      <div className="line">
        <h2>
          {screen === "mine"
            ? "My listings"
            : screen === "saved"
              ? "Favourites"
              : q
                ? "Results for “" + q + "”"
                : screen
                  ? "Browse listings"
                  : "Fresh finds"}
        </h2>
        <button
          className="ghost"
          aria-expanded={filter}
          onClick={() => set(!filter)}
        >
          <SlidersHorizontal />
          Filters
        </button>
      </div>
      {filter && (
        <form
          className="filters panel"
          onSubmit={(e) =>
            change(Object.fromEntries(values(e)) as Record<string, string>)
          }
        >
          {[
            ["city", "City"],
            ["low", "Min ₹"],
            ["high", "Max ₹"],
          ].map(([k, n]) => (
            <label key={k}>
              {n}
              <input
                name={k}
                type={k === "city" ? "text" : "number"}
                min="0"
                defaultValue={params.get(k) || ""}
              />
            </label>
          ))}
          <button>Apply</button>
          <Link to={screen || "browse"}>Clear</Link>
        </form>
      )}
      {!data ? (
        <State error={error} />
      ) : !data.items.length ? (
        <State empty="No items here yet. Try a different search or category." />
      ) : (
        <div className="cards">
          {data.items.map((item) => (
            <Card item={item} key={item.id} />
          ))}
        </div>
      )}
      <div className="pager">
        {page > 1 && (
          <button onClick={() => change({ page: String(page - 1) })}>
            Previous
          </button>
        )}
        {data && <span>Page {page}</span>}
        {data?.more && (
          <button onClick={() => change({ page: String(page + 1) })}>
            Next <ArrowRight />
          </button>
        )}
      </div>
    </>
  );
}
function Landscape() {
  return (
    <svg aria-hidden="true" viewBox="0 0 510 270" className="scene">
      <circle cx="344" cy="107" r="84" fill="#ffce75" />
      <path fill="#acd4b7" d="M0 270Q110 88 250 161T530 70V270" />
      <path fill="#6ca889" d="M60 270Q200 150 339 197T530 126V270" />
      <path fill="#33785e" d="M90 270Q280 202 520 226V270" />
      <ellipse cx="275" cy="238" rx="168" ry="9" fill="#205b4c" />
      <g
        stroke="#153e34"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {[164, 380].map((x) => (
          <circle
            key={x}
            cx={x}
            cy="177"
            r="58"
            fill="#faffec"
            fillOpacity=".62"
          />
        ))}
        <path
          stroke="#d66c36"
          strokeWidth="9"
          d="M164 177L228 111H333L260 180H164M260 180L218 87M380 177L324 91"
        />
        <path d="M202 84H236M328 95L318 69H353Q376 84 354 92M272 196L248 164M266 196H280" />
        <circle cx="260" cy="180" r="14" />
        <path fill="#c79556" strokeWidth="3" d="M348 100H410L402 134H365Z" />
        <path stroke="#276a45" d="M375 99l-6-34m13 34 15-46m-8 44 24-24" />
      </g>
      <g fill="#fff9e4">
        <circle cx="368" cy="64" r="9" />
        <circle cx="397" cy="54" r="11" />
        <circle cx="413" cy="73" r="8" />
      </g>
    </svg>
  );
}
function Save({ id }: { id: number }) {
  const { save, saved } = useMarket();
  return (
    <button
      className="like"
      aria-label={
        saved.includes(id) ? "Remove from favourites" : "Save to favourites"
      }
      onClick={() => save(id)}
    >
      <Heart fill={saved.includes(id) ? "currentColor" : "none"} />
    </button>
  );
}
function Badge({ s }: { s: string }) {
  return <span className={"badge " + s}>{s}</span>;
}
function Card({ item: x }: { item: Item }) {
  return (
    <article className="card">
      <Link to={"item/" + x.id}>
        <div className={x.synthetic ? "shot sample" : "shot"}>
          <img src={base + "/images/" + x.photos[0]} alt={x.title} />
          {x.status !== "AVAILABLE" && <Badge s={x.status} />}
        </div>
        <div className="caption">
          <b>{money(x.price)}</b>
          {x.demo_key && (
            <span className="demo-tag">
              Demo{x.synthetic ? " · AI photos" : ""}
            </span>
          )}
          <h3>{x.title}</h3>
          <p>
            <MapPin size={14} />
            {x.city} · {x.condition}
          </p>
        </div>
      </Link>
      <Save id={x.id} />
    </article>
  );
}

function Details({ id, edit = false }: { id: string; edit?: boolean }) {
  const { data: x, error } = useData<Item>("/listings/" + id);
  const [index, pick] = useState(0);
  const { me, act } = useMarket();
  if (!x) return <State error={error} />;
  if (edit)
    return x.seller === me?.id && x.status === "AVAILABLE" ? (
      <Editor item={x} />
    ) : (
      <State error="Only the seller can edit an available item." />
    );
  const path = "/listings/" + id;
  return (
    <>
      <Link to="browse">← Browse listings</Link>
      <div className="detail">
        <section>
          <div className="large">
            <img
              alt={
                x.title +
                (x.synthetic
                  ? index === 0
                    ? " — demo overview"
                    : " — demo detail"
                  : "")
              }
              src={base + "/images/" + x.photos[index]}
            />
            <Save id={x.id} />
          </div>
          <div className="thumbs">
            {x.photos.length > 1 &&
              x.photos.map((p, j) => (
                <button
                  key={p}
                  onClick={() => pick(j)}
                  aria-label={"Photo " + (j + 1)}
                >
                  <img src={base + "/images/" + p} alt="" />
                </button>
              ))}
          </div>
        </section>
        <section className="panel">
          <Badge s={x.status} />
          {x.demo_key && (
            <div className="demo-info">
              Demo listing
              {x.synthetic ? " · AI-generated photos, not seller uploads." : ""}
            </div>
          )}
          <h1>{x.title}</h1>
          <h2>{money(x.price)}</h2>
          <p>
            {x.kind} · {x.condition} · {x.city}
          </p>
          <p className="whitespace-pre-wrap">{x.description}</p>
          <hr />
          <strong>Seller · {x.owner}</strong>
          {!me ? (
            <Link to="login" style="btn mt-5">
              Sign in to contact seller
            </Link>
          ) : me.id === x.seller ? (
            <div className="actions">
              {x.status === "AVAILABLE" && (
                <Link to={"edit/" + id} style="btn ghost">
                  Edit listing
                </Link>
              )}
              <Link to="seller">Review offers</Link>
              {x.status !== "RESERVED" && (
                <button
                  className="ghost"
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this listing and close pending offers? Private history will be retained. This cannot be undone.",
                      )
                    )
                      act(
                        () => api(path, undefined, "DELETE"),
                        "Listing deleted",
                        "mine",
                      );
                  }}
                >
                  Delete listing
                </button>
              )}
              {x.status !== "SOLD" && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Mark sold and close pending offers? This cannot be undone.",
                      )
                    )
                      act(
                        () => api(path + "/sold", {}),
                        "Marked sold",
                        "item/" + id,
                      );
                  }}
                >
                  Mark sold
                </button>
              )}
            </div>
          ) : (
            <>
              {x.status === "AVAILABLE" && (
                <form
                  className="mt-5"
                  onSubmit={(e) => {
                    const amount = Number(values(e).get("amount"));
                    act(
                      () => api(path + "/offers", { amount }),
                      "Offer sent",
                      "offers",
                    );
                  }}
                >
                  <label>
                    Offer amount (₹)
                    <input
                      type="number"
                      required
                      min="1"
                      max="999999999"
                      placeholder="Your price"
                      name="amount"
                    />
                  </label>
                  <button>Make offer</button>
                </form>
              )}
              <button
                className="ghost mt-3 w-full"
                onClick={() =>
                  act(async () => {
                    const t = await api<{ id: number }>(path + "/chat", {});
                    go("inbox/" + t.id);
                  })
                }
              >
                <MessageCircle />
                Message seller
              </button>
              <details className="mt-6">
                <summary>
                  <Flag size={15} className="inline" /> Report listing
                </summary>
                <form
                  className="mt-3"
                  onSubmit={(e) => {
                    const reason = values(e).get("reason");
                    act(
                      () => api(path + "/report", { reason }),
                      "Report submitted",
                      "item/" + id,
                    );
                  }}
                >
                  <label>
                    Reason
                    <textarea
                      required
                      minLength={5}
                      maxLength={500}
                      name="reason"
                    />
                  </label>
                  <button>Submit report</button>
                </form>
              </details>
            </>
          )}
        </section>
      </div>
    </>
  );
}
function Editor({ item: x }: { item?: Item }) {
  const { cats, act } = useMarket();
  const [previews, set] = useState<string[]>([]);
  useEffect(
    () => () => previews.forEach((p) => URL.revokeObjectURL(p)),
    [previews],
  );
  return (
    <section className="panel narrow">
      <h1>{x ? "Edit listing" : "Sell an item"}</h1>
      <form
        onSubmit={(e) => {
          const f = values(e),
            payload = new FormData();
          for (const photo of f.getAll("photos"))
            if (photo instanceof File && photo.size)
              payload.append("photos", photo);
          f.delete("photos");
          payload.append(
            "data",
            JSON.stringify({
              ...Object.fromEntries(f),
              category: Number(f.get("category")),
              price: Number(f.get("price")),
            }),
          );
          act(async () => {
            const res = await api<{ id: number }>(
              x ? "/listings/" + x.id : "/listings",
              payload,
              x ? "PUT" : "POST",
            );
            go("item/" + res.id);
          }, "Listing saved");
        }}
      >
        <label>
          Title
          <input
            name="title"
            required
            minLength={3}
            maxLength={100}
            defaultValue={x?.title}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            required
            minLength={5}
            maxLength={2000}
            defaultValue={x?.description}
          />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label>
            Category
            <select name="category" defaultValue={x?.category}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Condition
            <select name="condition" defaultValue={x?.condition}>
              {["Like new", "Good", "Fair", "Poor"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          City
          <input
            name="city"
            required
            minLength={2}
            maxLength={60}
            defaultValue={x?.city}
          />
        </label>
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
          {x ? "Replace photos (optional)" : "Photos"}
          <input
            type="file"
            name="photos"
            accept="image/png,image/jpeg,image/webp"
            multiple
            required={!x}
            onChange={(e) =>
              set(
                Array.from(e.target.files || [])
                  .slice(0, 4)
                  .map((f) => URL.createObjectURL(f)),
              )
            }
          />
        </label>
        <span>Up to 4 still images · 5 MB each · 15 MB total</span>
        <div className="thumbs">
          {(previews.length
            ? previews
            : x?.photos.map((p) => base + "/images/" + p)
          )?.map((p) => (
            <img key={p} alt="Preview" src={p} />
          ))}
        </div>
        <button>{x ? "Save changes" : "Publish listing"}</button>
      </form>
    </section>
  );
}
function Offers({ seller }: { seller: boolean }) {
  const { me, act } = useMarket();
  const { data, error } = useData<Offer[]>("/offers");
  const [incoming, set] = useState(seller);
  const list = data?.filter((o) => (o.seller === me!.id) === incoming);
  return (
    <>
      <h1>{seller ? "Seller dashboard" : "My offers"}</h1>
      <div className="actions">
        <Link style="btn ghost" to="mine">
          My listings
        </Link>
        <Link to="new">+ Sell an item</Link>
      </div>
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
        list.map((o) => (
          <section key={o.id} className="panel line">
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
              {incoming ? o.bidder : "Your offer"} ·{" "}
              <strong>{money(o.amount)}</strong>
            </div>
            {incoming && o.status === "PENDING" && !o.hidden && (
              <div className="actions">
                {["Accept", "Reject"].map((d) => (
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
                            api("/offers/" + o.id + "/" + d.toLowerCase(), {}),
                          "Decision saved",
                          "seller",
                        );
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </section>
        ))
      ) : (
        <State error={error} empty={data ? "No offers here yet." : undefined} />
      )}
    </>
  );
}
function Inbox({ id }: { id: number }) {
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
                <strong>
                  {t.name} · {t.title}
                </strong>
                <p className="truncate">
                  {(t === current && preview) || t.last || "New conversation"}
                </p>
              </Link>
            ))}
          </aside>
          {current ? (
            <Thread chat={current} onPreview={setPreview} />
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
  const { me, act } = useMarket();
  const [messages, set] = useState<Message[]>([]),
    [status, change] = useState("Connecting…");
  const log = useRef<HTMLDivElement>(null);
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
      socket.onopen = () => change("Live");
      socket.onmessage = (e) => {
        const msg: Message = JSON.parse(e.data);
        if (msg.id > last) {
          last = msg.id;
          onPreview(msg.body);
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
  }, [chat.id, me?.id, onPreview]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  return (
    <section className="panel">
      <h3>{chat.title}</h3>
      {chat.listing_status !== "AVAILABLE" && <Badge s={chat.listing_status} />}
      <small>
        {chat.name} · {status}
      </small>
      <div className="log" ref={log} role="log">
        {messages.map((m) => (
          <div key={m.id} className={m.sender === me!.id ? "sent" : "received"}>
            {m.body}
            <time>
              {new Date(m.created).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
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
function Reports() {
  const { data, error } = useData<Report[]>("/reports");
  const { act } = useMarket();
  return (
    <>
      <h1>Moderate reports</h1>
      {data?.length ? (
        data.map((r) => (
          <section className="panel line" key={r.id}>
            <div>
              <h3>
                {r.hidden ? (
                  r.title
                ) : (
                  <Link to={"item/" + r.listing}>{r.title}</Link>
                )}
              </h3>
              {r.listing_status !== "AVAILABLE" && (
                <Badge s={r.listing_status} />
              )}
              <p>{r.reason}</p>
            </div>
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
          </section>
        ))
      ) : (
        <State error={error} empty={data ? "No reports." : undefined} />
      )}
    </>
  );
}
