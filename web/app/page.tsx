"use client";
import { useState, useEffect, useRef, FormEvent, ReactNode } from "react";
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
  Share2,
  ShieldCheck,
  ZoomIn,
  Clock,
  AlertTriangle,
} from "lucide-react";
import {
  api,
  base,
  useData,
  money,
  shortDate,
  User,
  Item,
  Page,
  Category,
  SuggestItem,
  POPULAR_CITIES,
  SUBCATEGORIES,
} from "./client";
import {
  MarketContext,
  useMarket,
  go,
  Action,
  State,
  SkeletonGrid,
  Link,
  Badge,
  Save,
  Card,
  CompareBar,
  Lightbox,
  NotificationBell,
} from "./components";
import {
  Editor,
  Offers,
  Inbox,
  ProfilePage,
  PublicSellerPage,
  BuyerHub,
  AdminConsole,
} from "./dashboards";

const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return new FormData(e.currentTarget);
};

export default function Market() {
  const [me, setMe] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<number[]>([]);
  const [compare, setCompare] = useState<Item[]>([]);
  const [unreadChats, setUnreadChats] = useState(0);
  const [route, setRoute] = useState("");
  const [version, bump] = useState(0);
  const [feedback, setFeedback] = useState({ text: "", bad: false });
  const [recentIds, setRecentIds] = useState<number[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [suggests, setSuggests] = useState<SuggestItem[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);

  const cats = useData<Category[]>("/categories");
  const busy = useRef(false);
  const refresh = () => bump((x) => x + 1);

  const refreshCounts = () => {
    api<{ unread: number }>("/chats/unread")
      .then((r) => setUnreadChats(r.unread))
      .catch(() => {});
  };

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setRecentIds(
          JSON.parse(localStorage.getItem("remarket_recent_items") || "[]"),
        );
        setRecentSearches(
          JSON.parse(
            localStorage.getItem("remarket_recent_searches") || "[]",
          ),
        );
      } catch {}
    });
  }, []);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 6);
      try {
        localStorage.setItem("remarket_recent_searches", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const recordView = (id: number) => {
    setRecentIds((prev) => {
      if (prev[0] === id) return prev;
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
      try {
        localStorage.setItem("remarket_recent_items", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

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
      setUnreadChats(0);
      setFeedback({ text: "Session expired. Sign in again.", bad: true });
      go("login");
    }
    window.addEventListener("session-expired", expired);
    api<User | null>("/session")
      .then(async (u) => {
        if (!u) return;
        setMe(u);
        setSaved(await api<number[]>("/favourites"));
        refreshCounts();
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

  const toggleCompare = (x: Item) => {
    setCompare((prev) => {
      if (prev.some((c) => c.id === x.id))
        return prev.filter((c) => c.id !== x.id);
      if (prev.length >= 3) {
        setFeedback({
          text: "Compare up to 3 items at a time",
          bad: true,
        });
        return prev;
      }
      return [...prev, x];
    });
  };

  const [path, query = ""] = route.split("?"),
    [screen, key] = path.split("/");
  const params = new URLSearchParams(query);

  const login = async (data: FormData) => {
    const u = await api<User>("/" + screen, Object.fromEntries(data));
    setMe(u);
    setSaved(await api<number[]>("/favourites"));
    refreshCounts();
  };

  const logout = () =>
    act(
      async () => {
        await api("/logout", {});
        setMe(null);
        setSaved([]);
        setUnreadChats(0);
      },
      "Signed out",
      "",
    );

  let content: ReactNode;
  if (!ready || !cats.data) content = <SkeletonGrid />;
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
            <div className="line m-0">
              <Link to="register">Create an account →</Link>
              <Link to="forgot-password">Forgot password?</Link>
            </div>
          ) : (
            <Link to="login">Already registered? Sign in</Link>
          )}
        </form>
      </section>
    );
  else if (screen === "forgot-password")
    content = (
      <section className="panel narrow">
        <h1>Reset password</h1>
        <p>Enter your account email to receive a single-use reset link.</p>
        <form
          onSubmit={(e) => {
            const data = values(e);
            act(
              () =>
                api("/forgot-password", {
                  email: String(data.get("email") || ""),
                }),
              "If an account exists, a reset link has been sent.",
              "login",
            );
          }}
        >
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <button>Send reset link</button>
          <Link to="login">Back to sign in</Link>
        </form>
      </section>
    );
  else if (screen === "reset-password")
    content = (
      <section className="panel narrow">
        <h1>Choose a new password</h1>
        <form
          onSubmit={(e) => {
            const data = values(e);
            act(
              () =>
                api("/reset-password", {
                  token: params.get("token") || String(data.get("token") || ""),
                  password: String(data.get("password") || ""),
                }),
              "Password updated. Sign in with your new password.",
              "login",
            );
          }}
        >
          {!params.get("token") && (
            <label>
              Reset token
              <input name="token" required />
            </label>
          )}
          <label>
            New password
            <input
              name="password"
              type="password"
              minLength={10}
              maxLength={128}
              required
            />
          </label>
          <button>Update password</button>
        </form>
      </section>
    );
  else if (screen === "verify-email")
    content = (
      <section className="panel narrow">
        <h1>Verify email</h1>
        <p>Confirm your email address using the verification token.</p>
        <button
          onClick={() =>
            act(
              () =>
                api("/verify-email", {
                  token: params.get("token") || "",
                }),
              "Email verified",
              me ? "profile" : "login",
            )
          }
        >
          Confirm verification
        </button>
      </section>
    );
  else if (
    ["", "browse", "saved", "mine"].includes(screen) &&
    (!["saved", "mine"].includes(screen) || me)
  )
    content = <Catalog screen={screen} params={params} />;
  else if (screen === "item")
    content = <Details id={key} onView={recordView} />;
  else if (screen === "user") content = <PublicSellerPage id={key} />;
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
  else if (screen === "buyer")
    content = (
      <BuyerHub recentIds={recentIds} recentSearches={recentSearches} />
    );
  else if (screen === "inbox") content = <Inbox id={Number(key)} />;
  else if ((screen === "reports" || screen === "admin") && me.admin)
    content = <AdminConsole />;
  else if (screen === "profile") content = <ProfilePage onLogout={logout} />;
  else content = <State error="Page unavailable" />;

  return (
    <MarketContext.Provider
      value={{
        me,
        setMe,
        saved,
        cats: cats.data || [],
        compare,
        toggleCompare,
        clearCompare: () => setCompare([]),
        act,
        save,
        refresh,
        unreadChats,
        refreshCounts,
      }}
    >
      <header>
        <div className="wrap bar">
          <Link to="" style="logo">
            <Recycle size={31} strokeWidth={2.6} />
            ReMarket
          </Link>

          <div className="city-picker">
            <MapPin size={16} />
            <select
              aria-label="Browse location"
              value={params.get("city") || ""}
              onChange={(e) => {
                const next = new URLSearchParams(
                  screen === "browse" ? query : "",
                );
                next.delete("page");
                if (e.target.value) next.set("city", e.target.value);
                else next.delete("city");
                go("browse?" + next);
              }}
            >
              <option value="">All India</option>
              {POPULAR_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="search-wrap">
            <form
              className="search"
              key={screen + ":" + (params.get("q") || "")}
              onSubmit={(e) => {
                const f = values(e);
                const term = String(f.get("q") || "");
                recordSearch(term);
                setSuggests([]);
                setSearchFocused(false);
                const next = new URLSearchParams(
                  screen === "browse" ? query : "",
                );
                next.delete("page");
                next.set("q", term);
                go("browse?" + next);
              }}
            >
              <Search />
              <input
                name="q"
                placeholder="Search for anything"
                aria-label="Search listings"
                maxLength={100}
                autoComplete="off"
                defaultValue={params.get("q") || ""}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (val.length < 2) {
                    setSuggests([]);
                    return;
                  }
                  api<SuggestItem[]>(
                    "/listings/suggest?q=" + encodeURIComponent(val),
                  )
                    .then(setSuggests)
                    .catch(() => {});
                }}
              />
              <button aria-label="Search">
                <ArrowRight />
              </button>
            </form>
            {searchFocused &&
              (suggests.length > 0 || recentSearches.length > 0) && (
                <div className="suggest-menu panel">
                  {suggests.length > 0 ? (
                    suggests.map((s, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="suggest-item"
                        onMouseDown={() => {
                          if (s.kind === "item" && s.id) {
                            go("item/" + s.id);
                          } else {
                            go("browse?city=" + encodeURIComponent(s.label));
                          }
                          setSuggests([]);
                        }}
                      >
                        <span>{s.label}</span>
                        <small>{s.kind === "city" ? "CITY" : "ITEM"}</small>
                      </button>
                    ))
                  ) : (
                    <>
                      <small className="px-2">RECENT SEARCHES</small>
                      {recentSearches.map((term) => (
                        <button
                          key={term}
                          type="button"
                          className="suggest-item"
                          onMouseDown={() =>
                            go("browse?q=" + encodeURIComponent(term))
                          }
                        >
                          <span>
                            <Clock size={13} className="inline mr-1" />
                            {term}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
          </div>

          <nav>
            <Link to="saved">
              <Heart />
              Saved
            </Link>
            <Link to="inbox">
              <span className="nav-icon-wrap">
                <MessageCircle />
                {unreadChats > 0 && (
                  <span className="pill-count">{unreadChats}</span>
                )}
              </span>
              <span>Inbox</span>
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

          <NotificationBell />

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
      <CompareBar />
    </MarketContext.Provider>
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
  const { cats, act } = useMarket();
  const scope = ["mine", "saved"].includes(screen) ? screen : "all";
  params.set("scope", scope);
  const { data, error } = useData<Page>("/listings?" + params);
  const [filter, set] = useState(
    ["low", "high", "city", "condition", "sort", "negotiable", "state"].some(
      (k) => params.has(k),
    ),
  );
  const page = Number(params.get("page") || 1);
  const selectedCatId = Number(params.get("category") || 0);
  const selectedCatName = cats.find((c) => c.id === selectedCatId)?.name || "";
  const subcats = SUBCATEGORIES[selectedCatName] || [];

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
  const mineStatus = params.get("status") || "";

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
            <div className="actions m-0">
              <Link style="btn" to="browse">
                Explore listings <ArrowRight />
              </Link>
              <Link style="btn ghost" to="new">
                Post free ad
              </Link>
            </div>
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
              onClick={() =>
                change({ category: id ? String(id) : "", subcategory: "" })
              }
            >
              <Icon />
              {name}
            </button>
          );
        })}
      </div>

      {subcats.length > 0 && (
        <div className="chips subchips">
          <button
            className={!params.get("subcategory") ? "sm-btn" : "ghost sm-btn"}
            onClick={() => change({ subcategory: "" })}
          >
            All {selectedCatName}
          </button>
          {subcats.map((s) => (
            <button
              key={s}
              className={
                params.get("subcategory") === s ? "sm-btn" : "ghost sm-btn"
              }
              onClick={() => change({ subcategory: s })}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {screen === "mine" && (
        <div className="chips">
          {[
            ["", "All"],
            ["AVAILABLE", "Active"],
            ["DRAFT", "Drafts"],
            ["RESERVED", "Reserved"],
            ["SOLD", "Sold"],
            ["INACTIVE", "Inactive"],
          ].map(([st, label]) => (
            <button
              key={st}
              className={mineStatus === st ? "sm-btn" : "ghost sm-btn"}
              onClick={() => change({ status: st })}
            >
              {label}
            </button>
          ))}
        </div>
      )}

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
        <div className="actions m-0">
          <button
            type="button"
            className={params.has("lat") ? "sm-btn" : "ghost sm-btn"}
            onClick={() => {
              if (!navigator.geolocation) {
                act(
                  async () => {
                    throw new Error("Geolocation unavailable; choose a city.");
                  },
                  "",
                );
                return;
              }
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  change({
                    lat: pos.coords.latitude.toFixed(4),
                    lon: pos.coords.longitude.toFixed(4),
                    radius_km: params.get("radius_km") || "50",
                    sort: "distance",
                  });
                },
                () => {
                  act(
                    async () => {
                      throw new Error(
                        "Location permission denied; select a city manually.",
                      );
                    },
                    "",
                  );
                },
              );
            }}
          >
            <MapPin size={15} />
            {params.has("lat") ? "Nearby active" : "Use my location"}
          </button>
          <select
            aria-label="Sort listings"
            className="sort-select"
            value={params.get("sort") || "newest"}
            onChange={(e) => change({ sort: e.target.value })}
          >
            <option value="newest">Newest first</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            {params.has("lat") && (
              <option value="distance">Distance: Nearest</option>
            )}
          </select>
          <button
            className="ghost"
            aria-expanded={filter}
            onClick={() => set(!filter)}
          >
            <SlidersHorizontal />
            Filters
          </button>
        </div>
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
          <label>
            Condition
            <select name="condition" defaultValue={params.get("condition") || ""}>
              <option value="">Any</option>
              {["Like new", "Good", "Fair", "Poor"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Negotiable
            <select
              name="negotiable"
              defaultValue={params.get("negotiable") || ""}
            >
              <option value="">Any</option>
              <option value="true">Negotiable only</option>
              <option value="false">Fixed price</option>
            </select>
          </label>
          <button>Apply</button>
          <Link to={screen || "browse"}>Clear</Link>
        </form>
      )}

      {!data ? (
        error ? (
          <State error={error} />
        ) : (
          <SkeletonGrid />
        )
      ) : !data.items.length ? (
        <State empty="No items here yet. Try a different search or category." />
      ) : (
        <div className="cards">
          {data.items.map((item) => (
            <div key={item.id} className="card-wrap">
              <Card item={item} showCompare={screen !== "saved"} />
              {screen === "mine" && (
                <div className="mine-actions">
                  {item.status === "DRAFT" && (
                    <button
                      type="button"
                      className="sm-btn"
                      onClick={() =>
                        act(
                          () =>
                            api(`/listings/${item.id}/status`, {
                              action: "publish",
                            }),
                          "Listing published",
                          "mine",
                        )
                      }
                    >
                      Publish
                    </button>
                  )}
                  {item.status === "AVAILABLE" && (
                    <button
                      type="button"
                      className="ghost sm-btn"
                      onClick={() =>
                        act(
                          () =>
                            api(`/listings/${item.id}/status`, {
                              action: "deactivate",
                            }),
                          "Listing deactivated",
                          "mine",
                        )
                      }
                    >
                      Deactivate
                    </button>
                  )}
                  {(item.status === "INACTIVE" ||
                    item.status === "EXPIRED") && (
                    <button
                      type="button"
                      className="sm-btn"
                      onClick={() =>
                        act(
                          () =>
                            api(`/listings/${item.id}/status`, {
                              action: "activate",
                            }),
                          "Listing activated",
                          "mine",
                        )
                      }
                    >
                      Activate
                    </button>
                  )}
                  {item.status === "SOLD" && (
                    <button
                      type="button"
                      className="ghost sm-btn"
                      onClick={() =>
                        act(
                          () =>
                            api(`/listings/${item.id}/status`, {
                              action: "relist",
                            }),
                          "Listing relisted",
                          "mine",
                        )
                      }
                    >
                      Relist
                    </button>
                  )}
                </div>
              )}
            </div>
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

function Details({
  id,
  edit = false,
  onView,
}: {
  id: string;
  edit?: boolean;
  onView?: (id: number) => void;
}) {
  const { data: x, error } = useData<Item>("/listings/" + id);
  const related = useData<Item[]>("/listings/" + id + "/related");
  const [index, pick] = useState(0);
  const [zoom, setZoom] = useState(false);
  const { me, act } = useMarket();

  const onViewRef = useRef(onView);
  useEffect(() => {
    onViewRef.current = onView;
  });

  useEffect(() => {
    if (x && onViewRef.current) onViewRef.current(x.id);
  }, [x]);

  if (!x) return <State error={error} />;
  if (edit)
    return x.seller === me?.id &&
      !["RESERVED", "SOLD"].includes(x.status) ? (
      <Editor item={x} />
    ) : (
      <State error="Only the seller can edit an available item." />
    );

  const path = "/listings/" + id;
  const specEntries = x.specs ? Object.entries(x.specs) : [];

  const shareListing = () => {
    const url = location.href;
    if (navigator.share) {
      navigator.share({ title: x.title, url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      act(async () => {}, "Listing link copied");
    }
  };

  return (
    <>
      <Link to="browse">← Browse listings</Link>
      <div className="detail">
        <section>
          <div className="large">
            {x.photos[index] ? (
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
                onClick={() => setZoom(true)}
                style={{ cursor: "zoom-in" }}
              />
            ) : (
              <div className="no-photo">No photo</div>
            )}
            <Save id={x.id} />
            {x.photos[index] && (
              <button
                type="button"
                className="ghost zoom-btn"
                aria-label="Zoom photo"
                onClick={() => setZoom(true)}
              >
                <ZoomIn size={16} />
              </button>
            )}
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

          {specEntries.length > 0 && (
            <div className="panel mt-5">
              <small>SPECIFICATIONS</small>
              <div className="specs-grid mt-3">
                {specEntries.map(([k, v]) => (
                  <div key={k} className="spec-row">
                    <span>{k}</span>
                    <strong>{String(v)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="panel mt-5 safety-box">
            <small>
              <ShieldCheck size={14} className="inline mr-1" />
              HANDOVER &amp; SAFE MEETUP GUIDE
            </small>
            <ul>
              <li>Meet in a well-lit public place during daytime.</li>
              <li>Inspect the item and test all functions before paying.</li>
              <li>Pay in person (cash or UPI) only at handover — ReMarket does not process online payments or shipping.</li>
              <li>Once handed over, the seller marks the listing Sold.</li>
            </ul>
          </div>
        </section>

        <section className="panel">
          <div className="line m-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge s={x.status} />
              {x.negotiable && <span className="neg-pill">Negotiable</span>}
            </div>
            <button
              type="button"
              className="ghost sm-btn"
              aria-label="Share listing"
              onClick={shareListing}
            >
              <Share2 size={15} /> Share
            </button>
          </div>

          {x.demo_key && (
            <div className="demo-info">
              Demo listing
              {x.synthetic ? " · AI-generated photos, not seller uploads." : ""}
            </div>
          )}

          <h1>{x.title}</h1>
          <h2>{money(x.price)}</h2>
          <p>
            {x.kind}
            {x.subcategory ? ` · ${x.subcategory}` : ""} · {x.condition} ·{" "}
            {x.locality ? `${x.locality}, ` : ""}
            {x.city}
            {x.state ? `, ${x.state}` : ""}
          </p>

          {(x.usage_age || x.defects) && (
            <div className="disclosure-box">
              {x.usage_age && (
                <div>
                  <Clock size={14} className="inline mr-1" />
                  <strong>Usage / Age:</strong> {x.usage_age}
                </div>
              )}
              {x.defects && (
                <div>
                  <AlertTriangle size={14} className="inline mr-1" />
                  <strong>Disclosed defects:</strong> {x.defects}
                </div>
              )}
            </div>
          )}

          <p className="whitespace-pre-wrap">{x.description}</p>
          {typeof x.views === "number" && (
            <small>{x.views} views</small>
          )}
          <hr />

          <div className="seller-card">
            <div className="avatar-sm">
              {x.owner_avatar ? (
                <img src={base + "/avatars/" + x.owner_avatar} alt={x.owner} />
              ) : (
                x.owner.slice(0, 1).toUpperCase()
              )}
            </div>
            <div>
              <strong>
                Seller · <Link to={"user/" + x.seller}>{x.owner}</Link>
              </strong>
              <p className="m-0 text-sm">
                {x.owner_city ? `${x.owner_city} · ` : ""}
                {x.owner_since ? `Member since ${shortDate(x.owner_since)}` : ""}
                {typeof x.owner_active_count === "number"
                  ? ` · ${x.owner_active_count} active`
                  : ""}
              </p>
            </div>
          </div>

          {!me ? (
            <Link to="login" style="btn mt-5">
              Sign in to contact seller
            </Link>
          ) : me.id === x.seller ? (
            <div className="actions">
              {!["RESERVED", "SOLD"].includes(x.status) && (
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
              {x.status === "AVAILABLE" || x.status === "RESERVED" ? (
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
              ) : null}
            </div>
          ) : (
            <>
              {x.status === "AVAILABLE" && (
                <form
                  className="mt-5"
                  onSubmit={(e) => {
                    const f = values(e);
                    const amount = Number(f.get("amount"));
                    const note = String(f.get("note") || "");
                    act(
                      () => api(path + "/offers", { amount, note }),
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
                  <label>
                    Note to seller (optional)
                    <input
                      name="note"
                      maxLength={300}
                      placeholder="e.g. Can pick up this weekend"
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

      {me && me.id !== x.seller && x.status === "AVAILABLE" && (
        <div className="mobile-cta-bar">
          <strong>{money(x.price)}</strong>
          <button
            type="button"
            className="sm-btn"
            onClick={() =>
              act(async () => {
                const t = await api<{ id: number }>(path + "/chat", {});
                go("inbox/" + t.id);
              })
            }
          >
            <MessageCircle size={16} /> Chat
          </button>
        </div>
      )}

      {related.data && related.data.length > 0 && (
        <section className="mt-10">
          <h2>Related items</h2>
          <div className="cards mt-4">
            {related.data.map((r) => (
              <Card key={r.id} item={r} related />
            ))}
          </div>
        </section>
      )}

      {zoom && x.photos[index] && (
        <Lightbox
          photos={x.photos}
          index={index}
          title={x.title}
          onClose={() => setZoom(false)}
          onPick={pick}
        />
      )}
    </>
  );
}
