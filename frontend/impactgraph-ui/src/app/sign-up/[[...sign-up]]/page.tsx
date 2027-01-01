import { SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

export default function AccountPage() {
  return (
    <main style={{
      minHeight: "100dvh", display: "grid", justifyItems: "center",
      alignContent: "center", gap: 24, padding: "32px 8px",
      background: "radial-gradient(ellipse at 65% 18%, #261e46, transparent 55%), #0b0d14",
    }}>
      <Link href="/" style={{color:"#c8b9ff",fontWeight:600}}>← ImpactGraph home</Link>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <SignUp />
      </Suspense>
    </main>
  );
}
