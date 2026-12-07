"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyEvent, type ReactNode } from "react";
import { Alert, Button, Modal, cx } from "@/components/ui";
import { API_URL, ApiError, api, getToken, openProtected } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cleanCode, sameBarcode } from "@/lib/barcode";
import { desktop, isNetworkError, printOnTill, receiptHtml, receiptSettings, saveReceiptSettings } from "@/lib/desktop";
import { formatMoney } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import { SetPinModal } from "@/components/sales/SetPin";
import { TillLabelsModal } from "@/components/sales/TillLabels";
import { lockMinutes, setLockMinutes } from "@/components/sales/TillLock";
import type { Party, Product, Sale } from "@/lib/types";
import { WeightEntry } from "@/components/sales/WeightEntry";
import { InstallmentAfterSale } from "@/components/debts/Installments";
import { FreeAmount } from "@/components/sales/FreeAmount";
import { SerialEntry } from "@/components/sales/SerialEntry";
import { BonusByPhoneModal, type PhoneMatch } from "@/components/sales/BonusByPhone";
import { isMeasured, isPoured, qtyWithUnit, unitKind, unitShort } from "@/lib/units";
import { shortBranch, useBranchStock } from "@/lib/branchStock";

const PRODUCTS_CACHE = "pos_cache_products";
const CUSTOMERS_CACHE = "pos_cache_customers";

/** Remembers the last good list so the desktop till keeps working without internet. */
function cached<T>(key: string, fresh?: T): T | null {
  try {
    if (fresh !== undefined) {
      window.localStorage.setItem(key, JSON.stringify(fresh));
      return fresh;
    }
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return fresh ?? null;
  }
}

/** freeOf = the store's "Sərbəst məbləğ" product id (the line's product is a copy with its own id and name). */
type Line = { product: Product; quantity: string; price: string; discount: string; freeOf?: string; serials?: string[] };
type PayMode = "cash" | "card" | "mixed" | "credit";

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")) || 0);
const qtyText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, ""));

/** Banknotes for "müştəri verdi": exact amount plus the next notes that cover the total. */
function quickCash(total: number): number[] {
  if (total <= 0) return [];
  const notes = [1, 5, 10, 20, 50, 100, 200, 500];
  const out = new Set<number>([r2(total)]);
  for (const n of notes) {
    const v = Math.ceil(total / n) * n;
    if (v > total) out.add(v);
    if (out.size >= 5) break;
  }
  return [...out].sort((a, b) => a - b);
}

/* ---------- product picture (protected endpoint, cached object URLs) ---------- */
const imageCache = new Map<string, Promise<string | null>>();
function loadImage(id: string, version: number): Promise<string | null> {
  const key = `${id}:${version}`;
  let p = imageCache.get(key);
  if (!p) {
    const headers = new Headers();
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    p = fetch(`${API_URL}/api/products/${id}/image`, { headers })
      .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null);
    imageCache.set(key, p);
  }
  return p;
}
function Thumb({ product, className }: { product: Product; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (product.hasImage) loadImage(product.id, product.version).then((u) => alive && setSrc(u));
    return () => { alive = false; };
  }, [product.id, product.version, product.hasImage]);
  // words that start with a letter: "Su 1.5L" -> "S", "Kofe Jacobs" -> "KJ"
  const initials = product.name.trim().split(/\s+/).map((w) => w.match(/^\p{L}/u)?.[0] ?? "").filter(Boolean).slice(0, 2).join("").toLocaleUpperCase("az");
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={cx("object-cover", className)} />
  ) : (
    <div className={cx("flex items-center justify-center bg-gradient-to-br from-navy-50 to-slate-100 font-serif font-semibold text-navy-600", className)}>{initials || "•"}</div>
  );
}

/** Sends the 80 mm receipt PDF straight to the printer dialog (hidden frame); falls back to opening it. */
async function printReceipt(saleId: string) {
  try {
    const headers = new Headers();
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(`${API_URL}/api/sales/${saleId}/receipt`, { headers });
    if (!res.ok) throw new Error(String(res.status));
    const url = URL.createObjectURL(await res.blob());
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.src = url;
    frame.onload = () => setTimeout(() => {
      try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { void openProtected(`/api/sales/${saleId}/receipt`); }
      // the print dialog keeps focus in the frame: give it back so Space starts the next sale
      window.focus();
      document.querySelector<HTMLElement>("[data-pos-next]")?.focus();
    }, 300);
    document.body.appendChild(frame);
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120_000);
  } catch {
    void openProtected(`/api/sales/${saleId}/receipt`).catch(() => undefined);
  }
}

const AUTO_PRINT_KEY = "pos_auto_print";

/** The customer behind a bonus card, for the till: from the customer list when it has them, else from the card itself. */
function partyFromCard(m: PhoneMatch, customers: Party[]): Party {
  const known = customers.find((c) => c.id === m.customerId);
  if (known) return { ...known, bonusBalance: m.balance };
  return {
    id: m.customerId, name: m.fullName, phone: m.phone, code: m.number, note: null, createdAt: "",
    openBalance: 0, openDebtCount: 0, discountPercent: m.discountPercent ?? 0, bonusBalance: m.balance,
  };
}

/** Mixed payment: fills the field with what is left after the other part (and the bonus). */
function RestButton({ onClick, label = "Qalanı" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" tabIndex={-1} onClick={onClick} className="float-right rounded bg-white px-1.5 text-[11px] font-semibold text-navy-700 ring-1 ring-slate-200 hover:ring-gold-500">
      {label}
    </button>
  );
}

/** Gözlədilən çek: a receipt put aside (the customer went for money) — kept on this computer. */
type Parked = {
  id: string; at: string; total: number; by: string;
  cart: Line[]; customer: Party | null; level: "RETAIL" | "WHOLESALE"; discount: string; percent: boolean; note: string;
};
const PARKED_KEY = "hp_parked";
const readParked = (): Parked[] => { try { return JSON.parse(localStorage.getItem(PARKED_KEY) ?? "[]") as Parked[]; } catch { return []; } };
const writeParked = (list: Parked[]) => { try { localStorage.setItem(PARKED_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ } };

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-500 shadow-sm">{children}</kbd>;
}

/**
 * Point-of-sale terminal: product catalogue (search, barcode, categories) on the left,
 * the receipt with customer, discount and payment (cash given → change, card, mixed, credit) on the right.
 */
export function PosTerminal({ onSold, fill = false, scanner = false }: {
  onSold?: () => void;
  /** fill the parent's height (Windows kassa) */
  fill?: boolean;
  /** Windows kassa, "Cədvəl" view: barcode line on top, the receipt as a full-width table, function keys and totals below */
  scanner?: boolean;
}) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  // çəki ilə satılan mal (kq / qram): the weight window; `line` = changing a line already in the receipt
  const [weigh, setWeigh] = useState<{ product: Product; line?: boolean } | null>(null);
  const [freeOpen, setFreeOpen] = useState(false);
  // where an item that ran out here can still be found (owner's other branches)
  const branchStock = useBranchStock();
  // IMEI / seriya: the numbers window for a product that asks for them
  const [serialFor, setSerialFor] = useState<Product | null>(null);
  const [customer, setCustomer] = useState<Party | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);
  const [discount, setDiscount] = useState("");
  const [bonusInput, setBonusInput] = useState("");
  // Qarışıq: cash is worked out from the card and bonus parts until the cashier types it
  const [cashManual, setCashManual] = useState(false);
  // a bonus card found by phone (no card at hand): its bonus is spent only after the SMS code
  const [byPhone, setByPhone] = useState<{ cardId: string } | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  // Top 2 (pərakəndə) is the till's normal price; the cashier switches to Top 1 (topdan) for a wholesale sale
  const [level, setLevel] = useState<"RETAIL" | "WHOLESALE">("RETAIL");
  const priceOf = useCallback((p: Product, lv: "RETAIL" | "WHOLESALE") =>
    (lv === "WHOLESALE" && p.wholesalePrice != null ? p.wholesalePrice : p.salePrice), []);
  const [percent, setPercent] = useState(false);
  const [mode, setMode] = useState<PayMode>("cash");
  const [given, setGiven] = useState("");
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sale: Sale; change: number; offline?: boolean } | null>(null);
  // taksit right after a sale on credit: the sale's customer and the credit part
  const [taksit, setTaksit] = useState<{ customerId: string; customerName: string; credit: number } | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [autoPrint, setAutoPrint] = useState(true);
  useEffect(() => {
    try { setAutoPrint(window.localStorage.getItem(AUTO_PRINT_KEY) !== "false"); } catch { /* storage blocked */ }
  }, []);
  const toggleAutoPrint = (v: boolean) => {
    setAutoPrint(v);
    try { window.localStorage.setItem(AUTO_PRINT_KEY, String(v)); } catch { /* storage blocked */ }
  };
  const searchRef = useRef<HTMLInputElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const [showKeys, setShowKeys] = useState(false);
  // "Cədvəl" view: how many of the next scanned item, the last item rung up, the row in focus, the product list, the clock
  const [scanQty, setScanQty] = useState("1");
  const [last, setLast] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  // the product list under the barcode field: ↑/↓ move this highlight, Enter adds the highlighted product
  const [hi, setHi] = useState(-1);
  const [parkedOpen, setParkedOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [paper, setPaper] = useState<"80" | "58">("80");
  const [footer, setFooter] = useState("Təşəkkür edirik!");
  useEffect(() => { const r = receiptSettings(); setPaper(r.paper); setFooter(r.footer); }, []);
  // Toxunma ekranı rejimi: bigger product tiles and an on-screen number pad for touch-screen tills
  const [touch, setTouch] = useState(false);
  useEffect(() => { try { setTouch(localStorage.getItem("hp_touch") === "1"); } catch { /* ignore */ } }, []);
  const toggleTouch = (on: boolean) => { setTouch(on); try { localStorage.setItem("hp_touch", on ? "1" : "0"); } catch { /* ignore */ } };
  const [lockMin, setLockMin] = useState(5);
  useEffect(() => { setLockMin(lockMinutes()); }, []);
  // Windows kassa extras (only when the app supports them)
  const [autoStart, setAutoStart] = useState<boolean | null>(null);
  const [drawerAuto, setDrawerAuto] = useState(false);
  useEffect(() => {
    const d = desktop();
    d?.getAutoStart?.().then(setAutoStart).catch(() => undefined);
    d?.getDrawerAuto?.().then(setDrawerAuto).catch(() => undefined);
  }, []);

  const { me, isOwner, can } = useAuth();
  // a cashier may raise or lower a line's price only with the owner's permission (the owner always may)
  const mayPrice = can("TILL_LINE_EDIT");
  // discounts (a product's line or the whole receipt) also need the owner's permission; the customer's own
  // standing discount (from their card) is applied for everyone
  const mayDiscount = can("TILL_DISCOUNT");
  const noDiscount = "Endirim etmək üçün mağaza sahibinin icazəsi lazımdır";
  const mayConfigure = isOwner || can("TILL_SETTINGS");
  // more till actions the owner hands out one by one (the server checks the ones it can see)
  const mayVoid = can("TILL_VOID");
  const noVoid = "Malı çekdən silmək üçün mağaza sahibinin icazəsi lazımdır";
  const mayCredit = can("SALES_CREDIT");
  const noCredit = "Borca satmaq üçün mağaza sahibinin icazəsi lazımdır";
  const mayDrawer = can("TILL_DRAWER");
  const mayReprint = can("TILL_REPRINT");
  const app = desktop();
  const [pending, setPending] = useState(0);
  const [printers, setPrinters] = useState<{ name: string; isDefault: boolean }[]>([]);
  const [printer, setPrinterState] = useState<string | null>(null);
  useEffect(() => {
    if (!app) return;
    app.pending().then((p) => setPending(p.count)).catch(() => undefined);
    app.getPrinters().then(setPrinters).catch(() => undefined);
    app.getPrinter().then(setPrinterState).catch(() => undefined);
    return app.onPendingChange(setPending);
  }, [app]);

  const loadProducts = useCallback(() => {
    api<Product[]>("/api/products?active=true")
      .then((l) => setProducts(cached(PRODUCTS_CACHE, l)))
      .catch(() => setProducts(cached<Product[]>(PRODUCTS_CACHE) ?? []));
  }, []);
  useEffect(() => {
    loadProducts();
    api<Party[]>("/api/customers")
      .then((l) => setCustomers(cached(CUSTOMERS_CACHE, l) ?? []))
      .catch(() => setCustomers(cached<Party[]>(CUSTOMERS_CACHE) ?? []));
  }, [loadProducts]);

  /** Desktop app: silent print on the chosen printer; browser: the PDF receipt with the print dialog. */
  const printSale = useCallback((sale: Sale, change = 0, offline = false) => {
    const d = desktop();
    if (d) {
      void printOnTill(d, receiptHtml(sale, { name: me?.storeName ?? null }, { change, offline })).then(setPrintError);
      return;
    }
    if (!offline) void printReceipt(sale.id);
  }, [me?.storeName]);

  /** Sends the customer a link to this sale's receipt (opens without signing in) over WhatsApp. */
  async function shareReceipt(sale: Sale) {
    try {
      const { url } = await api<{ url: string }>(`/api/sales/${sale.id}/share-link`);
      const phone = customers.find((c) => c.id === sale.customerId)?.phone ?? null;
      const text = `${me?.storeName ?? "Mağaza"} — çekiniz ${sale.number}: ${formatMoney(sale.total)}
${url}
Təşəkkür edirik!`;
      window.open(waLink(phone, text) ?? `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Çek linki alınmadı");
    }
  }

  const categories = useMemo(() => {
    const m = new Map<string, string>();
    (products ?? []).forEach((p) => p.categoryId && p.categoryName && m.set(p.categoryId, p.categoryName));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "az"));
  }, [products]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products ?? [])
      .filter((p) => !category || p.categoryId === category)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || (p.barcode ?? "").toLowerCase().includes(q))
      // in stock first, then by name; finished goods go to the end
      .sort((a, b) => Number(a.stockQty <= 0) - Number(b.stockQty <= 0) || a.name.localeCompare(b.name, "az"))
      .slice(0, 60);
  }, [products, search, category]);

  const inCart = (id: string) => cart.find((l) => l.product.id === id);

  const add = useCallback((p: Product, qty = 1) => {
    setCart((c) => {
      const i = c.findIndex((l) => l.product.id === p.id);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, quantity: qtyText(num(l.quantity) + qty) } : l));
      return [...c, { product: p, quantity: qtyText(qty), price: String(priceOf(p, level)), discount: "" }];
    });
    setFlash(p.id);
    setLast(p.id);
    setSelected(p.id);
    setTimeout(() => setFlash((f) => (f === p.id ? null : f)), 600);
    setError(null);
  }, [level, priceOf]);

  /** Sərbəst məbləğ: a line of its own (name + amount) on the store's free-amount product; works offline once loaded. */
  async function addFree(name: string, amount: number, qty: number) {
    let base: Product | null = null;
    try {
      base = await api<Product>("/api/products/free-item");
      try { localStorage.setItem("hp_free_item", JSON.stringify(base)); } catch { /* ignore */ }
    } catch {
      try { base = JSON.parse(localStorage.getItem("hp_free_item") ?? "null") as Product | null; } catch { base = null; }
    }
    if (!base) { setError("Sərbəst məbləğ üçün internet lazımdır (ilk dəfə)"); return; }
    const copy: Product = { ...base, id: `free:${crypto.randomUUID()}`, name, salePrice: amount, wholesalePrice: null, stockQty: 1e9, unit: "ədəd" };
    setCart((c) => [...c, { product: copy, quantity: String(qty), price: String(amount), discount: "", freeOf: base.id }]);
    setError(null);
  }

  /** A tap or a scan: goods sold by weight ask for the weight, the rest go in one by one. */
  const pick = useCallback((p: Product, qty = 1) => {
    if (p.trackSerial) setSerialFor(p);
    else if (isMeasured(p.unit)) setWeigh({ product: p });
    else add(p, qty);
  }, [add]);
  /** "Cədvəl" view: the quantity typed beside the barcode is for the next item only. */
  const takeQty = () => {
    const n = num(scanQty);
    if (scanner) setScanQty("1");
    return n > 0 ? n : 1;
  };

  // Onlayn sifariş → kassa: /satis?order=<id> puts the order's goods into the receipt; the sale closes the order
  const orderRef = useRef<{ id: string; number: string } | null>(null);
  useEffect(() => {
    if (!products || orderRef.current) return;
    const id = new URLSearchParams(window.location.search).get("order");
    if (!id) return;
    type OnlineOrder = { id: string; number: string; customerName: string; customerPhone: string; items: { productId: string | null; quantity: number }[] };
    api<OnlineOrder[]>("/api/online-orders").then((list) => {
      const o = list.find((x) => x.id === id);
      if (!o) return;
      orderRef.current = { id: o.id, number: o.number };
      o.items.forEach((it) => {
        const p = products.find((pp) => pp.id === it.productId);
        if (p) add(p, Number(it.quantity));
      });
      setNote(`Onlayn sifariş ${o.number} · ${o.customerName} ${o.customerPhone}`);
      window.history.replaceState(null, "", "/satis");
    }).catch(() => undefined);
  }, [products, add]);

  /** Switching Top 1 / Top 2 re-prices everything already in the receipt. */
  function switchLevel(lv: "RETAIL" | "WHOLESALE") {
    setLevel(lv);
    setCart((c) => c.map((l) => ({ ...l, price: String(priceOf(l.product, lv)) })));
  }

  const setQty = (id: string, q: number) => {
    // taking a product off the receipt needs the owner's permission (the classic way to pocket a sale)
    if (q <= 0 && !mayVoid) { setError(noVoid); return; }
    setCart((c) => (q <= 0 ? c.filter((l) => l.product.id !== id) : c.map((l) => (l.product.id === id ? { ...l, quantity: qtyText(q) } : l))));
  };
  const patch = (id: string, v: Partial<Line>) => setCart((c) => c.map((l) => (l.product.id === id ? { ...l, ...v } : l)));

  // Enter: exact barcode / code (scanner) adds at once; otherwise the only match
  async function onSearchEnter(e: FormEvent) {
    e.preventDefault();
    const listOpen = browse || (search.trim() !== "" && !/^\d+$/.test(search.trim()));
    if (scanner && listOpen && hi >= 0 && visible[hi]) {
      const p = visible[hi];
      if (p.stockQty > 0) { pick(p, takeQty()); setSearch(""); setBrowse(false); setHi(-1); }
      return;
    }
    const q = cleanCode(search);
    if (!q) return;
    const exact = (products ?? []).find((p) => p.barcode === q || p.code.toLowerCase() === q.toLowerCase())
      ?? (products ?? []).find((p) => sameBarcode(p.barcode, q));
    if (exact) { pick(exact, takeQty()); setSearch(""); setBrowse(false); return; }
    // a bonus card (the customer's code, e.g. HP-000123) or the customer's phone picks the customer
    const digits = q.replace(/\D/g, "");
    const card = customers.find((c) => (c.code && c.code.toLowerCase() === q.toLowerCase())
      || (digits.length >= 9 && (c.phone ?? "").replace(/\D/g, "").endsWith(digits.slice(-9))));
    if (card) { pickCustomer(card); setSearch(""); return; }
    if (/^HP-?\d{3,}$/i.test(q)) {
      try {
        const m = await api<PhoneMatch>(`/api/loyalty-cards/by-number/${encodeURIComponent(q)}`);
        if (!m.active) { setError(`${m.number} bonus kartı bloklanıb`); return; }
        pickCustomer(partyFromCard(m, customers)); setSearch(""); return;
      } catch (e) {
        setError(e instanceof ApiError ? e.message : `“${q}” tapılmadı`); return;
      }
    }
    // scale label (tərəzi barkodu): 2X PPPPP WWWWW C — product code (PLU) and weight in grams
    const weighed = /^2\d(\d{5})(\d{5})\d$/.exec(q);
    if (weighed) {
      const plu = weighed[1];
      const p = (products ?? []).find((x) => x.code === plu || x.barcode === plu || x.code.replace(/\D/g, "").replace(/^0+/, "") === plu.replace(/^0+/, ""));
      const kg = Number(weighed[2]) / 1000;
      if (p && kg > 0) { add(p, unitKind(p.unit) === "g" ? kg * 1000 : kg); setSearch(""); return; }
    }
    try {
      pick(await api<Product>(`/api/products/by-code/${encodeURIComponent(q)}`), takeQty());
      setSearch("");
    } catch {
      if (visible.length === 1) { pick(visible[0], takeQty()); setSearch(""); setBrowse(false); }
      else setError(`“${q}” tapılmadı`);
    }
  }

  /* ---------- totals ---------- */
  const lines = cart.map((l) => {
    const gross = num(l.quantity) * num(l.price);
    const d = l.discount.trim();
    const disc = r2(Math.min(gross, d.endsWith("%") ? (gross * Math.min(100, num(d.slice(0, -1)))) / 100 : num(d)));
    return { ...l, disc, total: r2(Math.max(0, gross - disc)) };
  });
  const subtotal = r2(lines.reduce((s, l) => s + l.total, 0));
  const discountAmount = r2(Math.min(subtotal, percent ? (subtotal * Math.min(100, num(discount))) / 100 : num(discount)));
  // the bonus is spent without an SMS code, also for a card found by phone (the code is only for activating the card)
  const bonusAvailable = customer?.bonusBalance ?? 0;

  function pickByPhone(m: PhoneMatch) {
    pickCustomer(partyFromCard(m, customers));
    setByPhone({ cardId: m.cardId });
    setPhoneOpen(false);
    setError(null);
  }
  const bonusAmount = r2(Math.max(0, Math.min(num(bonusInput), bonusAvailable, subtotal - discountAmount)));
  const total = r2(Math.max(0, subtotal - discountAmount - bonusAmount));
  // pieces only: 1,25 kq of tomatoes is one item, not 1,25
  const itemCount = lines.reduce((s, l) => s + (isMeasured(l.product.unit) ? 1 : num(l.quantity)), 0);

  // Müştəri ekranı: a second window (second monitor) shows the customer what is being rung up
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("hesabpro-customer-display");
    ch.postMessage(done
      ? { kind: "done", store: me?.storeName ?? "", total: done.sale.total, change: done.change }
      : {
          kind: "cart", store: me?.storeName ?? "", subtotal, discount: r2(discountAmount + bonusAmount), total,
          lines: lines.map((l) => ({ name: l.product.name, quantity: num(l.quantity), price: num(l.price), total: l.total })),
        });
    ch.close();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, discountAmount, bonusAmount, total, done]);

  let paidCash = 0, paidCard = 0, change = 0;
  // the bonus card pays the whole receipt: nothing left for cash or card
  const bonusCovers = bonusAmount > 0 && total <= 0.004;
  const payable = r2(Math.max(0, subtotal - discountAmount)); // before the bonus
  if (bonusCovers && mode !== "mixed") {
    // nothing to take
  } else if (mode === "cash") {
    const g = given.trim() === "" ? total : num(given);
    paidCash = Math.min(g, total);
    change = r2(Math.max(0, g - total));
  } else if (mode === "card") {
    paidCard = total;
  } else if (mode === "mixed") {
    paidCard = num(card);
    const due = Math.max(0, total - paidCard);
    if (!cashManual) paidCash = due;
    else {
      const tendered = num(cash);
      paidCash = Math.min(tendered, due);
      change = r2(Math.max(0, tendered - due));
    }
  } else {
    paidCash = num(cash); // optional advance
  }
  paidCash = r2(paidCash);
  paidCard = r2(paidCard);
  const credit = r2(total - paidCash - paidCard);
  const over = credit < -0.004;
  const stockProblem = lines.find((l) => num(l.quantity) > l.product.stockQty);
  const needsCustomer = credit > 0.004 && !customer;
  const creditForbidden = credit > 0.004 && !mayCredit;
  const canSell = !busy && cart.length > 0 && !over && !needsCustomer && !stockProblem && !creditForbidden && total >= 0;

  /**
   * Qarışıq ödəniş: bonus card + card + cash. The cashier writes the bonus and the card part;
   * cash fills itself with what is left (7.30 − 0.30 bonus − 1.00 card = 6.00) until the cashier types it
   * (e.g. the customer hands over 10 ₼ → change).
   */
  const mixedFields = (big: boolean) => {
    const lbl = big ? "text-sm text-slate-600" : "text-xs text-slate-500";
    const box = big
      ? "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right text-xl font-semibold tabular-nums outline-none focus:border-gold-500"
      : "mt-0.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-right font-semibold tabular-nums outline-none focus:border-gold-500";
    const showBonus = !!customer && bonusAvailable > 0;
    const due = r2(Math.max(0, total - num(card)));
    return (
      <div className="space-y-2">
        <div className={cx("grid gap-2", showBonus ? "grid-cols-3" : "grid-cols-2")}>
          {showBonus && (
            <label className={lbl}>🎫 Bonus kartı
              <RestButton label="Hamısı" onClick={() => setBonusInput(String(r2(Math.min(bonusAvailable, payable))))} />
              <input value={bonusInput} inputMode="decimal" placeholder="0" aria-label="Bonus kartından"
                onChange={(e) => setBonusInput(e.target.value.replace(/[^\d.,]/g, ""))} className={cx(box, "text-emerald-700")} />
              <span className="mt-0.5 block text-[11px] text-emerald-700">balans {formatMoney(bonusAvailable)}</span>
            </label>
          )}
          <label className={lbl}>💳 Kart (₼)
            <RestButton onClick={() => setCard(String(r2(Math.max(0, total - (cashManual ? num(cash) : 0)))))} />
            <input autoFocus={big} value={card} inputMode="decimal" placeholder="0"
              onChange={(e) => setCard(e.target.value.replace(/[^\d.,]/g, ""))} className={box} />
          </label>
          <label className={lbl}>💵 Nağd (₼)
            {cashManual
              ? <RestButton label="Avto" onClick={() => { setCashManual(false); setCash(""); }} />
              : <span className="float-right text-[11px] font-semibold text-emerald-700">avto</span>}
            <input value={cashManual ? cash : due > 0 ? due.toFixed(2) : ""} inputMode="decimal" placeholder="0"
              onFocus={(e) => e.target.select()}
              onChange={(e) => { setCashManual(true); setCash(e.target.value.replace(/[^\d.,]/g, "")); }} className={box} />
          </label>
        </div>
        {!customer && <p className="text-xs text-slate-500">Bonus kartı ilə ödəmək üçün çekdə müştərini seçin.</p>}
        {bonusCovers && <p className="text-sm font-medium text-emerald-700">✓ Hamısı bonus kartı ilə ödənilir — nağd və kart lazım deyil.</p>}
        {change > 0 && (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-2.5 text-emerald-800 ring-1 ring-emerald-200">
            <span className="text-sm font-medium">Qaytarılacaq pul</span>
            <span className="font-serif text-2xl font-semibold tabular-nums">{formatMoney(change)}</span>
          </div>
        )}
        {big && credit > 0.004 && <p className={cx("text-sm", customer ? "text-amber-700" : "text-rose-700")}>{formatMoney(credit)} borca{customer ? ` — ${customer.name}` : " — əvvəlcə çekdə müştəri seçin"}</p>}
      </div>
    );
  };

  // Çeki gözlət: put the receipt aside, serve the next customer, open it again later (F3)
  const [parked, setParked] = useState<Parked[]>([]);
  useEffect(() => { setParked(readParked()); }, []);
  const saveParked = (list: Parked[]) => { setParked(list); writeParked(list); };
  const parkCurrent = (list: Parked[]): Parked[] => (cart.length === 0 ? list : [...list, {
    id: crypto.randomUUID(), at: new Date().toISOString(), total, by: me?.fullName ?? "",
    cart, customer, level, discount, percent, note,
  }]);
  const park = () => {
    if (cart.length === 0) return;
    saveParked(parkCurrent(parked));
    reset();
    setTimeout(() => searchRef.current?.focus(), 0);
  };
  const unpark = (id: string) => {
    const p = parked.find((x) => x.id === id);
    if (!p) return;
    // the receipt on screen is put aside in its place, so nothing is lost
    const rest = parkCurrent(parked.filter((x) => x.id !== id));
    reset();
    // fresh stock and prices of the goods, the cashier's own price / discount stay
    const fresh = new Map((products ?? []).map((x) => [x.id, x]));
    setCart(p.cart.map((l) => ({ ...l, product: fresh.get(l.product.id) ?? l.product })));
    setCustomer(p.customer); setLevel(p.level); setDiscount(p.discount); setPercent(p.percent); setNote(p.note); setShowNote(!!p.note);
    saveParked(rest);
  };
  const dropParked = (id: string) => {
    if (!mayVoid) { setError(noVoid); return; }
    if (window.confirm("Gözləyən çek silinsin?")) saveParked(parked.filter((x) => x.id !== id));
  };

  const reset = () => {
    setCart([]); setDiscount(""); setBonusInput(""); setLevel("RETAIL"); setPercent(false); setGiven(""); setCash(""); setCard(""); setCashManual(false); setNote(""); setShowNote(false);
    setCustomer(null); setCustomerQuery(""); setByPhone(null); setMode("cash"); setEditing(null); setError(null); setRequestId(crypto.randomUUID());
  };

  async function submit(allowOverLimit = false) {
    if (!canSell) return;
    setBusy(true);
    setError(null);
    const payload = {
          items: lines.map((l) => ({ productId: l.freeOf ?? l.product.id, quantity: l.quantity, unitPrice: l.price, discount: l.disc > 0 ? l.disc.toFixed(2) : null,
            name: l.freeOf ? l.product.name : undefined, serials: l.serials?.length ? l.serials : undefined })),
          customerId: customer?.id ?? null,
          discount: discountAmount > 0 ? discountAmount.toFixed(2) : null,
          bonusUsed: bonusAmount > 0 ? bonusAmount.toFixed(2) : null,
          priceLevel: level,
          paidCash: paidCash.toFixed(2),
          paidCard: paidCard.toFixed(2),
          note: note || null,
          clientRequestId: requestId,
          allowOverLimit: allowOverLimit || null,
    };
    try {
      let s: Sale;
      try {
        s = await api<Sale>("/api/sales", { method: "POST", json: payload });
      } catch (e) {
        const d = desktop();
        const token = getToken();
        if (!d || !token || !isNetworkError(e)) throw e;
        // no internet: the desktop app keeps the sale and sends it later (same request id = recorded once)
        await d.queueSale({ apiUrl: API_URL, token, payload, total });
        s = {
          id: requestId, number: "Oflayn", customerId: customer?.id ?? null, customerName: customer?.name ?? null, customerCode: null,
          status: "COMPLETED", subtotal, discount: r2(discountAmount + bonusAmount), total, paidCash, paidCard, creditAmount: credit,
          returnedAmount: 0, costTotal: 0, debtId: null, soldOn: "", note: note || null, createdByName: me?.fullName ?? "",
          createdAt: new Date().toISOString(), returns: [], createdBy: null, priceLevel: level, bonusUsed: bonusAmount,
          items: lines.map((l) => ({ id: l.product.id, productId: l.product.id, name: l.product.name, quantity: num(l.quantity),
            unitPrice: num(l.price), discount: l.disc, lineTotal: l.total, unitCost: 0, returnedQty: 0, unit: l.product.unit,
            serials: l.serials, warrantyMonths: l.product.warrantyMonths ?? null })),
        };
        // the stock on this computer goes down too, so the next offline sale sees it
        const left = (cached<Product[]>(PRODUCTS_CACHE) ?? []).map((p) => {
          const l = lines.find((x) => x.product.id === p.id);
          return l ? { ...p, stockQty: p.stockQty - num(l.quantity) } : p;
        });
        cached(PRODUCTS_CACHE, left);
        setDone({ sale: s, change, offline: true });
        setPayOpen(false);
        if (autoPrint) printSale(s, change, true);
        reset();
        setProducts(left);
        return;
      }
      setDone({ sale: s, change });
      // the cash drawer opens by itself after a sale with cash (Windows app, when switched on)
      if (drawerAuto && s.paidCash > 0) void desktop()?.openDrawer?.();
      if (orderRef.current) {
        api(`/api/online-orders/${orderRef.current.id}/status`, { method: "POST", json: { status: "DONE", saleId: s.id } }).catch(() => undefined);
        orderRef.current = null;
      }
      api<Party[]>("/api/customers").then((l) => setCustomers(cached(CUSTOMERS_CACHE, l) ?? [])).catch(() => undefined); // fresh bonus balances
      setPayOpen(false);
      if (autoPrint) printSale(s, change);
      reset();
      loadProducts();
      onSold?.();
    } catch (e) {
      // over the customer's borc limiti: the owner may let it through, others see why it stopped
      if (e instanceof ApiError && e.code === "CREDIT_LIMIT" && isOwner && !allowOverLimit
        && window.confirm(`${e.message}.

Limiti keçərək yenə də nisyə satılsın?`)) {
        setBusy(false);
        return submit(true);
      }
      setError(e instanceof ApiError ? e.message : "Satış alınmadı");
    } finally {
      setBusy(false);
    }
  }

  // keyboard: Boşluq (space) = ödəniş / sat, F1 help, F2 search, F4 card, F6 discount, F7 customer, F8 clear,
  // Esc clears the search. F9 still works as before.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const resetRef = useRef(reset);
  resetRef.current = reset;
  /** F6 / "Endirim": first the selected (last scanned) product's discount, pressed again the whole receipt's. */
  function discountKey() {
    if (!mayDiscount) { setError(noDiscount); return; }
    const onLine = document.activeElement instanceof HTMLElement && document.activeElement.dataset.edit === "disc";
    const line = cart.find((l) => l.product.id === selected) ?? cart[cart.length - 1];
    if (!onLine && line) {
      const el = document.querySelector<HTMLInputElement>(`[data-line="${CSS.escape(line.product.id)}"][data-edit="disc"]`);
      if (el) { el.focus(); el.select(); return; }
    }
    discountRef.current?.focus(); discountRef.current?.select();
  }
  const discountKeyRef = useRef(discountKey);
  discountKeyRef.current = discountKey;
  const parkRef = useRef(park);
  parkRef.current = park;
  const payRef = useRef({ payOpen, hasCart: cart.length > 0, done: !!done, search });
  payRef.current = { payOpen, hasCart: cart.length > 0, done: !!done, search };
  useEffect(() => {
    const openPay = (m?: PayMode) => {
      const st = payRef.current;
      if (!st.hasCart || st.done) return;
      if (m) { setMode(m); setCash(""); setCard(""); setGiven(""); }
      setError(null);
      setPayOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      const st = payRef.current;
      if (st.done && (e.key === " " || e.key === "Enter") && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        setDone(null);
        setTimeout(() => searchRef.current?.focus(), 0);
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && t !== searchRef.current));
      // A barcode scanner types like a keyboard and ends with Enter. When no text field has the focus (after a tap
      // on a product, a button, a checkbox), its characters go to the search box, so the scan still finds the product.
      const textField = !!t && (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable
        || (t.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "range", "color", "file"].includes((t as HTMLInputElement).type)));
      if (!textField && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey
          && !st.payOpen && !document.querySelector('[role="dialog"]') && searchRef.current) {
        searchRef.current.focus();
        searchRef.current.select(); // the scan replaces whatever was left in the box
        return; // the key itself lands in the search box
      }
      // Boşluq: open the payment (from the empty search box or anywhere outside a text field); in the payment
      // window Boşluq completes the sale (handled there)
      if (e.key === " " && !st.payOpen && !typing && !(t instanceof HTMLButtonElement)
          && (t !== searchRef.current || st.search.trim() === "")) {
        if (st.hasCart) { e.preventDefault(); openPay(); }
        return;
      }
      if (e.key === "F1") { e.preventDefault(); setShowKeys((v) => !v); }
      // F2: the product list opens under the barcode field (Cədvəl view), the same as the "Məhsul" key
      else if (e.key === "F2") { e.preventDefault(); setBrowse(true); setHi(0); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (e.key === "F3") { e.preventDefault(); if (!st.payOpen) parkRef.current(); }
      else if (e.key === "F4") { e.preventDefault(); if (!st.payOpen) openPay("card"); }
      else if (e.key === "F6") { e.preventDefault(); discountKeyRef.current(); }
      else if (e.key === "F7") { e.preventDefault(); customerRef.current?.focus(); }
      else if (e.key === "F8") {
        e.preventDefault();
        if (st.hasCart && !st.payOpen && window.confirm("Çek təmizlənsin? Səbətdəki bütün mallar silinəcək.")) resetRef.current();
      }
      else if (e.key === "F9") {
        e.preventDefault();
        if (st.payOpen) void submitRef.current();
        else openPay();
      }
      else if (e.key === "Escape" && document.activeElement === searchRef.current) { setSearch(""); setBrowse(false); setHi(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Choosing a customer applies their standing discount (%) to the whole receipt. */
  function pickCustomer(c: Party | null) {
    setCustomer(c);
    setBonusInput("");
    setByPhone(null);
    if (c?.discountPercent && c.discountPercent > 0) {
      setPercent(true);
      setDiscount(String(c.discountPercent));
    }
  }

  const customerMatches = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return customers
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, "")) || (c.code ?? "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [customers, customerQuery]);

  /** Pay with one key: Nağd / Kart / Qarışıq / Borca open the payment window in that mode. */
  const payWith = (m: PayMode) => {
    if (cart.length === 0 || done) return;
    setMode(m); setCash(""); setCard(""); setGiven(""); setCashManual(false); setError(null);
    setPayOpen(true);
  };

  /**
   * "Cədvəl" view of the Windows kassa: the store's logo bar with customer, clock and cashier; the barcode line with
   * the quantity for the next item; the receipt as a full-width table; the function keys, the totals and the
   * payment keys at the bottom. Same receipt, payment, bonus and printing as the catalogue view.
   */
  /** ← / → in the empty barcode field: edit the selected (last scanned) line's quantity or price. */
  function editLine(id: string, which: "qty" | "price") {
    const el = document.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"][data-edit="${which}"]`);
    if (el instanceof HTMLInputElement) { el.focus(); el.select(); } else el?.click(); // weighed / IMEI: their window
  }
  const backToScan = (e: ReactKeyEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); searchRef.current?.focus(); }
  };

  function scannerView() {
    const lastProduct = last ? cart.find((l) => l.product.id === last)?.product ?? null : null;
    const fkey = "flex h-10 items-center justify-between gap-2 rounded-lg bg-white px-3 text-left text-[13px] font-semibold leading-tight text-navy-800 ring-1 ring-slate-200 transition hover:bg-navy-800 hover:text-white hover:ring-navy-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-navy-800";
    const keyHint = "shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500";
    const cell = "border-r border-slate-200 px-3 py-2";
    return (
      <>
        {/* top: customer and price level (clock and cashier are in the window header) */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-t-2xl border border-b-0 border-slate-200 bg-white px-3 py-2">
          <div className="relative min-w-[260px] flex-1 sm:max-w-md">
            {customer ? (
              <div className="flex h-10 items-center justify-between gap-2 rounded-xl bg-navy-50 px-3 ring-1 ring-navy-800/10">
                <span className="min-w-0 truncate text-sm font-semibold text-navy-800">
                  {customer.name}
                  <span className="ml-2 text-xs font-normal text-slate-500">{[customer.code, bonusAvailable > 0 ? `bonus ${formatMoney(bonusAvailable)}` : null, customer.openBalance > 0 ? `borc ${formatMoney(customer.openBalance)}` : null].filter(Boolean).join(", ")}</span>
                </span>
                <button type="button" onClick={() => pickCustomer(null)} className="text-slate-400 hover:text-rose-600" aria-label="Müştərini çıxar">✕</button>
              </div>
            ) : (
              <>
                <input ref={customerRef} value={customerQuery}
                  onChange={(e) => { setCustomerQuery(e.target.value); setCustomerOpen(true); }}
                  onFocus={() => setCustomerOpen(true)} onBlur={() => setTimeout(() => setCustomerOpen(false), 150)}
                  placeholder="Pərakəndə müştəri (F7: ad, telefon, kart)" aria-label="Müştəri"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-navy-800 outline-none focus:border-gold-500 focus:bg-white" />
                {customerOpen && customerMatches.length > 0 && (
                  <ul className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {customerMatches.map((c) => (
                      <li key={c.id}>
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { pickCustomer(c); setCustomerQuery(""); setCustomerOpen(false); searchRef.current?.focus(); }}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50">
                          <span className="min-w-0 truncate"><span className="font-medium text-navy-800">{c.name}</span> <span className="text-xs text-slate-400">{c.code}</span></span>
                          {c.openBalance > 0 && <span className="shrink-0 text-xs text-rose-600">{formatMoney(c.openBalance)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <select value={level} onChange={(e) => switchLevel(e.target.value as "RETAIL" | "WHOLESALE")} aria-label="Qiymət növü"
            className={cx("h-10 rounded-xl border px-3 text-sm font-semibold outline-none focus:border-gold-500",
              level === "WHOLESALE" ? "border-gold-500 bg-gold-500/15 text-navy-900" : "border-slate-200 bg-white text-navy-800")}>
            <option value="RETAIL">Pərakəndə qiymət</option>
            <option value="WHOLESALE">Topdan qiymət</option>
          </select>
        </div>

        {/* barcode line */}
        <div className="relative flex shrink-0 flex-wrap items-center gap-2 border border-b-0 border-slate-200 bg-white px-3 pb-2">
          <form onSubmit={onSearchEnter} className="relative w-full max-w-md">
            <input ref={searchRef} autoFocus value={search}
              onChange={(e) => { setSearch(e.target.value); setError(null); setHi(-1); }}
              onFocus={() => search.trim() && setBrowse(true)}
              onKeyDown={(e) => {
                const listOpen = (browse || (search.trim() !== "" && !/^\d+$/.test(search.trim()))) && visible.length > 0;
                if (listOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                  e.preventDefault();
                  setHi((h) => (e.key === "ArrowDown" ? Math.min(visible.length - 1, h + 1) : Math.max(0, h - 1)));
                  return;
                }
                if (search !== "" || listOpen || lines.length === 0) return;
                const at = Math.max(0, lines.findIndex((l) => l.product.id === selected));
                if (e.key === "ArrowLeft" || (e.key === "ArrowRight" && mayPrice)) {
                  e.preventDefault();
                  editLine(lines[at].product.id, e.key === "ArrowLeft" ? "qty" : "price");
                } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  setSelected(lines[Math.min(lines.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))].product.id);
                }
              }}
              // closes only when the focus really left the field (the "Məhsul" key and F2 bring it straight back)
              onBlur={() => setTimeout(() => { if (document.activeElement !== searchRef.current) setBrowse(false); }, 150)}
              placeholder="Barkodu oxudun və ya məhsul adı yazın"
              aria-label="Barkod və ya məhsul"
              className="h-11 w-full rounded-xl border-2 border-navy-800/15 bg-white px-3 text-base text-navy-800 outline-none focus:border-gold-500" />
            {(browse || (search.trim() !== "" && !/^\d+$/.test(search.trim()))) && visible.length > 0 && (
              <ul className="absolute left-0 right-0 z-30 mt-1 max-h-[50vh] overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                {visible.map((p, idx) => {
                  const out = p.stockQty <= 0;
                  return (
                    <li key={p.id} ref={idx === hi ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}>
                      <button type="button" disabled={out} onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { pick(p, takeQty()); setSearch(""); setBrowse(false); searchRef.current?.focus(); }}
                        className={cx("grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50", idx === hi && "bg-navy-800/10")}>
                        <span className="min-w-0 truncate font-medium text-navy-800">{p.name}<span className="ml-2 font-mono text-xs font-normal text-slate-400">{p.barcode ?? p.code}</span></span>
                        <span className={cx("text-xs", out ? "text-rose-600" : "text-slate-500")}>{out ? "bitib" : `${qtyText(p.stockQty)} ${p.unit}`}</span>
                        <span className="w-24 text-right font-semibold tabular-nums text-navy-800">{formatMoney(priceOf(p, level))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </form>
          <label className="flex h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white pl-3 text-xs text-slate-500" title="Növbəti məhsuldan neçə ədəd">
            Say
            <input value={scanQty} inputMode="decimal" aria-label="Növbəti məhsulun sayı"
              onChange={(e) => setScanQty(e.target.value.replace(/[^\d.,]/g, ""))}
              onFocus={(e) => e.target.select()}
              className="h-full w-16 rounded-r-xl bg-transparent pr-3 text-right text-base font-semibold tabular-nums text-navy-800 outline-none" />
          </label>
          {lastProduct && (
            <span className="min-w-0 truncate text-sm font-semibold text-navy-800">
              {lastProduct.name}
              <span className={cx("ml-3 font-medium", lastProduct.stockQty - num(cart.find((l) => l.product.id === lastProduct.id)?.quantity ?? "0") < 0 ? "text-rose-600" : "text-slate-500")}>
                Qalıq: {qtyText(lastProduct.stockQty)} {lastProduct.unit}
              </span>
            </span>
          )}
          {level === "WHOLESALE" && <span className="ml-auto rounded-lg bg-gold-500/15 px-2.5 py-1 text-xs font-semibold text-navy-900">Topdan satış</span>}
        </div>

        {/* the receipt as a table */}
        <div className="min-h-0 flex-1 overflow-auto border border-slate-200 bg-white">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-12" /><col /><col className="w-44" /><col className="w-40" /><col className="w-32" /><col className="w-28" /><col className="w-32" /><col className="w-12" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-slate-50 text-left text-[13px] font-semibold text-navy-800">
              <tr className="border-b border-slate-200">
                <th className={cell}>№</th><th className={cell}>Məhsulun adı</th><th className={cell}>Barkod</th>
                <th className={cx(cell, "text-center")}>Miqdar</th><th className={cx(cell, "text-right")}>Qiymət</th>
                <th className={cx(cell, "text-right")}>Endirim</th><th className={cx(cell, "text-right")}>Cəmi</th><th className="px-2 py-2"><span className="sr-only">Sil</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const id = l.product.id;
                const weighed = isMeasured(l.product.unit);
                const short = num(l.quantity) > l.product.stockQty;
                const on = selected === id;
                return (
                  <tr key={id} onClick={() => setSelected(id)}
                    className={cx("border-b border-slate-100", on ? "bg-navy-800/[0.06]" : "hover:bg-slate-50", flash === id && "bg-gold-500/15")}>
                    <td className={cx(cell, "tabular-nums text-slate-500", on && "border-l-4 border-l-gold-500")}>{i + 1}</td>
                    <td className={cell}>
                      <p className="truncate font-medium text-navy-800">{l.product.name}</p>
                      {short && <p className="text-xs text-rose-600">anbarda {weighed ? qtyWithUnit(l.product.stockQty, l.product.unit) : qtyText(l.product.stockQty)}</p>}
                      {l.serials && l.serials.length > 0 && <p className="truncate font-mono text-[11px] text-slate-400">{l.serials.join(", ")}</p>}
                    </td>
                    <td className={cx(cell, "truncate font-mono text-xs text-slate-500")}>{l.product.barcode ?? l.product.code}</td>
                    <td className={cell}>
                      {l.product.trackSerial ? (
                        <button type="button" data-line={id} data-edit="qty" onClick={() => setSerialFor(l.product)} className="w-full rounded-lg border border-slate-200 py-1 text-xs font-semibold text-navy-800 hover:border-gold-500">IMEI: {l.serials?.length ?? 0}</button>
                      ) : weighed ? (
                        <button type="button" data-line={id} data-edit="qty" onClick={() => setWeigh({ product: l.product, line: true })} className="w-full rounded-lg border border-slate-200 py-1 font-semibold tabular-nums text-navy-800 hover:border-gold-500">{qtyWithUnit(num(l.quantity), l.product.unit)}</button>
                      ) : (
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" onClick={() => setQty(id, num(l.quantity) - 1)} aria-label="Azalt" className="h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:border-gold-500">−</button>
                          <input value={l.quantity} aria-label="Miqdar" inputMode={unitKind(l.product.unit) === "piece" ? "numeric" : "decimal"}
                            data-line={id} data-edit="qty" onFocus={(e) => { setSelected(id); e.target.select(); }} onKeyDown={backToScan}
                            onChange={(e) => patch(id, { quantity: unitKind(l.product.unit) === "piece" ? e.target.value.replace(/\D/g, "") : e.target.value })}
                            className="h-7 w-14 rounded-md border border-slate-200 text-center font-semibold tabular-nums outline-none focus:border-gold-500" />
                          <button type="button" onClick={() => setQty(id, num(l.quantity) + 1)} aria-label="Artır" className="h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:border-gold-500">+</button>
                        </div>
                      )}
                    </td>
                    <td className={cell}>
                      <input value={l.price} aria-label="Qiymət" inputMode="decimal" onChange={(e) => patch(id, { price: e.target.value })} readOnly={!mayPrice} tabIndex={mayPrice ? undefined : -1}
                        title={mayPrice ? undefined : "Qiyməti dəyişmək üçün mağaza sahibinin icazəsi lazımdır"}
                        data-line={id} data-edit="price" onFocus={(e) => { setSelected(id); e.target.select(); }} onKeyDown={backToScan}
                        className="h-7 w-full rounded-md border border-transparent bg-transparent text-right tabular-nums text-navy-800 outline-none hover:border-slate-200 focus:border-gold-500 focus:bg-white" />
                    </td>
                    <td className={cell}>
                      <input value={l.discount} aria-label="Sətir endirimi" placeholder="0" onChange={(e) => patch(id, { discount: e.target.value })}
                        readOnly={!mayDiscount} tabIndex={mayDiscount ? undefined : -1} title={mayDiscount ? "Məbləğ (₼) və ya faiz, məsələn 10%" : noDiscount}
                        data-line={id} data-edit="disc" onFocus={(e) => { setSelected(id); e.target.select(); }} onKeyDown={backToScan}
                        className="h-7 w-full rounded-md border border-transparent bg-transparent text-right tabular-nums text-rose-600 outline-none placeholder:text-slate-300 hover:border-slate-200 focus:border-gold-500 focus:bg-white" />
                    </td>
                    <td className={cx(cell, "text-right font-semibold tabular-nums text-navy-800")}>{formatMoney(l.total)}</td>
                    <td className="px-2 text-center">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setQty(id, 0); }} aria-label={`${l.product.name} sil`} className="rounded-md p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700">✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {cart.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <svg viewBox="0 0 24 24" className="mb-3 h-12 w-12 text-slate-300" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true"><path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14" /></svg>
              <p className="font-semibold text-slate-500">Satışa başlamaq üçün barkodu oxudun</p>
              <p className="mt-1 text-sm text-slate-400">Məhsulu adla tapmaq üçün F2</p>
            </div>
          )}
        </div>

        {/* counts, parked receipts, offline sales, errors */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-8 gap-y-1 border border-t-0 border-slate-200 bg-slate-50 px-4 py-1.5 text-sm">
          <span className="text-slate-600">Çeşid: <b className="tabular-nums text-navy-800">{cart.length}</b></span>
          <span className="text-slate-600">Məhsul sayı: <b className="tabular-nums text-navy-800">{qtyText(itemCount)}</b></span>
          {parked.length > 0 && <span className="text-amber-700">Gözləyən çek: <b>{parked.length}</b></span>}
          {app && pending > 0 && (
            <button type="button" onClick={() => void app.syncNow()} className="font-medium text-amber-700 underline-offset-2 hover:underline">
              {pending} satış serverə göndərilməyib, indi göndər
            </button>
          )}
          {showNote && (
            <input autoFocus value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Çekə qeyd"
              className="h-8 min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-gold-500" />
          )}
        </div>
        {error && <div className="shrink-0 pt-2"><Alert>{error}</Alert></div>}
        {showKeys && (
          <div className="mt-2 grid shrink-0 grid-cols-3 gap-x-6 gap-y-1.5 rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-200 lg:grid-cols-5">
            {([["Boşluq", "Nağd ödəniş"], ["F2", "Məhsul axtar"], ["F3", "Çeki gözlət"], ["F4", "Kartla ödə"], ["F6", "Endirim"], ["F7", "Müştəri"], ["F8", "Çeki təmizlə"], ["F9", "Ödəniş"], ["Esc", "Axtarışı sil"], ["F1", "Bu siyahı"]] as const).map(([k, l]) => (
              <span key={k} className="flex items-center gap-2"><Kbd>{k}</Kbd>{l}</span>
            ))}
          </div>
        )}

        {/* function keys, totals, payment keys */}
        <div className="mt-2 grid shrink-0 items-start gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)_220px]">
          <div className="relative grid grid-cols-3 gap-2 sm:grid-cols-4">
            <button type="button" className={fkey} onClick={() => { setBrowse(true); searchRef.current?.focus(); searchRef.current?.select(); }}>Məhsul<span className={keyHint}>F2</span></button>
            <button type="button" className={fkey} disabled={cart.length === 0} onClick={park}>Gözlət<span className={keyHint}>F3</span></button>
            <button type="button" className={fkey} disabled={parked.length === 0} onClick={() => setParkedOpen((v) => !v)}>Gözləyənlər<span className={keyHint}>{parked.length}</span></button>
            <button type="button" className={fkey} onClick={() => customerRef.current ? customerRef.current.focus() : pickCustomer(null)}>Müştəri<span className={keyHint}>F7</span></button>
            <button type="button" className={fkey} onClick={() => setPhoneOpen(true)}>Bonus kartı<span className={keyHint}>telefonla</span></button>
            <button type="button" className={fkey} onClick={discountKey}>Endirim<span className={keyHint}>F6</span></button>
            <button type="button" className={fkey} onClick={() => setFreeOpen(true)}>Sərbəst məbləğ<span className={keyHint}>barkodsuz</span></button>
            <button type="button" className={fkey} onClick={() => switchLevel(level === "RETAIL" ? "WHOLESALE" : "RETAIL")}>{level === "RETAIL" ? "Topdan" : "Pərakəndə"}<span className={keyHint}>qiymət</span></button>
            <button type="button" className={fkey} onClick={() => setShowNote((v) => !v)}>Qeyd<span className={keyHint}>çekə</span></button>
            {app?.openDrawer && mayDrawer ? <button type="button" className={fkey} onClick={() => void app.openDrawer?.()}>Qutunu aç<span className={keyHint}>pul qutusu</span></button> : null}
            {app?.openCustomerDisplay ? <button type="button" className={fkey} onClick={() => void app.openCustomerDisplay?.()}>Müştəri ekranı<span className={keyHint}>2-ci monitor</span></button> : null}
            <button type="button" className={fkey} onClick={() => setShowKeys((v) => !v)}>Qısayollar<span className={keyHint}>F1</span></button>
            {parkedOpen && parked.length > 0 && (
              <div className="absolute bottom-full left-0 z-30 mb-2 w-[min(520px,100%)] rounded-xl border border-amber-200 bg-white p-2 shadow-xl">
                {parked.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-amber-50">
                    <button type="button" onClick={() => { unpark(p.id); setParkedOpen(false); }} className="flex-1 text-left text-sm text-navy-800">
                      #{i + 1}, {new Date(p.at).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })}: <b className="tabular-nums">{formatMoney(p.total)}</b>
                      <span className="text-slate-500"> ({p.cart.length} məhsul{p.customer ? `, ${p.customer.name}` : ""})</span>
                    </button>
                    <button type="button" onClick={() => dropParked(p.id)} aria-label="Gözləyən çeki sil" className="rounded-md px-2 py-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl bg-white text-sm ring-1 ring-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2"><span className="text-slate-600">Məbləğ</span><span className="font-semibold tabular-nums text-navy-800">{formatMoney(subtotal)}</span></div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-1.5">
              <span className="text-slate-600">Endirim</span>
              <span className="flex items-center gap-1.5">
                <input ref={discountRef} value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Ümumi endirim"
                  readOnly={!mayDiscount} title={mayDiscount ? undefined : noDiscount} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); searchRef.current?.focus(); } }}
                  className="h-8 w-20 rounded-lg border border-slate-200 px-2 text-right tabular-nums outline-none focus:border-gold-500" />
                <span className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {[false, true].map((pc) => (
                    <button key={String(pc)} type="button" disabled={!mayDiscount} onClick={() => setPercent(pc)} className={cx("rounded-md px-2 py-1 text-xs font-semibold", percent === pc ? "bg-navy-800 text-white" : "text-slate-500")}>{pc ? "%" : "₼"}</button>
                  ))}
                </span>
                <span className="w-20 text-right tabular-nums text-rose-600">{discountAmount > 0 ? `−${formatMoney(discountAmount)}` : formatMoney(0)}</span>
              </span>
            </div>
            {bonusAvailable > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-1.5">
                <span className="text-slate-600">Bonus <span className="text-xs text-emerald-700">({formatMoney(bonusAvailable)})</span></span>
                <span className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setBonusInput(String(r2(Math.min(bonusAvailable, payable))))} className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">Hamısı</button>
                  <input value={bonusInput} onChange={(e) => setBonusInput(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Bonusdan istifadə"
                    className="h-8 w-20 rounded-lg border border-slate-200 px-2 text-right tabular-nums outline-none focus:border-gold-500" />
                </span>
              </div>
            )}
            <div className="flex items-center justify-between bg-navy-800 px-4 py-2.5 text-white">
              <span className="text-sm font-semibold">{bonusAmount > 0 ? "Qalan ödəniş" : "Yekun"}</span>
              <span className="font-serif text-3xl font-semibold tabular-nums text-gold-400">{formatMoney(total)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={cart.length === 0 || busy} onClick={() => payWith("cash")}
              className="col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-gold-500 px-3 text-lg font-semibold text-navy-900 shadow-sm transition hover:bg-gold-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-800 disabled:opacity-40">
              {busy ? "Saxlanılır…" : "Nağd"}<span className="text-[11px] font-medium opacity-70">Boşluq</span>
            </button>
            <button type="button" disabled={cart.length === 0 || busy} onClick={() => payWith("card")}
              className="flex h-10 items-center justify-center gap-2 rounded-xl bg-navy-800 px-3 font-semibold text-white hover:bg-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 disabled:opacity-40">Kart <span className="text-[11px] font-medium text-white/60">F4</span></button>
            <button type="button" disabled={cart.length === 0 || busy} onClick={() => payWith("mixed")}
              className="h-10 rounded-xl bg-white font-semibold text-navy-800 ring-1 ring-slate-300 hover:ring-gold-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 disabled:opacity-40">Qarışıq</button>
            <button type="button" disabled={cart.length === 0 || busy || !mayCredit} title={mayCredit ? undefined : noCredit} onClick={() => payWith("credit")}
              className="h-10 rounded-xl bg-white font-semibold text-amber-700 ring-1 ring-amber-300 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 disabled:opacity-40">Borca</button>
            <button type="button" disabled={cart.length === 0} onClick={() => { if (window.confirm("Çek ləğv edilsin? Səbətdəki bütün mallar silinəcək.")) { reset(); searchRef.current?.focus(); } }}
              className="col-span-2 h-10 rounded-xl bg-rose-600 font-semibold text-white hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-800 disabled:opacity-40 lg:col-span-1">İmtina <span className="text-[11px] font-medium text-white/70">F8</span></button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className={scanner ? "flex h-full min-h-0 flex-col" : fill ? "grid h-full min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-[minmax(0,1fr)]" : "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]"}>
      {printError && typeof document !== "undefined" && createPortal(
        <div role="alert" className="fixed inset-x-0 top-3 z-[1000] mx-auto flex w-[min(640px,calc(100%-32px))] items-start gap-3 rounded-2xl bg-rose-600 px-4 py-3 text-sm text-white shadow-xl">
          <span aria-hidden="true" className="text-lg leading-none">🖨</span>
          <span className="flex-1"><b>Çek çap olunmadı.</b> {printError}</span>
          <button type="button" onClick={() => setPrintError(null)} className="font-semibold underline">Bağla</button>
        </div>,
        document.body,
      )}
      {scanner && scannerView()}
      {!scanner && (<>
      {/* ---------------- catalogue ---------------- */}
      <section className={cx("min-w-0 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70 sm:p-5", fill && "flex min-h-0 flex-col")}>
        <form onSubmit={onSearchEnter} className="relative">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14" /></svg>
          <input
            ref={searchRef}
            autoFocus
            value={search}
            onChange={(e) => { setSearch(e.target.value); setError(null); }}
            placeholder="Məhsul adı, kod və ya barkod — skanerlə oxudun və Enter"
            aria-label="Məhsul axtar"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3.5 pl-12 pr-20 text-base text-navy-800 outline-none transition focus:border-gold-500 focus:bg-white focus:shadow-glow"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2"><Kbd>F2</Kbd></span>
        </form>
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => setFreeOpen(true)} title="Barkodu olmayan mal — məbləği yazıb satın"
            className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-navy-800 ring-1 ring-slate-200 hover:ring-gold-500">₼ Sərbəst məbləğ</button>
        </div>
        <button type="button" onClick={() => setShowKeys((v) => !v)} className="mt-2 text-xs font-medium text-slate-400 hover:text-navy-800">
          ⌨ Qısayollar <Kbd>F1</Kbd>
        </button>
        {showKeys && (
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200 sm:grid-cols-4">
            {([["Boşluq", "Ödəniş / sat"], ["F2", "Axtarış"], ["F3", "Çeki gözlət"], ["F4", "Kartla ödə"], ["F6", "Endirim"], ["F7", "Müştəri seç"], ["F8", "Çeki təmizlə"], ["Esc", "Axtarışı sil"], ["F1", "Bu siyahı"]] as const).map(([k, l]) => (
              <span key={k} className="flex items-center gap-2"><Kbd>{k}</Kbd>{l}</span>
            ))}
          </div>
        )}

        {categories.length > 0 && (
          <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
            {[["", "Hamısı"] as [string, string], ...categories].map(([id, name]) => (
              <button key={id || "all"} type="button" onClick={() => setCategory(id)}
                className={cx("shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition", category === id ? "bg-navy-800 text-white shadow" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                {name}
              </button>
            ))}
          </div>
        )}

        <div className={fill ? "-mr-2 mt-4 min-h-0 flex-1 overflow-y-auto pr-2" : "mt-4"}>
          {!products ? (
            <div className={`grid gap-3 ${touch ? "[grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]" : "[grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]"}`}>{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-100" />)}</div>
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-14 text-center text-sm text-slate-500">Məhsul tapılmadı</div>
          ) : (
            <div className={cx("grid gap-3", touch ? "[grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]" : "[grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]")}>
              {visible.map((p) => {
                const line = inCart(p.id);
                const out = p.stockQty <= 0;
                return (
                  <button key={p.id} type="button" disabled={out} onClick={() => pick(p)}
                    className={cx(
                      "group relative flex flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all duration-150",
                      out ? "cursor-not-allowed border-slate-200 opacity-50" : "border-slate-200 hover:-translate-y-0.5 hover:border-gold-500 hover:shadow-card active:scale-[0.98]",
                      flash === p.id && "ring-2 ring-gold-500",
                    )}>
                    <Thumb product={p} className={cx("w-full text-2xl", touch ? "h-32" : "h-24")} />
                    {line && <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-gold-500 px-2 text-xs font-bold text-navy-900 shadow">{qtyText(num(line.quantity))}</span>}
                    {p.oldPrice && p.oldPrice > p.salePrice && <span className="absolute left-2 top-2 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Endirim</span>}
                    <div className="flex flex-1 flex-col p-3">
                      <span className="line-clamp-2 text-sm font-medium leading-snug text-navy-800">{p.name}</span>
                      <div className="mt-auto flex items-end justify-between pt-2">
                        <span>
                          {p.oldPrice && p.oldPrice > p.salePrice && <span className="block text-[11px] text-slate-400 line-through">{formatMoney(p.oldPrice)}</span>}
                          <span className="font-serif text-base font-semibold tabular-nums text-navy-800">{formatMoney(priceOf(p, level))}</span>
                        </span>
                        <span className={cx("text-[11px] font-medium", out ? "text-rose-600" : p.lowStock ? "text-amber-600" : "text-slate-400")}>
                          {out ? "bitib" : `${qtyText(p.stockQty)} ${p.unit}`}
                        </span>
                      </div>
                      {out && (branchStock[p.id] ?? []).some((b) => b.qty > 0) && (
                        <p className="mt-1 truncate text-[11px] font-medium text-emerald-700" title={(branchStock[p.id] ?? []).filter((b) => b.qty > 0).map((b) => `${b.storeName}: ${b.qty}`).join(", ")}>
                          📍 {(branchStock[p.id] ?? []).filter((b) => b.qty > 0).map((b) => `${shortBranch(b.storeName)} ${qtyText(b.qty)}`).join(" · ")}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ---------------- receipt ---------------- */}
      <aside className={cx("flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70",
        fill ? "min-h-0 lg:h-full" : "xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)]")}>
        <header className="flex items-center justify-between bg-navy-800 px-5 py-3.5 text-white">
          <div>
            <p className="font-serif text-lg font-semibold">Çek</p>
            <p className="text-xs text-white/60">{cart.length === 0 ? "Səbət boşdur" : `${cart.length} məhsul${itemCount > 0 ? ` · ${qtyText(itemCount)} ədəd` : ""}`}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-white/10 p-0.5" role="group" aria-label="Qiymət növü">
              {([["WHOLESALE", "Top 1", "Topdan"], ["RETAIL", "Top 2", "Pərakəndə"]] as const).map(([lv, top, label]) => (
                <button key={lv} type="button" onClick={() => switchLevel(lv)} title={`${top} — ${label} qiyməti`}
                  className={cx("rounded-md px-2.5 py-1 text-xs font-semibold transition",
                    level === lv ? (lv === "WHOLESALE" ? "bg-gold-500 text-navy-900" : "bg-white text-navy-800") : "text-white/70 hover:text-white")}>
                  {top}<span className="hidden 2xl:inline"> · {label}</span>
                </button>
              ))}
            </div>
            {cart.length > 0 && (
              <button type="button" onClick={park} title="Çeki gözlət (F3) — müştəri qayıdanda yenidən açın"
                className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20">⏸ Gözlət</button>
            )}
            {cart.length > 0 && mayVoid && <button type="button" onClick={reset} className="rounded-lg px-2.5 py-1 text-xs text-white/70 hover:bg-white/10 hover:text-white">Təmizlə</button>}
          </div>
        </header>
        {parked.length > 0 && (
          <div className="flex gap-2 overflow-x-auto border-b border-amber-200 bg-amber-50 px-4 py-2">
            <span className="shrink-0 self-center text-xs font-semibold text-amber-800">⏸ Gözləyən:</span>
            {parked.map((p, i) => (
              <span key={p.id} className="flex shrink-0 items-center overflow-hidden rounded-lg bg-white text-xs ring-1 ring-amber-300">
                <button type="button" onClick={() => unpark(p.id)} title={`Aç — ${p.cart.length} məhsul${p.by ? ` · ${p.by}` : ""}`}
                  className="px-2.5 py-1.5 text-left font-medium text-navy-800 hover:bg-amber-100">
                  #{i + 1} · {new Date(p.at).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })} · <b>{formatMoney(p.total)}</b>
                  {p.customer && <span className="text-slate-500"> · {p.customer.name}</span>}
                </button>
                <button type="button" onClick={() => dropParked(p.id)} aria-label="Gözləyən çeki sil" className="px-1.5 py-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">×</button>
              </span>
            ))}
          </div>
        )}
        {level === "WHOLESALE" && (
          <p className="bg-gold-500/15 px-5 py-1.5 text-xs font-semibold text-gold-600">Topdan satış — Top 1 qiymətləri ilə</p>
        )}

        {/* customer */}
        <div className="relative border-b border-slate-100 px-5 py-3">
          {customer ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-navy-50 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy-800">{customer.name}{byPhone && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">🎫 telefonla</span>}</p>
                <p className="text-xs text-slate-500">{[customer.code, customer.phone, customer.openBalance > 0 && `borc ${formatMoney(customer.openBalance)}`,
                  customer.discountPercent ? `endirim ${customer.discountPercent}%` : null,
                  bonusAvailable > 0 ? `bonus ${formatMoney(bonusAvailable)}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              <button type="button" onClick={() => pickCustomer(null)} className="text-slate-400 hover:text-rose-600" aria-label="Müştərini çıxar">✕</button>
            </div>
          ) : (
            <>
              <input
                ref={customerRef}
                value={customerQuery}
                onChange={(e) => { setCustomerQuery(e.target.value); setCustomerOpen(true); }}
                onFocus={() => setCustomerOpen(true)}
                onBlur={() => setTimeout(() => setCustomerOpen(false), 150)}
                placeholder="Müştəri (istəyə bağlı) — ad, telefon, kod"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 pr-28 text-sm outline-none focus:border-gold-500"
              />
              <button type="button" onClick={() => setPhoneOpen(true)} title="Kart yanında deyil? Telefon nömrəsi ilə tap"
                className="absolute right-7 top-[18px] rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white shadow hover:bg-violet-700">
                🎫 Bonus kartı
              </button>
              {customerOpen && customerMatches.length > 0 && (
                <ul className="absolute left-5 right-5 z-20 mt-1 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  {customerMatches.map((c) => (
                    <li key={c.id}>
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { pickCustomer(c); setCustomerQuery(""); setCustomerOpen(false); }}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50">
                        <span className="min-w-0 truncate"><span className="font-medium text-navy-800">{c.name}</span> <span className="text-xs text-slate-400">{c.code}</span></span>
                        {c.openBalance > 0 && <span className="shrink-0 text-xs text-rose-600">{formatMoney(c.openBalance)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        {/* lines */}
        <div className="min-h-[96px] flex-1 overflow-y-auto px-3 py-2">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center text-sm text-slate-400">
              <svg viewBox="0 0 24 24" className="mb-2 h-10 w-10 text-slate-300" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true"><path d="M3 4h2l2.4 11h11.2L21 8H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" /></svg>
              Məhsula toxunun və ya barkodu oxudun
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lines.map((l) => {
                const id = l.product.id;
                const short = num(l.quantity) > l.product.stockQty;
                const weighed = isMeasured(l.product.unit);
                return (
                  <li key={id} className="px-2 py-2.5">
                    <div className="flex items-start gap-3">
                      <button type="button" onClick={() => setEditing(editing === id ? null : id)} className="min-w-0 flex-1 text-left">
                        <p className="truncate text-sm font-medium text-navy-800">{l.product.name}</p>
                        <p className="text-xs text-slate-500">
                          {weighed ? `${formatMoney(num(l.price))} / ${unitShort(l.product.unit)} × ${qtyWithUnit(num(l.quantity), l.product.unit)}` : `${formatMoney(num(l.price))} × ${l.quantity || 0}`}
                          {l.disc > 0 && <span className="text-rose-600"> · −{formatMoney(l.disc)}</span>}
                          {short && <span className="text-rose-600"> · anbarda {weighed ? qtyWithUnit(l.product.stockQty, l.product.unit) : qtyText(l.product.stockQty)}</span>}
                        </p>
                        {l.serials && l.serials.length > 0 && <p className="truncate font-mono text-[11px] text-slate-400">{l.serials.join(" · ")}</p>}
                      </button>
                      <span className="pt-0.5 text-sm font-semibold tabular-nums text-navy-800">{formatMoney(l.total)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {l.product.trackSerial ? (
                        <button type="button" onClick={() => setSerialFor(l.product)}
                          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-navy-800 hover:border-gold-500" aria-label="IMEI nömrələri">
                          📱 {l.serials?.length ?? 0} ədəd · IMEI
                        </button>
                      ) : weighed ? (
                        <button type="button" onClick={() => setWeigh({ product: l.product, line: true })}
                          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold tabular-nums text-navy-800 hover:border-gold-500" aria-label={isPoured(l.product.unit) ? "Həcmi dəyiş" : "Çəkini dəyiş"}>
                          {isPoured(l.product.unit) ? "🧪" : "⚖"} {qtyWithUnit(num(l.quantity), l.product.unit)}
                        </button>
                      ) : (
                        <>
                          <button type="button" onClick={() => setQty(id, num(l.quantity) - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-lg leading-none text-slate-600 hover:border-gold-500" aria-label="Azalt">−</button>
                          <input value={l.quantity} aria-label="Miqdar" inputMode={unitKind(l.product.unit) === "piece" ? "numeric" : "decimal"}
                            onChange={(e) => patch(id, { quantity: unitKind(l.product.unit) === "piece" ? e.target.value.replace(/\D/g, "") : e.target.value })}
                            className="h-8 w-14 rounded-lg border border-slate-200 text-center text-sm font-semibold tabular-nums outline-none focus:border-gold-500" />
                          <button type="button" onClick={() => setQty(id, num(l.quantity) + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-lg leading-none text-slate-600 hover:border-gold-500" aria-label="Artır">+</button>
                        </>
                      )}
                      <button type="button" onClick={() => setEditing(editing === id ? null : id)} className="ml-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">Qiymət / endirim</button>
                      <button type="button" onClick={() => setQty(id, 0)} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Sil">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" /></svg>
                      </button>
                    </div>
                    {editing === id && (
                      <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2">
                        <label className="text-[11px] text-slate-500">Qiymət (₼)
                          <input value={l.price} onChange={(e) => patch(id, { price: e.target.value })} readOnly={!mayPrice} title={mayPrice ? undefined : "Qiyməti dəyişmək üçün mağaza sahibinin icazəsi lazımdır"} inputMode="decimal" className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-gold-500" />
                        </label>
                        <label className="text-[11px] text-slate-500">Sətir endirimi (₼ və ya %)
                          <input value={l.discount} onChange={(e) => patch(id, { discount: e.target.value })} readOnly={!mayDiscount} title={mayDiscount ? "Məsələn 1.50 və ya 10%" : noDiscount} className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-gold-500" />
                        </label>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* totals + payment */}
        {/* totals and payment options scroll on short screens; the "Ödəniş" button below always stays in view */}
        <div className="flex min-h-0 flex-col border-t border-slate-200 bg-slate-50/60">
        <div className="min-h-0 space-y-3 overflow-y-auto px-5 pb-3 pt-4">
          <div className="flex items-center justify-between text-sm text-slate-600"><span>Ara cəmi</span><span className="tabular-nums">{formatMoney(subtotal)}</span></div>
          <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
            <span>Endirim</span>
            <div className="flex items-center gap-1.5">
              <input ref={discountRef} value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Ümumi endirim"
                  readOnly={!mayDiscount} title={mayDiscount ? undefined : noDiscount} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); searchRef.current?.focus(); } }}
                className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 text-right text-sm tabular-nums outline-none focus:border-gold-500" />
              <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                {[false, true].map((pc) => (
                  <button key={String(pc)} type="button" disabled={!mayDiscount} onClick={() => setPercent(pc)} className={cx("rounded-md px-2 py-1 text-xs font-semibold", percent === pc ? "bg-navy-800 text-white" : "text-slate-500")}>{pc ? "%" : "₼"}</button>
                ))}
              </div>
              {discountAmount > 0 && <span className="w-20 text-right tabular-nums text-rose-600">−{formatMoney(discountAmount)}</span>}
            </div>
          </div>
          {bonusAvailable > 0 && mode !== "mixed" && (
            <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
              <span>🎫 Bonus kartı ilə <span className="text-xs text-emerald-700">(balans {formatMoney(bonusAvailable)})</span></span>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setBonusInput(String(r2(Math.min(bonusAvailable, payable / 2))))}
                  className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-slate-200">Yarısı</button>
                <input value={bonusInput} onChange={(e) => setBonusInput(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Bonusdan istifadə"
                  className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 text-right text-sm tabular-nums outline-none focus:border-gold-500" />
                <button type="button" onClick={() => setBonusInput(String(r2(Math.min(bonusAvailable, payable))))}
                  className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-slate-200">Hamısı</button>
                {bonusAmount > 0 && <span className="w-20 text-right tabular-nums text-emerald-700">−{formatMoney(bonusAmount)}</span>}
              </div>
            </div>
          )}
          <div className="flex items-end justify-between rounded-2xl bg-navy-800 px-4 py-3 text-white">
            <span className="text-sm text-white/70">
              {bonusAmount > 0 ? "Qalan ödəniş" : "Yekun"}
              {bonusAmount > 0 && <span className="block text-xs text-emerald-300">{formatMoney(payable)} − bonus {formatMoney(bonusAmount)}</span>}
            </span>
            <span className="font-serif text-3xl font-semibold tabular-nums text-gold-400">{formatMoney(total)}</span>
          </div>

          {bonusCovers && mode !== "mixed" ? (
            <p className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
              ✓ Hamısı bonus kartı ilə ödənilir — {formatMoney(bonusAmount)}. Nağd və kart lazım deyil.
            </p>
          ) : (<>

          <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200" role="tablist" aria-label="Ödəniş üsulu">
            {([["cash", "Nağd"], ["card", "Kart"], ["mixed", "Qarışıq"], ["credit", "Borca"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setCash(""); setCard(""); setGiven(""); setCashManual(false); }}
                className={cx("rounded-lg py-2 text-sm font-medium transition", mode === k ? "bg-gold-500 text-navy-900 shadow" : "text-slate-600 hover:bg-slate-100")}>
                {label}
              </button>
            ))}
          </div>

          {mode === "cash" && total > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-sm text-slate-600" htmlFor="pos-given">Müştəri verdi</label>
                <input id="pos-given" value={given} onChange={(e) => setGiven(e.target.value)} inputMode="decimal" placeholder={total.toFixed(2)}
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-right text-lg font-semibold tabular-nums outline-none focus:border-gold-500" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickCash(total).map((v) => (
                  <button key={v} type="button" onClick={() => setGiven(v.toFixed(2))}
                    className={cx("rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition", num(given) === v ? "border-gold-500 bg-gold-500/10 text-navy-800" : "border-slate-200 bg-white text-slate-600 hover:border-gold-500")}>
                    {v === r2(total) ? "Dəqiq" : formatMoney(v)}
                  </button>
                ))}
              </div>
              {change > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-2.5 text-emerald-800 ring-1 ring-emerald-200">
                  <span className="text-sm font-medium">Qaytarılacaq pul</span>
                  <span className="font-serif text-2xl font-semibold tabular-nums">{formatMoney(change)}</span>
                </div>
              )}
            </div>
          )}
          {mode === "card" && total > 0 && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">Kartla {formatMoney(total)} ödənilir.</p>}
          {mode === "credit" && (
            <label className="text-xs text-slate-500">İlkin ödəniş, nağd (istəyə bağlı)
              <input value={cash} onChange={(e) => setCash(e.target.value)} inputMode="decimal" placeholder="0"
                className="mt-0.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-right font-semibold tabular-nums outline-none focus:border-gold-500" />
            </label>
          )}
          {mode === "mixed" && mixedFields(false)}

          </>)}

          {credit > 0.004 && !over && (
            <p className={cx("rounded-xl px-3 py-2 text-sm", customer ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700")}>
              {customer ? <>{formatMoney(credit)} <b>{customer.name}</b> adlı müştərinin borcuna yazılacaq</> : <>Ödənilməyən {formatMoney(credit)} borca yazılır — yuxarıdan müştəri seçin</>}
            </p>
          )}
          {creditForbidden && !over && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{noCredit}: çekin hamısını ödəyin.</p>}
          {over && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Ödəniş yekundan {formatMoney(-credit)} çoxdur.</p>}
          {stockProblem && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">“{stockProblem.product.name}” anbarda kifayət deyil ({qtyText(stockProblem.product.stockQty)}).</p>}
          {error && <Alert>{error}</Alert>}

          {showNote ? (
            <input autoFocus value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Qeyd"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-gold-500" />
          ) : (
            <button type="button" onClick={() => setShowNote(true)} className="text-xs font-medium text-slate-500 hover:text-navy-800">+ Qeyd əlavə et</button>
          )}

          {mayConfigure && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-navy-800" checked={autoPrint} onChange={(e) => toggleAutoPrint(e.target.checked)} />
              Satışdan sonra çeki printerdən çıxar
            </label>
          )}
          {fill || !mayConfigure ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {app?.openDrawer && mayDrawer && <button type="button" onClick={() => void app.openDrawer?.()} className="rounded-lg bg-white px-2.5 py-1 font-medium text-navy-800 ring-1 ring-slate-200 hover:ring-gold-500">💰 Qutunu aç</button>}
              {fill && mayConfigure && <span className="text-slate-400">Printer, PIN, kilid və digər ayarlar — yuxarıda <b>⚙ Parametrlər</b></span>}
            </div>
          ) : (
            <>
          {/* customer display: a popup in the browser, a full-screen window on the second monitor in the Windows app */}
          {(!app || app.openCustomerDisplay) && (
            <button type="button" onClick={() => (app?.openCustomerDisplay ? void app.openCustomerDisplay() : window.open("/musteri-ekrani", "hesabpro-display", "popup,width=1024,height=700"))}
              className="text-left text-xs font-medium text-slate-500 hover:text-navy-800">🖥 Müştəri ekranını aç (ikinci monitor)</button>
          )}
          {app?.openDrawer && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" className="h-4 w-4 accent-navy-800" checked={drawerAuto}
                  onChange={(e) => { setDrawerAuto(e.target.checked); void app.setDrawerAuto?.(e.target.checked); }} />
                Nağd satışdan sonra pul qutusunu aç
              </label>
              {mayDrawer && <button type="button" onClick={() => void app.openDrawer?.()} className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-navy-800 ring-1 ring-slate-200 hover:ring-gold-500">💰 Qutunu aç</button>}
            </div>
          )}
          {app && (
            <div className="grid grid-cols-[auto_1fr] items-center gap-2 text-xs text-slate-600">
              <label htmlFor="pos-paper">Çek eni</label>
              <select id="pos-paper" value={paper} onChange={(e) => { const v = e.target.value as "80" | "58"; setPaper(v); saveReceiptSettings({ paper: v }); }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-gold-500">
                <option value="80">80 mm (geniş)</option>
                <option value="58">58 mm (dar)</option>
              </select>
              <label htmlFor="pos-footer">Çekin sonu</label>
              <input id="pos-footer" value={footer} maxLength={120} onChange={(e) => { setFooter(e.target.value); saveReceiptSettings({ footer: e.target.value }); }}
                placeholder="Təşəkkür edirik!" className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-gold-500" />
            </div>
          )}
          {app && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <button type="button" onClick={() => setPinOpen(true)} className="font-medium text-navy-800 hover:underline">🔑 Kassa PIN-im</button>
              <label className="flex items-center gap-1.5">
                Ekran kilidi
                <select value={lockMin} onChange={(e) => { const v = Number(e.target.value); setLockMin(v); setLockMinutes(v); }}
                  className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-xs outline-none focus:border-gold-500">
                  <option value={0}>Söndür</option>
                  <option value={2}>2 dəq</option>
                  <option value={5}>5 dəq</option>
                  <option value={10}>10 dəq</option>
                  <option value={30}>30 dəq</option>
                </select>
              </label>
            </div>
          )}
          {pinOpen && <SetPinModal onClose={() => setPinOpen(false)} />}
          {app?.printLabels && (
            <button type="button" onClick={() => setLabelsOpen(true)} className="text-left text-xs font-medium text-slate-500 hover:text-navy-800">🏷 Etiket çap et (etiket printerinə)</button>
          )}
          {labelsOpen && <TillLabelsModal products={products ?? []} onClose={() => setLabelsOpen(false)} />}
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" className="h-4 w-4 accent-navy-800" checked={touch} onChange={(e) => toggleTouch(e.target.checked)} />
            Sensor ekran rejimi (böyük düymələr, rəqəm klaviaturası)
          </label>
          {app?.setAutoStart && autoStart !== null && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-navy-800" checked={autoStart}
                onChange={(e) => { setAutoStart(e.target.checked); void app.setAutoStart?.(e.target.checked); }} />
              Kompüter açılanda kassa özü açılsın
            </label>
          )}
          {app && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              Printer
              <select value={printer ?? ""} onChange={(e) => { const v = e.target.value || null; setPrinterState(v); void app.setPrinter(v); }}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-gold-500">
                <option value="">Windows-un əsas printeri</option>
                {printers.map((p) => <option key={p.name} value={p.name}>{p.name}{p.isDefault ? " (əsas)" : ""}</option>)}
              </select>
            </label>
          )}
            </>
          )}
          {app && pending > 0 && (
            <button type="button" onClick={() => void app.syncNow()}
              className="w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-xs font-medium text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
              {pending} satış hələ serverə göndərilməyib — internet gələndə özü gedəcək. İndi göndər
            </button>
          )}
        </div>
        <div className="shrink-0 px-5 pb-4 pt-2">
          <button type="button" disabled={cart.length === 0 || busy} onClick={() => { setError(null); setPayOpen(true); }}
            className="flex w-full items-center justify-between rounded-2xl bg-gold-500 px-5 py-4 text-navy-900 shadow-sm transition hover:bg-gold-600 hover:text-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50">
            <span className="text-base font-semibold">{busy ? "Saxlanılır…" : "Ödəniş"}</span>
            <span className="flex items-center gap-2"><span className="font-serif text-lg font-semibold tabular-nums">{formatMoney(total)}</span><Kbd>Boşluq</Kbd></span>
          </button>
        </div>
        </div>
      </aside>
      </>)}

      {payOpen && (
        <Modal open title="Ödəniş" onClose={() => { setPayOpen(false); searchRef.current?.focus(); }}
          footer={<>
            <Button variant="ghost" onClick={() => setPayOpen(false)}>Geri <Kbd>Esc</Kbd></Button>
            <Button variant="gold" disabled={!canSell} onClick={() => void submit()}>
              {busy ? "Saxlanılır…" : autoPrint ? "Sat və çeki çap et" : "Satışı tamamla"} <Kbd>Boşluq</Kbd>
            </Button>
          </>}>
          <div
            tabIndex={-1}
            className="outline-none"
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                const t = e.target as HTMLElement;
                if (t.tagName === "BUTTON" && e.key === "Enter") return;
                e.preventDefault();
                void submit();
              }
            }}>
            <div className="mb-4 flex items-end justify-between rounded-2xl bg-navy-800 px-5 py-4 text-white">
              <span className="text-sm text-white/70">{bonusAmount > 0 ? "Qalan ödəniş" : "Yekun"}{customer ? ` · ${customer.name}` : ""}
                {bonusAmount > 0 && <span className="block text-xs text-emerald-300">🎫 Bonus kartı ilə {formatMoney(bonusAmount)} ödənilir</span>}
              </span>
              <span className="font-serif text-4xl font-semibold tabular-nums text-gold-400">{formatMoney(total)}</span>
            </div>
            {bonusCovers && mode !== "mixed" ? (
              <p className="rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-800 ring-1 ring-emerald-200">
                ✓ Hamısı bonus kartı ilə ödənilir — {formatMoney(bonusAmount)}. Nağd və kart lazım deyil.
              </p>
            ) : (<>
            <div className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
              {([["cash", "Nağd"], ["card", "Kart"], ["mixed", "Qarışıq"], ["credit", "Borca"]] as const).map(([k, label]) => (
                <button key={k} type="button" tabIndex={-1} onClick={() => { setMode(k); setCash(""); setCard(""); setGiven(""); setCashManual(false); }}
                  className={cx("rounded-lg py-2 text-sm font-medium", mode === k ? "bg-gold-500 text-navy-900 shadow" : "text-slate-600")}>{label}</button>
              ))}
            </div>
            {mode === "cash" && (
              <>
                <label htmlFor="pay-given" className="mb-1 block text-sm font-medium text-slate-700">Müştəri verdi (₼)</label>
                <input id="pay-given" autoFocus value={given} inputMode="decimal" placeholder={total.toFixed(2)}
                  onChange={(e) => setGiven(e.target.value.replace(/[^\d.,]/g, ""))}
                  className="w-full rounded-2xl border-2 border-gold-500 px-4 py-3 text-right font-serif text-3xl font-semibold tabular-nums text-navy-800 outline-none shadow-glow" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {quickCash(total).map((v) => (
                    <button key={v} type="button" tabIndex={-1} onClick={() => setGiven(v.toFixed(2))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold tabular-nums text-slate-700 hover:border-gold-500">
                      {v === r2(total) ? "Dəqiq" : formatMoney(v)}
                    </button>
                  ))}
                </div>
                {touch && (
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {["7", "8", "9", "⌫", "4", "5", "6", "C", "1", "2", "3", ".", "0", "00"].map((k) => (
                      <button key={k} type="button" tabIndex={-1}
                        onClick={() => setGiven((g) => (k === "⌫" ? g.slice(0, -1) : k === "C" ? "" : k === "." ? (g.includes(".") ? g : (g || "0") + ".") : (g + k).replace(/^0+(?=\d)/, "")))}
                        className={cx("h-14 rounded-xl text-xl font-semibold transition active:scale-95",
                          k === "C" ? "bg-rose-50 text-rose-700" : k === "⌫" ? "bg-slate-100 text-slate-600" : "bg-white text-navy-800 ring-1 ring-slate-200 hover:ring-gold-500",
                          k === "0" && "col-span-2")}>
                        {k}
                      </button>
                    ))}
                  </div>
                )}
                <div className={cx("mt-4 flex items-center justify-between rounded-2xl px-5 py-3 ring-1", change > 0 ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-slate-50 text-slate-500 ring-slate-200")}>
                  <span className="text-sm font-medium">Qaytarılacaq pul</span>
                  <span className="font-serif text-3xl font-semibold tabular-nums">{formatMoney(change)}</span>
                </div>
                {num(given) > 0 && num(given) < total && <p className="mt-2 text-sm text-amber-700">Çatmayan {formatMoney(r2(total - num(given)))} borca yazılacaq{customer ? "" : " — müştəri seçilməlidir"}.</p>}
              </>
            )}
            {mode === "card" && <p className="rounded-xl bg-sky-50 px-4 py-3 text-sky-800">Kartla <b>{formatMoney(total)}</b> ödənilir.</p>}
            {mode === "credit" && (
              <div className="grid gap-3">
                <label className="text-sm text-slate-600">İlkin ödəniş, nağd
                  <input autoFocus value={cash} inputMode="decimal" placeholder="0" onChange={(e) => setCash(e.target.value.replace(/[^\d.,]/g, ""))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right text-xl font-semibold tabular-nums outline-none focus:border-gold-500" />
                </label>
                {credit > 0.004 && <p className={cx("text-sm", customer ? "text-amber-700" : "text-rose-700")}>{formatMoney(credit)} borca{customer ? ` — ${customer.name}` : " — əvvəlcə çekdə müştəri seçin"}</p>}
              </div>
            )}
            {mode === "mixed" && mixedFields(true)}
            {creditForbidden && !over && <p className="mt-3 text-sm text-rose-700">{noCredit}: çekin hamısını ödəyin.</p>}
            {over && <p className="mt-3 text-sm text-rose-700">Ödəniş yekundan çoxdur.</p>}
            </>)}
            {stockProblem && <p className="mt-3 text-sm text-rose-700">“{stockProblem.product.name}” anbarda kifayət deyil.</p>}
            {error && <div className="mt-3"><Alert>{error}</Alert></div>}
            <p className="mt-4 text-center text-xs text-slate-400">Boşluq və ya Enter — satışı tamamla{autoPrint ? " və çeki çap et" : ""} · Esc — geri</p>
          </div>
        </Modal>
      )}

      {done && (
        <Modal open title="Satış tamamlandı" onClose={() => { setDone(null); searchRef.current?.focus(); }}
          footer={<>
            {!done.offline && done.sale.creditAmount > 0 && done.sale.customerId && can("CUSTOMER_DEBTS") && (
              <Button variant="outline" onClick={() => {
                setTaksit({ customerId: done.sale.customerId!, customerName: done.sale.customerName ?? "Müştəri", credit: done.sale.creditAmount });
                setDone(null);
              }}>Taksitə böl</Button>
            )}
            {!done.offline && <Button variant="outline" onClick={() => void shareReceipt(done.sale)}>WhatsApp-a çek</Button>}
            <Button variant="outline" disabled={autoPrint && !mayReprint} title={autoPrint && !mayReprint ? "Çeki təkrar çap etmək üçün mağaza sahibinin icazəsi lazımdır" : undefined} onClick={() => printSale(done.sale, done.change, done.offline)}>{autoPrint ? "Çeki yenidən çap et" : "Çeki çap et"}</Button>
            <Button variant="gold" autoFocus data-pos-next onClick={() => { setDone(null); setTimeout(() => searchRef.current?.focus(), 0); }}>Yeni satış <Kbd>Boşluq</Kbd></Button>
          </>}>
          <div className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
            </div>
            <p className="text-sm text-slate-500">{done.sale.number}{done.sale.customerName ? ` · ${done.sale.customerName}` : ""}</p>
            {done.offline && (
              <p className="mx-auto mt-2 max-w-xs rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
                İnternet yoxdur: satış bu kompüterdə saxlanıldı, internet gələndə özü göndəriləcək.
              </p>
            )}
            <p className="mt-1 font-serif text-3xl font-semibold tabular-nums text-navy-800">{formatMoney(done.sale.total)}</p>
            <div className="mx-auto mt-4 max-w-xs space-y-1 text-sm">
              {(done.sale.bonusUsed ?? 0) > 0 && <div className="flex justify-between text-emerald-700"><span>🎫 Bonus kartı ilə</span><span className="tabular-nums">{formatMoney(done.sale.bonusUsed ?? 0)}</span></div>}
              {done.sale.paidCash > 0 && <div className="flex justify-between"><span className="text-slate-500">Nağd</span><span className="tabular-nums">{formatMoney(done.sale.paidCash)}</span></div>}
              {done.sale.paidCard > 0 && <div className="flex justify-between"><span className="text-slate-500">Kart</span><span className="tabular-nums">{formatMoney(done.sale.paidCard)}</span></div>}
              {done.sale.creditAmount > 0 && <div className="flex justify-between text-amber-700"><span>Borca</span><span className="tabular-nums">{formatMoney(done.sale.creditAmount)}</span></div>}
            </div>
            {done.change > 0 && (
              <div className="mx-auto mt-4 max-w-xs rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-800 ring-1 ring-emerald-200">
                <p className="text-xs font-medium uppercase tracking-wider">Müştəriyə qaytarın</p>
                <p className="font-serif text-3xl font-semibold tabular-nums">{formatMoney(done.change)}</p>
              </div>
            )}
          </div>
        </Modal>
      )}

      {taksit && (
        <InstallmentAfterSale customerId={taksit.customerId} customerName={taksit.customerName} credit={taksit.credit}
          store={{ name: me?.storeName ?? "" }} onClose={() => { setTaksit(null); setTimeout(() => searchRef.current?.focus(), 0); }} />
      )}

      {serialFor && (
        <SerialEntry product={serialFor} current={inCart(serialFor.id)?.serials ?? []}
          onClose={() => { setSerialFor(null); searchRef.current?.focus(); }}
          onDone={(serials) => {
            const p = serialFor;
            setCart((c) => {
              const rest = c.filter((l) => l.product.id !== p.id);
              if (serials.length === 0) return rest;
              const old = c.find((l) => l.product.id === p.id);
              const line = { product: p, price: old?.price ?? String(priceOf(p, level)), discount: old?.discount ?? "", quantity: String(serials.length), serials };
              return old ? c.map((l) => (l.product.id === p.id ? line : l)) : [...c, line];
            });
            setSerialFor(null);
            searchRef.current?.focus();
          }} />
      )}

      {/* the bonus card by phone: rendered in every mode (full-screen till, employees), not with the settings */}
      {phoneOpen && <BonusByPhoneModal onClose={() => setPhoneOpen(false)} onPick={pickByPhone} />}

      {freeOpen && (
        <FreeAmount onClose={() => { setFreeOpen(false); searchRef.current?.focus(); }}
          onDone={(n, a, q) => { setFreeOpen(false); void addFree(n, a, q); searchRef.current?.focus(); }} />
      )}

      {weigh && (
        <WeightEntry product={weigh.product}
          price={num(inCart(weigh.product.id)?.price ?? String(priceOf(weigh.product, level)))}
          current={weigh.line ? num(inCart(weigh.product.id)?.quantity ?? "0") : undefined}
          onClose={() => { setWeigh(null); searchRef.current?.focus(); }}
          onDone={(q) => {
            if (weigh.line) setQty(weigh.product.id, q);
            else add(weigh.product, q);
            setWeigh(null);
            searchRef.current?.focus();
          }} />
      )}
    </div>
  );
}
