import Link from "next/link";
import { LANDINGS } from "@/lib/landings";

/** Links to every keyword page, for the footers: people find them, and so does Google. */
export function SeoLinks({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <nav aria-label="Proqramlar" className={className}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2">
        {LANDINGS.filter((l) => l.slug !== current).map((l) => (
          <li key={l.slug}>
            <Link href={`/${l.slug}`} hrefLang={l.lang ?? "az"} className="hover:text-white hover:underline">{l.name}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
