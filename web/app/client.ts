import { useEffect, useState } from "react";
export const base = process.env.NEXT_PUBLIC_API || "http://localhost:8030";
export type User = { id: number; name: string; email: string; admin: boolean };
export type Item = {
  id: number;
  title: string;
  description: string;
  owner: string;
  seller: number;
  category: number;
  kind: string;
  price: number;
  city: string;
  condition: string;
  status: string;
  photos: string[];
  demo_key: number | null;
  synthetic: boolean;
};
export type Page = { items: Item[]; more: boolean };
export type Offer = {
  id: number;
  listing: number;
  seller: number;
  title: string;
  amount: number;
  bidder: string;
  listing_status: string;
  status: string;
  hidden: boolean;
};
export type Chat = {
  id: number;
  title: string;
  name: string;
  last: string;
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
  title: string;
  reason: string;
  deleted_at: string | null;
  listing_status: string;
  hidden: boolean;
};
export type Category = { id: number; name: string };
export const money = (v: number) => "₹" + v.toLocaleString("en-IN");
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
  if (r.status === 401 && path !== "/login")
    window.dispatchEvent(new Event("session-expired"));
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => null))?.detail ||
        "Service unavailable. Please retry.",
    );
  return r.json();
}
export function useData<T>(path: string): { data?: T; error?: string } {
  const [result, set] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    let active = true;
    api<T>(path)
      .then((data) => active && set({ path, data }))
      .catch((e) => active && set({ path, error: e.message }));
    return () => {
      active = false;
    };
  }, [path]);
  return result?.path === path ? result : {};
}
