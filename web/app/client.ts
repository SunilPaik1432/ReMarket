import { useEffect, useState } from "react";

export const base = process.env.NEXT_PUBLIC_API || "http://localhost:8030";

export type User = {
  id: number;
  name: string;
  email: string;
  admin: boolean;
  bio?: string;
  city?: string;
  state?: string;
  avatar?: string | null;
  privacy_hide_city?: boolean;
  email_verified?: boolean;
  created_at?: string;
};

export type Item = {
  id: number;
  title: string;
  description: string;
  owner: string;
  owner_avatar?: string | null;
  owner_since?: string;
  owner_city?: string;
  owner_active_count?: number;
  seller: number;
  category: number;
  kind: string;
  subcategory?: string;
  price: number;
  city: string;
  state?: string;
  locality?: string;
  condition: string;
  status: string;
  negotiable?: boolean;
  usage_age?: string;
  defects?: string;
  specs?: Record<string, string | number | boolean>;
  views?: number;
  created?: string;
  expires_at?: string;
  photos: string[];
  distance_km?: number | null;
  demo_key: number | null;
  synthetic: boolean;
};

export type Page = { items: Item[]; more: boolean };

export type Offer = {
  id: number;
  listing: number;
  buyer: number;
  seller: number;
  title: string;
  amount: number;
  note?: string;
  counter_amount?: number | null;
  counter_by?: number | null;
  bidder: string;
  seller_name?: string;
  listing_status: string;
  status: string;
  hidden: boolean;
  created?: string;
  updated_at?: string;
};

export type OfferEvent = {
  id: number;
  offer: number;
  actor: number;
  actor_name: string;
  event_type: string;
  amount: number | null;
  note: string;
  created: string;
};

export type Chat = {
  id: number;
  listing: number;
  title: string;
  price?: number;
  other_id: number;
  name: string;
  other_avatar?: string | null;
  other_read_id: number;
  last: string;
  last_at?: string | null;
  unread: number;
  listing_status: string;
  hidden: boolean;
};

export type Message = {
  id: number;
  sender: number;
  body: string;
  created: string;
};

export type Report = {
  id: number;
  listing: number;
  seller: number;
  title: string;
  reason: string;
  status: string;
  resolution_note?: string;
  reporter_name?: string;
  seller_name?: string;
  deleted_at: string | null;
  listing_status: string;
  hidden: boolean;
  created?: string;
};

export type UserReport = {
  id: number;
  reported_user: number;
  reported_name: string;
  suspended: boolean;
  reporter_name: string;
  reason: string;
  status: string;
  resolution_note?: string;
  created: string;
};

export type Category = { id: number; name: string };

export type NotificationItem = {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created: string;
};

export type SuggestItem = {
  label: string;
  kind: "item" | "city";
  id: number | null;
};

export type PublicSeller = {
  user: {
    id: number;
    name: string;
    bio: string;
    city: string;
    state: string;
    avatar: string | null;
    created_at: string;
  };
  stats: { active_count: number; sold_count: number };
  listings: Item[];
  blocked: boolean;
};

export type BlockedUser = {
  id: number;
  name: string;
  avatar: string | null;
  created: string;
};

export type SellerAnalytics = {
  summary: {
    active: number;
    drafts: number;
    reserved: number;
    sold: number;
    inactive: number;
    total_views: number;
    total_favourites: number;
    open_offers: number;
  };
  listings: {
    id: number;
    title: string;
    status: string;
    price: number;
    views: number;
    favourites: number;
    offers: number;
    chats: number;
  }[];
};

export type AdminAnalytics = {
  totals: Record<string, number>;
  by_category: { name: string; count: number }[];
};

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  admin: boolean;
  city: string;
  state: string;
  suspended: boolean;
  suspended_reason: string;
  created_at: string;
  listings_count: number;
  reports_count: number;
};

export type AdminListing = {
  id: number;
  title: string;
  price: number;
  city: string;
  status: string;
  hidden: boolean;
  deleted_at: string | null;
  views: number;
  created: string;
  owner: string;
  kind: string;
};

export type AuditLog = {
  id: number;
  actor: number;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: number;
  details: string;
  created: string;
};

export const POPULAR_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Pune",
  "Delhi",
  "Hyderabad",
  "Kochi",
  "Ahmedabad",
  "Chennai",
];

export const INDIAN_STATES = [
  "Karnataka",
  "Maharashtra",
  "Delhi",
  "Telangana",
  "Kerala",
  "Gujarat",
  "Tamil Nadu",
  "West Bengal",
  "Rajasthan",
  "Uttar Pradesh",
];

export const SUBCATEGORIES: Record<string, string[]> = {
  Electronics: ["Smartphones", "Laptops", "Cameras & Lenses", "Audio & Headphones", "Gadgets & Audio"],
  Furniture: ["Seating", "Tables & Desks", "Storage & Beds", "Home Furniture"],
  Outdoors: ["Bicycles", "Footwear", "Apparel & Gear", "Sports & Outdoors"],
  Home: ["Lighting", "Books & Media", "Decor", "Home & Decor"],
  Music: ["String Instruments", "Audio Gear", "Keyboards & Drums", "Musical Instruments"],
  Accessories: ["Watches", "Bags & Backpacks", "Eyewear", "Bags & Watches"],
  Vehicles: ["Scooters", "Motorcycles", "Cars", "Two-Wheelers"],
  Appliances: ["Kitchen & Home", "Cooling & Laundry", "Small Appliances"],
};

export const SPEC_FIELDS: Record<string, string[]> = {
  Electronics: ["Brand", "Model", "Storage / RAM", "Warranty"],
  Furniture: ["Material", "Dimensions", "Seating / Size", "Assembly"],
  Outdoors: ["Brand", "Size", "Frame / Material", "Usage"],
  Home: ["Material", "Dimensions", "Power / Type", "Origin"],
  Music: ["Brand", "Type", "Included Accessories", "Tuning / State"],
  Accessories: ["Brand", "Material", "Size / Fit", "Origin"],
  Vehicles: ["Brand & Model", "Year", "Kilometres Driven", "Fuel / Type"],
  Appliances: ["Brand", "Volume / Litres", "Energy Rating", "Warranty"],
};

export const money = (v: number) => "₹" + v.toLocaleString("en-IN");

export const shortDate = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

export async function api<T = boolean>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(base + path, {
    method,
    credentials: "include",
    headers: {
      "X-ReMarket": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (r.status === 401 && path !== "/login" && path !== "/admin/login")
    window.dispatchEvent(new Event("session-expired"));
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => null))?.detail ||
        "Service unavailable. Please retry.",
    );
  return r.json();
}

export function useData<T>(
  path: string,
  key = 0,
): { data?: T; error?: string } {
  const [result, set] = useState<{
    path: string;
    key: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    api<T>(path)
      .then((data) => active && set({ path, key, data }))
      .catch((e) => active && set({ path, key, error: e.message }));
    return () => {
      active = false;
    };
  }, [path, key]);
  return result?.path === path && result?.key === key ? result : {};
}
