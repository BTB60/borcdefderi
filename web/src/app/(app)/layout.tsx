"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { ForcePasswordChange } from "@/components/PasswordReset";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { needsTillPin, tillBinding } from "@/lib/till";

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();

  // HesabPro Kassa (Windows): every start of the app opens on the cashier PIN screen
  const pinFirst = typeof window !== "undefined" && needsTillPin();
  useEffect(() => {
    if (pinFirst) router.replace("/kassa-giris");
    else if (!loading && !me) router.replace(window.hesabDesktop && tillBinding() ? "/kassa-giris" : "/login");
  }, [loading, me, router, pinFirst]);

  if (loading || !me || pinFirst) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Spinner label="Sessiya yoxlanılır…" />
      </div>
    );
  }
  if (me.mustChangePassword) return <ForcePasswordChange />;
  return <AppShell><div className="page-enter">{children}</div></AppShell>;
}
