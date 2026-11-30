"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { Contact } from "@/lib/types";

/** Plain public page (privacy policy, account deletion): logo, title, text, support contact. */
export function LegalPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-canvas px-5 py-10">
      <article className="page-enter mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <Link href="/" className="inline-block">
          <Image src="/logo.png" alt="HesabPro" width={800} height={392} priority className="h-10 w-auto" />
        </Link>
        <h1 className="mt-8 font-serif text-3xl font-semibold text-navy-800">{title}</h1>
        {updated && <p className="mt-2 text-sm text-slate-500">Son yenilənmə: {updated}</p>}
        <div className="legal mt-8 space-y-5 text-[15px] leading-7 text-slate-700">{children}</div>
        <SupportContact />
      </article>
      <style>{`
        .legal h2 { margin-top: 2rem; font-size: 1.15rem; font-weight: 700; color: #101C35; }
        .legal ul { list-style: disc; padding-left: 1.4rem; display: grid; gap: .35rem; }
        .legal ol { list-style: decimal; padding-left: 1.4rem; display: grid; gap: .35rem; }
        .legal a { color: #0a7fd0; text-decoration: underline; }
      `}</style>
    </main>
  );
}

/** The platform's support WhatsApp / phone (from the admin settings). */
export function SupportContact({ text = "Salam! HesabPro ilə bağlı sualım var." }: { text?: string }) {
  const [contact, setContact] = useState<Contact | null>(null);
  useEffect(() => {
    api<Contact>("/api/public/contact").then(setContact).catch(() => setContact(null));
  }, []);
  if (!contact?.whatsapp && !contact?.phone) return null;
  return (
    <div className="mt-10 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">
      <div className="font-semibold text-navy-800">Əlaqə</div>
      <div className="mt-2 flex flex-wrap gap-3">
        {contact.whatsapp && (
          <a className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
             href={`https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
            WhatsApp ilə yazın
          </a>
        )}
        {contact.phone && <span className="self-center">Telefon: {contact.phone}</span>}
      </div>
    </div>
  );
}
