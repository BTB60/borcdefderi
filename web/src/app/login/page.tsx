"use client";
import Image from "next/image";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bindThisTill, setTillSession, tillBinding } from "@/lib/till";
import type { AuthResponse } from "@/lib/types";
import { Alert, Button, Field, Input } from "@/components/ui";
import { KartAppBadge, StoreBadges } from "@/components/StoreBadges";

export default function LoginPage() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // two-step login: after the password, the 6-digit code sent to the e-mail
  const [challenge, setChallenge] = useState<{ id: string; email: string } | null>(null);
  const [code, setCode] = useState("");
  // HesabPro Kassa (Windows): signing in here binds the computer as the store's till
  const [desktopApp, setDesktopApp] = useState(false);
  const [bound, setBound] = useState(false);
  useEffect(() => { setDesktopApp(!!window.hesabDesktop); setBound(!!window.hesabDesktop && !!tillBinding()); }, []);

  async function enter(res: AuthResponse) {
    signIn(res);
    if (window.hesabDesktop) {
      // HesabPro Kassa: this computer becomes the store's till; from now on cashiers come in with a PIN
      try { await bindThisTill(); } catch { /* signed in anyway; it is bound on the next sign-in */ }
      setTillSession(true);
      router.replace("/kassa-menyu");
      return;
    }
    router.replace(res.me.platformRole === "SUPER_ADMIN" ? "/admin" : res.me.platformRole === "SUPPORT_ADMIN" ? "/admin?tab=stores" : "/dashboard");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (challenge) {
        await enter(await api<AuthResponse>("/api/auth/login/verify", { method: "POST", json: { challengeId: challenge.id, code } }));
      } else {
        await enter(await api<AuthResponse>("/api/auth/login", { method: "POST", json: { email, password } }));
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "TWO_FACTOR_REQUIRED" && err.fields?.challengeId) {
        setChallenge({ id: err.fields.challengeId, email: err.fields.email ?? "" });
        setCode("");
      } else {
        if (err instanceof ApiError && err.code === "CODE_EXPIRED") setChallenge(null);
        setError(err instanceof ApiError ? err.message : "Serverlə əlaqə qurula bilmədi");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-navy-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold-500/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-gold-500/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white p-1.5"><Image src="/logo-mark.png" alt="" width={64} height={64} priority className="h-full w-full object-contain" /></div>
          <span className="font-serif text-xl font-semibold tracking-wide">HesabPro</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="font-serif text-4xl font-semibold leading-tight">Borclarınızı nəzarətdə saxlayın.</h2>
          <p className="mt-4 text-white/70">
            Müştəri borcları, şirkət alacaqları və ödənişlər — hamısı bir yerdə, mağazanızın yalnız özünə aid təhlükəsiz iş sahəsində.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-white/80">
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-gold-500" />Nağd və kart ödənişlərinin tam tarixçəsi</li>
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-gold-500" />İşçilər üçün ayrı icazələr</li>
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-gold-500" />PDF və Excel hesabatları</li>
          </ul>
        </div>
        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} HesabPro</p>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="page-enter w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Image src="/logo.png" alt="HesabPro" width={800} height={392} priority className="h-12 w-auto" />
          </div>
          <h1 className="font-serif text-3xl font-semibold text-navy-800">Xoş gəlmisiniz</h1>
          <p className="mt-2 text-sm text-slate-500">
            {desktopApp ? "Bu kompüteri mağazanıza kassa kimi qoşmaq üçün bir dəfə daxil olun. Sonra kassirlər yalnız PIN ilə girəcək." : "Hesabınıza daxil olun"}
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            {error && <Alert>{error}</Alert>}
            {challenge ? (
              <>
                <Alert kind="info">Giriş kodu <b>{challenge.email}</b> ünvanına göndərildi. Kod 10 dəqiqə etibarlıdır.</Alert>
                <Field label="6 rəqəmli kod">
                  <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="••••••" className="text-center text-2xl tracking-[0.5em]" />
                </Field>
                <Button type="submit" variant="primary" className="w-full py-3" disabled={busy || code.length !== 6}>{busy ? "Yoxlanılır…" : "Təsdiqlə"}</Button>
                <button type="button" onClick={() => { setChallenge(null); setError(null); }} className="w-full text-center text-sm text-slate-500 hover:text-navy-800">← Geri</button>
              </>
            ) : (<>
            <Field label="E-poçt və ya istifadəçi adı">
              <Input type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ad@mağaza.az" />
            </Field>
            <Field label="Şifrə">
              <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <div className="-mt-2 text-right">
              <Link href="/sifre-unutdum" className="text-sm font-medium text-navy-800 underline decoration-gold-500 underline-offset-4 hover:text-gold-600">
                Şifrəni unutmusunuz?
              </Link>
            </div>
            <Button type="submit" variant="primary" className="w-full py-3" disabled={busy}>
              {busy ? "Yoxlanılır…" : "Daxil ol"}
            </Button>
            </>)}
          </form>

          {bound && (
            <Link href="/kassa-giris" className="mt-6 block text-center text-sm font-medium text-navy-800 underline decoration-gold-500 underline-offset-4 hover:text-gold-600">
              ← PIN ilə giriş
            </Link>
          )}
          <p className="mt-8 text-center text-sm text-slate-500">
            Mağazanız yoxdur?{" "}
            <Link href="/register" className="font-medium text-navy-800 underline decoration-gold-500 underline-offset-4 hover:text-gold-600">
              Qeydiyyatdan keçin
            </Link>
          </p>

          <div className="mt-8 border-t border-slate-200 pt-6">
            <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">Mobil tətbiqi yükləyin</p>
            <StoreBadges className="justify-center" />
            <p className="mb-3 mt-6 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">Müştərisiniz? Bonus kartlarınız bir tətbiqdə</p>
            <div className="flex justify-center"><KartAppBadge /></div>
          </div>
        </div>
      </main>
    </div>
  );
}
