"use client";

import { useEffect, useState } from "react";
import { startView } from "@/lib/api";

/**
 * Opened by the admin's "Mağazaya bax": the read-only token comes in the URL fragment (never sent to a server),
 * is kept in this tab only, and the store's panel opens.
 */
export default function ViewStartPage() {
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const token = window.location.hash.slice(1);
    if (!token) { setBad(true); return; }
    startView(token);
    window.history.replaceState(null, "", "/baxis");
    window.location.replace("/dashboard");
  }, []);
  return <p className="p-8 text-center text-sm text-slate-500">{bad ? "Baxış linki etibarsızdır." : "Mağaza açılır…"}</p>;
}
