import Link from "next/link";
import Logo from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="lost">
      <Logo className="lost-logo" />
      <h1>Lost your way?</h1>
      <p className="muted">That title isn&apos;t in your library. Try the home page instead.</p>
      <Link href="/" className="btn btn-play">
        Skyflix Home
      </Link>
    </main>
  );
}
