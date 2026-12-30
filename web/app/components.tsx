"use client";
import { createContext, useContext, useState, ReactNode } from "react";
import {
  Heart,
  MapPin,
  Bell,
  Scale,
  X,
  ChevronLeft,
  ChevronRight,
  Tag,
} from "lucide-react";
import {
  api,
  base,
  money,
  shortDate,
  User,
  Item,
  Category,
  NotificationItem,
} from "./client";

export const go = (path: string) => {
  location.hash = path;
};

export type Action = (
  job: () => Promise<unknown>,
  note?: string,
  target?: string,
) => void;

export type Session = {
  me: User | null;
  setMe: (u: User | null) => void;
  saved: number[];
  cats: Category[];
  compare: Item[];
  toggleCompare: (x: Item) => void;
  clearCompare: () => void;
  act: Action;
  refresh: () => void;
  save: (i: number) => void;
  unreadChats: number;
  refreshCounts: () => void;
};

export const MarketContext = createContext<Session>(null!);
export const useMarket = () => useContext(MarketContext);

export function State({ error, empty }: { error?: string; empty?: string }) {
  return (
    <div className="state" role={error ? "alert" : "status"}>
      {error || empty || "Loading…"}
    </div>
  );
}

export function SkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="cards" aria-busy="true" aria-label="Loading listings">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="card skeleton-card">
          <div className="shot skeleton" />
          <div className="caption">
            <div className="skeleton sk-line w-1/2" />
            <div className="skeleton sk-line w-4/5" />
            <div className="skeleton sk-line w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Link({
  to,
  children,
  style = "",
  onClick,
}: {
  to: string;
  children: ReactNode;
  style?: string;
  onClick?: () => void;
}) {
  return (
    <a className={style} href={"#" + to} onClick={onClick}>
      {children}
    </a>
  );
}

export function Badge({ s }: { s: string }) {
  return <span className={"badge " + s}>{s}</span>;
}

export function Save({
  id,
  labelPrefix = "",
}: {
  id: number;
  labelPrefix?: string;
}) {
  const { save, saved } = useMarket();
  const isSaved = saved.includes(id);
  const label = labelPrefix
    ? isSaved
      ? `Remove ${labelPrefix} from favourites`
      : `Save ${labelPrefix} to favourites`
    : isSaved
      ? "Remove from favourites"
      : "Save to favourites";
  return (
    <button
      type="button"
      className="like"
      aria-label={label}
      onClick={() => save(id)}
    >
      <Heart fill={isSaved ? "currentColor" : "none"} />
    </button>
  );
}

export function Card({
  item: x,
  related = false,
  showCompare = true,
}: {
  item: Item;
  related?: boolean;
  showCompare?: boolean;
}) {
  const { compare, toggleCompare } = useMarket();
  const inCompare = compare.some((c) => c.id === x.id);
  return (
    <article className="card">
      <Link to={"item/" + x.id}>
        <div className={x.synthetic ? "shot sample" : "shot"}>
          {x.photos[0] ? (
            <img src={base + "/images/" + x.photos[0]} alt={x.title} />
          ) : (
            <div className="no-photo">No photo</div>
          )}
          {x.status !== "AVAILABLE" && <Badge s={x.status} />}
        </div>
        <div className="caption">
          <div className="price-row">
            <b>{money(x.price)}</b>
            {x.negotiable && (
              <span className="neg-pill">
                <Tag size={11} /> Negotiable
              </span>
            )}
          </div>
          {x.demo_key && (
            <span className="demo-tag">
              Demo{x.synthetic ? " · AI photos" : ""}
            </span>
          )}
          <h3>{x.title}</h3>
          <p>
            <MapPin size={14} />
            {x.city} · {x.condition}
            {typeof x.distance_km === "number"
              ? ` · ${x.distance_km} km`
              : ""}
          </p>
        </div>
      </Link>
      <Save id={x.id} labelPrefix={related ? x.title : ""} />
      {showCompare && (
        <label
          className={"compare-btn " + (inCompare ? "active" : "")}
          title={inCompare ? "Remove from compare" : "Compare item"}
        >
          <input
            type="checkbox"
            checked={inCompare}
            aria-label={
              inCompare ? "Remove from comparison" : "Add to comparison"
            }
            onChange={() => toggleCompare(x)}
          />
          <Scale size={14} />
        </label>
      )}
    </article>
  );
}

export function CompareBar() {
  const { compare, toggleCompare, clearCompare } = useMarket();
  const [open, setOpen] = useState(false);
  if (!compare.length) return null;
  return (
    <>
      <div className="compare-bar" role="region" aria-label="Product comparison">
        <div className="compare-items">
          <strong>Compare ({compare.length}/3):</strong>
          {compare.map((x) => (
            <span key={x.id} className="compare-chip">
              {x.title}
              <button
                type="button"
                aria-label={"Remove " + x.title}
                onClick={() => toggleCompare(x)}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
        <div className="actions m-0">
          <button type="button" className="ghost" onClick={clearCompare}>
            Clear
          </button>
          <button
            type="button"
            disabled={compare.length < 2}
            onClick={() => setOpen(true)}
          >
            Compare now
          </button>
        </div>
      </div>
      {open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Compare products"
        >
          <div className="modal panel">
            <div className="line m-0">
              <h2>Product comparison</h2>
              <button
                type="button"
                className="ghost"
                aria-label="Close comparison"
                onClick={() => setOpen(false)}
              >
                <X />
              </button>
            </div>
            <div className="compare-table-wrap">
              <table className="compare-table">
                <thead>
                  <tr>
                    <th>Feature</th>
                    {compare.map((x) => (
                      <th key={x.id}>
                        <Link to={"item/" + x.id} onClick={() => setOpen(false)}>
                          {x.title}
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Price</td>
                    {compare.map((x) => (
                      <td key={x.id}>
                        <strong>{money(x.price)}</strong>
                        {x.negotiable ? " (Negotiable)" : " (Fixed)"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Condition</td>
                    {compare.map((x) => (
                      <td key={x.id}>{x.condition}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Category</td>
                    {compare.map((x) => (
                      <td key={x.id}>
                        {x.kind}
                        {x.subcategory ? ` · ${x.subcategory}` : ""}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Location</td>
                    {compare.map((x) => (
                      <td key={x.id}>
                        {x.city}
                        {x.state ? `, ${x.state}` : ""}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Usage / Age</td>
                    {compare.map((x) => (
                      <td key={x.id}>{x.usage_age || "Not specified"}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Disclosed defects</td>
                    {compare.map((x) => (
                      <td key={x.id}>{x.defects || "None disclosed"}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Seller</td>
                    {compare.map((x) => (
                      <td key={x.id}>{x.owner}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function Lightbox({
  photos,
  index,
  title,
  onClose,
  onPick,
}: {
  photos: string[];
  index: number;
  title: string;
  onClose: () => void;
  onPick: (i: number) => void;
}) {
  return (
    <div
      className="modal-backdrop lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Photo zoom"
      onClick={onClose}
    >
      <div className="lightbox-body" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ghost lightbox-close"
          aria-label="Close zoom"
          onClick={onClose}
        >
          <X />
        </button>
        <img src={base + "/images/" + photos[index]} alt={title} />
        {photos.length > 1 && (
          <div className="lightbox-controls">
            <button
              type="button"
              className="ghost"
              aria-label="Previous photo"
              onClick={() => onPick((index - 1 + photos.length) % photos.length)}
            >
              <ChevronLeft />
            </button>
            <span>
              {index + 1} / {photos.length}
            </span>
            <button
              type="button"
              className="ghost"
              aria-label="Next photo"
              onClick={() => onPick((index + 1) % photos.length)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function NotificationBell() {
  const { me } = useMarket();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{
    items: NotificationItem[];
    unread: number;
  }>({ items: [], unread: 0 });

  const load = () => {
    if (!me) return;
    api<{ items: NotificationItem[]; unread: number }>("/notifications")
      .then(setData)
      .catch(() => {});
  };

  if (!me) return null;

  return (
    <div className="notif-wrap">
      <button
        type="button"
        className="ghost icon-btn"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
      >
        <Bell size={19} />
        {data.unread > 0 && <span className="pill-count">{data.unread}</span>}
      </button>
      {open && (
        <div className="notif-panel panel" role="region" aria-label="Notifications">
          <div className="line m-0 mb-3">
            <strong>Notifications</strong>
            {data.unread > 0 && (
              <button
                type="button"
                className="ghost sm-btn"
                onClick={() =>
                  api("/notifications/read", {}).then(() => load())
                }
              >
                Mark all read
              </button>
            )}
          </div>
          {!data.items.length ? (
            <p className="text-sm m-0">No notifications yet.</p>
          ) : (
            <div className="notif-list">
              {data.items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={"notif-item " + (n.read ? "" : "unread")}
                  onClick={() => {
                    if (!n.read) api(`/notifications/${n.id}/read`, {});
                    setOpen(false);
                    if (n.link) go(n.link);
                  }}
                >
                  <strong>{n.title}</strong>
                  {n.body && <span>{n.body}</span>}
                  <small>{shortDate(n.created)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
