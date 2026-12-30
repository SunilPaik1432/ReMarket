"use client";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Recycle, ShieldCheck } from "lucide-react";
import { api, User } from "../../client";
import { State } from "../../components";

export default function AdminLoginPage() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<User | null>("/admin/session")
      .then((u) => {
        if (u?.admin) window.location.replace("/admin");
        else setReady(true);
      })
      .catch(() => setReady(true));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      await api<User>("/admin/login", Object.fromEntries(data));
      window.location.assign("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <div className="wrap bar">
          <Link href="/admin/login" className="logo">
            <Recycle size={31} strokeWidth={2.6} />
            ReMarket Admin
          </Link>
          <nav>
            <Link href="/">Marketplace</Link>
          </nav>
        </div>
      </header>
      <main className="wrap">
        {!ready ? (
          <State />
        ) : (
          <section className="panel narrow">
            <h1>
              <ShieldCheck size={22} className="inline mr-2" />
              Admin sign in
            </h1>
            <p className="text-sm">
              Sign in with an administrator account to access the ReMarket
              moderation portal.
            </p>
            {error && (
              <div className="state" role="alert">
                {error}
              </div>
            )}
            <form onSubmit={submit}>
              <label>
                Admin email
                <input name="email" type="email" autoComplete="email" required />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  minLength={10}
                  maxLength={128}
                  required
                />
              </label>
              <button disabled={busy}>
                {busy ? "Signing in…" : "Sign in to admin"}
              </button>
            </form>
          </section>
        )}
      </main>
    </>
  );
}
