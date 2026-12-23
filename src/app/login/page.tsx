import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { authEnabled } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in" };
// decided on each visit: whether login is on is a runtime setting, not a build-time one
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!authEnabled()) redirect("/"); // no password needed right now
  const { next } = await searchParams;
  const dest = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <main className="login">
      <div className="login-bg" />
      <header className="login-head">
        <Logo className="login-logo" />
      </header>
      <section className="login-card">
        <h1>Welcome back</h1>
        <p className="muted">Enter your password to open your library.</p>
        <LoginForm next={dest} />
      </section>
    </main>
  );
}
