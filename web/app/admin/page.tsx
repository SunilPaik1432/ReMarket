"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut, Recycle, ShieldCheck } from "lucide-react";
import { api, User } from "../client";
import { Action, MarketContext, SkeletonGrid } from "../components";
import { AdminConsole } from "../dashboards";

export default function AdminPortalPage() {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [version, bump] = useState(0);
  const [feedback, setFeedback] = useState({ text: "", bad: false });
  const busy = useRef(false);

  const refresh = () => bump((x) => x + 1);

  useEffect(() => {
    api<User | null>("/admin/session")
      .then((u) => {
        if (u?.admin) setAdminUser(u);
        else window.location.replace("/admin/login");
      })
      .catch(() => window.location.replace("/admin/login"))
      .finally(() => setReady(true));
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
      if (target !== undefined) refresh();
      setFeedback({ text: note, bad: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Please retry";
      setFeedback({ text: msg, bad: true });
      if (msg.toLowerCase().includes("sign in")) {
        setAdminUser(null);
        window.location.replace("/admin/login");
      }
    } finally {
      busy.current = false;
    }
  };

  const logout = () =>
    act(async () => {
      await api("/admin/logout", {});
      setAdminUser(null);
      window.location.replace("/admin/login");
    }, "Signed out of admin");

  return (
    <MarketContext.Provider
      value={{
        me: adminUser,
        setMe: setAdminUser,
        saved: [],
        cats: [],
        compare: [],
        toggleCompare: () => {},
        clearCompare: () => {},
        act,
        save: () => {},
        refresh,
        unreadChats: 0,
        refreshCounts: () => {},
      }}
    >
      <header>
        <div className="wrap bar">
          <Link href="/admin" className="logo">
            <Recycle size={31} strokeWidth={2.6} />
            ReMarket Admin
          </Link>
          <nav>
            <Link href="/admin">
              <ShieldCheck size={16} />
              Dashboard
            </Link>
            <Link href="/">Marketplace</Link>
            {adminUser && (
              <button type="button" className="ghost sm-btn" onClick={logout}>
                <LogOut size={15} className="inline mr-1" />
                Sign out
              </button>
            )}
          </nav>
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
      <main className="wrap" key={version}>
        {!ready ? (
          <SkeletonGrid />
        ) : !adminUser ? (
          <section className="panel narrow">
            <h2>Administrator sign-in required</h2>
            <Link className="btn" href="/admin/login">
              Go to admin sign in
            </Link>
          </section>
        ) : (
          <AdminConsole />
        )}
      </main>
    </MarketContext.Provider>
  );
}
