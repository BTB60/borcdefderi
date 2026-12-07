"use client";

import { cx } from "@/components/ui";

/**
 * Azerbaijani phone field: "+994" is fixed in front, the user types only the 9 local digits.
 * `value` / `onChange` carry the stored form: "+994 50 123 45 67", or "" when empty.
 * Existing numbers in any common form (050..., +99450..., 50...) are shown without the prefix.
 */
export function PhoneInput({ value, onChange, required, autoFocus, id, className }: {
  value: string | null | undefined;
  onChange: (phone: string) => void;
  required?: boolean;
  autoFocus?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cx("flex w-full items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm transition focus-within:border-gold-500 focus-within:ring-4 focus-within:ring-gold-500/15", className)}>
      <span className="flex select-none items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">+994</span>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        required={required}
        autoFocus={autoFocus}
        value={formatLocal(localDigits(value))}
        onChange={(e) => onChange(toStoredPhone(e.target.value))}
        placeholder="50 123 45 67"
        pattern="[0-9]{2} [0-9]{3} [0-9]{2} [0-9]{2}"
        title="9 rəqəm, məs. 50 123 45 67"
        className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
      />
    </div>
  );
}

/** The local part (up to 9 digits) of an Azerbaijani number in any common form. */
export function localDigits(phone: string | null | undefined): string {
  const s = (phone ?? "").trim();
  let d = s.replace(/\D/g, "");
  // "+994…" / "00994…" (the stored form, even half typed) always loses the code; a bare "994…" only when it is a
  // full international number, so a local 99 4xx xx xx keeps it
  if (/^(\+|00)\s*994/.test(s)) d = d.slice(s.startsWith("+") ? 3 : 5);
  else if (d.startsWith("994") && d.length >= 12) d = d.slice(3);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 9);
}

/** "501234567" → "50 123 45 67" (partial input is formatted as far as it goes). */
function formatLocal(d: string): string {
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}

/** Whatever the user typed in the local part → "+994 50 123 45 67", or "" when nothing is typed. */
export function toStoredPhone(typed: string): string {
  const d = localDigits(typed);
  return d ? `+994 ${formatLocal(d)}` : "";
}

/** Normalises an existing value to the stored form (for initial form state). */
export function normalizePhone(phone: string | null | undefined): string {
  return toStoredPhone(phone ?? "");
}
