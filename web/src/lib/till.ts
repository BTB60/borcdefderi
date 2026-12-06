"use client";

import { useCallback, useEffect, useState } from "react";
import { api, getToken } from "./api";
import type { AuthResponse, Me } from "./types";

/**
 * HesabPro Kassa (Windows): the computer is bound to a store once (someone signs in with e-mail and password);
 * after that every start of the app asks only for a cashier PIN. The binding lives in localStorage (kept across
 * restarts); the "PIN entered" mark lives in sessionStorage, so closing the app asks for the PIN again.
 */
const BIND_KEY = "hp_till_bind";
const SESSION_KEY = "hp_till_session";
const OFFLINE_KEY = "hp_till_offline";
const ME_CACHE = "hp_me_cache";

export interface TillBinding { deviceId: string; secret: string; storeName: string }

export const isDesktopApp = () => typeof window !== "undefined" && !!window.hesabDesktop;

export function tillBinding(): TillBinding | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BIND_KEY);
    return raw ? (JSON.parse(raw) as TillBinding) : null;
  } catch {
    return null;
  }
}

export function forgetTill() {
  try {
    localStorage.removeItem(BIND_KEY);
    localStorage.removeItem(OFFLINE_KEY);
  } catch { /* storage blocked */ }
}

export function tillSessionOpen(): boolean {
  try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch { return true; }
}

export function setTillSession(open: boolean) {
  try {
    if (open) sessionStorage.setItem(SESSION_KEY, "1");
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage blocked */ }
}

/** The Windows app should show the PIN screen now (bound, but no cashier has entered a PIN in this run). */
export function needsTillPin(): boolean {
  return isDesktopApp() && !!tillBinding() && !tillSessionOpen();
}

/** Binds this computer to the signed-in person's store (after an e-mail + password sign-in on the Windows app). */
export async function bindThisTill(): Promise<void> {
  const r = await api<TillBinding>("/api/till/devices", { method: "POST", json: { name: "Kassa" } });
  localStorage.setItem(BIND_KEY, JSON.stringify({ deviceId: r.deviceId, secret: r.secret, storeName: r.storeName }));
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Signs a cashier in by PIN. Without internet the last cashier of this till may continue with their PIN (checked
 * against a hash kept on this computer), so offline selling keeps working; anyone else has to wait for the internet.
 */
export async function tillPinLogin(pin: string): Promise<AuthResponse | "offline"> {
  const bind = tillBinding();
  if (!bind) throw new Error("Bu kompüter kassa kimi qoşulmayıb");
  try {
    const r = await api<AuthResponse>("/api/auth/till-pin", { method: "POST", json: { deviceId: bind.deviceId, secret: bind.secret, pin } });
    try {
      localStorage.setItem(OFFLINE_KEY, JSON.stringify({ hash: await sha256(`${bind.secret}:${pin}`), me: r.me }));
    } catch { /* no offline fallback then */ }
    return r;
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    const raw = localStorage.getItem(OFFLINE_KEY);
    const last = raw ? (JSON.parse(raw) as { hash: string; me: Me }) : null;
    if (last && getToken() && last.hash === (await sha256(`${bind.secret}:${pin}`))) {
      localStorage.setItem(ME_CACHE, JSON.stringify(last.me));
      return "offline";
    }
    throw new Error("İnternet yoxdur — yalnız bu kassada sonuncu işləyən kassir PIN ilə davam edə bilər");
  }
}

/** Windows kassa: "Cədvəl" (barcode line + receipt table) or "Şəkilli" (catalogue with pictures), per computer. */
export type TillView = "table" | "catalogue";
const VIEW_KEY = "hp_till_view";
const VIEW_EVENT = "hp-till-view";

function readTillView(): TillView {
  try { return localStorage.getItem(VIEW_KEY) === "catalogue" ? "catalogue" : "table"; } catch { return "table"; }
}

export function useTillView(): [TillView, (v: TillView) => void] {
  const [view, setView] = useState<TillView>("table");
  useEffect(() => {
    const read = () => setView(readTillView());
    read();
    window.addEventListener(VIEW_EVENT, read);
    return () => window.removeEventListener(VIEW_EVENT, read);
  }, []);
  const change = useCallback((v: TillView) => {
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage blocked */ }
    window.dispatchEvent(new Event(VIEW_EVENT));
  }, []);
  return [view, change];
}
