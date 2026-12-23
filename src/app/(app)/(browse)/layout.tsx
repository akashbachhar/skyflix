import { authEnabled } from "@/lib/auth";
import Footer from "@/components/Footer";
import Intro from "@/components/Intro";
import Navbar from "@/components/Navbar";

export default function BrowseLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Intro />
      <Navbar canSignOut={authEnabled()} />
      {children}
      <Footer />
    </>
  );
}
