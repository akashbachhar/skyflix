"use client";

import { useState } from "react";

export default function LoginForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.assign(next); // full load so the proxy sees the new cookie
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Sign in failed.");
    } catch {
      setError("Couldn't reach the server.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="login-form">
      <label className="field">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder=" "
          autoComplete="current-password"
          autoFocus
          required
        />
        <span>Password</span>
      </label>
      {error && <p className="login-error">{error}</p>}
      <button className="btn btn-red" disabled={busy || !password}>
        {busy ? "Signing in…" : "Sign In"}
      </button>
    </form>
  );
}
