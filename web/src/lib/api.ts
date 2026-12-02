export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/$/, "");

const TOKEN_KEY = "bdf_token";
/** Admin "Mağazaya bax": a read-only token kept only in this browser tab, so the admin's own session is untouched. */
const VIEW_KEY = "bdf_view_token";

export function viewMode(): boolean {
  return typeof window !== "undefined" && !!window.sessionStorage.getItem(VIEW_KEY);
}

export function startView(token: string) {
  window.sessionStorage.setItem(VIEW_KEY, token);
}

export function endView() {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(VIEW_KEY);
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(VIEW_KEY) ?? window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (viewMode()) {
    // in a view tab "log out" only ends the view; the admin stays signed in elsewhere
    if (!token) endView();
    return;
  }
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type ApiOptions = Omit<RequestInit, "body"> & { json?: unknown; body?: BodyInit | null };

/** Calls the REST API with the bearer token. Store context is resolved server-side; never sent from here. */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let body: BodyInit | null | undefined = options.body;
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.json);
  }
  const { json: _json, ...rest } = options;
  void _json;
  const res = await fetch(`${API_URL}${path}`, { ...rest, headers, body });

  if (res.status === 401 && token && viewMode()) {
    endView(); // the 30 minutes are over
    if (typeof window !== "undefined") window.location.href = "/admin";
  } else if (res.status === 401 && token && !path.startsWith("/api/auth/")) {
    setToken(null);
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
  }
  if (!res.ok) {
    let data: { error?: string; message?: string; fields?: Record<string, string> } = {};
    try {
      data = await res.json();
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, data.error ?? "ERROR", data.message ?? "Xəta baş verdi", data.fields);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Downloads a protected file (export, receipt) with the bearer token and saves it. */
export async function download(path: string, fallbackName: string) {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}${path}`, { headers });
  if (!res.ok) {
    throw new ApiError(res.status, "DOWNLOAD_FAILED", "Fayl yüklənə bilmədi");
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = match?.[1] ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Shares a protected PDF through the system share sheet (WhatsApp, Telegram, …) where the browser can share
 * files — mostly phones. Returns false when file sharing is not supported, so the caller can fall back to a link.
 */
export async function shareProtectedFile(path: string, fileName: string, text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}${path}`, { headers });
  if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_FAILED", "Fayl yüklənə bilmədi");
  const file = new File([await res.blob()], fileName, { type: "application/pdf" });
  if (!navigator.canShare({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file], text });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return true; // user closed the share sheet
    throw e;
  }
  return true;
}

/** True when the browser can share files (show the "PDF-i paylaş" button only then). */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
}

/** POSTs JSON and saves the file the server answers with (e.g. a freshly issued manager card PDF). */
export async function postForFile(path: string, json: unknown, fallbackName: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}${path}`, { method: "POST", headers, body: JSON.stringify(json) });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error ?? "DOWNLOAD_FAILED", body?.message ?? "Fayl yüklənə bilmədi");
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Opens a protected file in a new tab (receipt preview). */
export async function openProtected(path: string) {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}${path}`, { headers });
  if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_FAILED", "Fayl yüklənə bilmədi");
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
