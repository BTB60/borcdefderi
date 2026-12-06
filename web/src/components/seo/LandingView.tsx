import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { type Landing, landing } from "@/lib/landings";
import { ORGANIZATION_LD, SITE_NAME, SITE_URL, SOFTWARE_LD, breadcrumbLd, faqLd } from "@/lib/seo";
import { JsonLd } from "./JsonLd";
import { SeoLinks } from "./SeoLinks";

/** app/opengraph-image.png: a page that sets its own openGraph has to name the picture again. */
const OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "HesabPro — kassa, satış, anbar və barkod proqramı" };

/** Title, description, canonical address and share cards of a keyword page. */
export function landingMetadata(slug: string): Metadata {
  const l = landing(slug);
  const url = `${SITE_URL}/${l.slug}`;
  return {
    title: { absolute: `${l.title} | ${SITE_NAME}` },
    description: l.description,
    keywords: l.keywords,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      siteName: SITE_NAME,
      title: l.title,
      description: l.description,
      locale: l.lang === "ru" ? "ru_AZ" : "az_AZ",
      images: [OG_IMAGE],
    },
    twitter: { card: "summary_large_image", title: l.title, description: l.description, images: [OG_IMAGE] },
  };
}

const TEXT = {
  az: { start: "Pulsuz başla", login: "Daxil ol", home: "Ana səhifə", faq: "Tez-tez verilən suallar", more: "HesabPro-nun bütün imkanları", cta: "HesabPro-nu bu gün yoxlayın", ctaText: "Qeydiyyat bir dəqiqə çəkir; quraşdırma lazım deyil.", aka: "Belə də axtarılır" },
  ru: { start: "Начать бесплатно", login: "Войти", home: "Главная", faq: "Частые вопросы", more: "Все возможности HesabPro", cta: "Попробуйте HesabPro сегодня", ctaText: "Регистрация занимает минуту, устанавливать ничего не нужно.", aka: "Также ищут" },
};

/** A public keyword page: plain server-rendered HTML, no client JavaScript of its own. */
export function LandingView({ slug }: { slug: string }) {
  const l: Landing = landing(slug);
  const t = TEXT[l.lang ?? "az"];
  return (
    <div lang={l.lang ?? "az"} className="min-h-screen bg-canvas text-navy-800">
      <JsonLd data={ORGANIZATION_LD} />
      <JsonLd data={{ ...SOFTWARE_LD, description: l.description }} />
      <JsonLd data={faqLd(l.faq)} />
      <JsonLd data={breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: l.name, path: `/${l.slug}` }])} />

      <header className="border-b border-slate-200/70 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-800 p-1.5"><Image src="/logo-mark.png" alt="HesabPro loqosu" width={48} height={48} className="h-full w-full object-contain" /></span>
            <span className="font-serif text-lg font-semibold">HesabPro</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-navy-800 hover:bg-slate-100">{t.login}</Link>
            <Link href="/register" className="rounded-xl bg-gold-500 px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-gold-600 hover:text-white">{t.start}</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="bg-navy-800 text-white">
          <div className="mx-auto max-w-5xl px-4 py-14 md:py-20">
            <nav aria-label="breadcrumb" className="text-sm text-white/60">
              <Link href="/" className="hover:text-white">{t.home}</Link> <span aria-hidden>›</span> <span>{l.name}</span>
            </nav>
            <h1 className="mt-4 font-serif text-3xl font-semibold leading-tight md:text-5xl">{l.h1}</h1>
            <p className="mt-5 max-w-3xl text-lg text-white/75">{l.lead}</p>
            {l.aka && <p className="mt-3 text-sm text-white/50">{t.aka}: {l.aka.join(", ")}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className="rounded-2xl bg-gold-500 px-6 py-3.5 font-semibold text-navy-900 hover:bg-gold-400">{t.start}</Link>
              <Link href="/#funksiyalar" className="rounded-2xl border border-white/25 px-6 py-3.5 font-medium text-white hover:border-white/60">{t.more}</Link>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl space-y-6 px-4 py-14">
          {l.sections.map((s) => (
            <section key={s.h2} className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200/70 md:p-8">
              <h2 className="font-serif text-2xl font-semibold">{s.h2}</h2>
              <p className="mt-3 leading-relaxed text-slate-600">{s.text}</p>
              {s.points && (
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                  {s.points.map((p) => <li key={p} className="flex gap-2 text-slate-700"><span className="text-gold-600" aria-hidden>✓</span>{p}</li>)}
                </ul>
              )}
            </section>
          ))}

          <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200/70 md:p-8">
            <h2 className="font-serif text-2xl font-semibold">{t.faq}</h2>
            <dl className="mt-4 divide-y divide-slate-200">
              {l.faq.map(([q, a]) => (
                <div key={q} className="py-4">
                  <dt className="font-medium">{q}</dt>
                  <dd className="mt-1.5 text-sm text-slate-600">{a}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-3xl bg-navy-800 p-8 text-center text-white">
            <h2 className="font-serif text-2xl font-semibold">{t.cta}</h2>
            <p className="mt-2 text-white/70">{t.ctaText}</p>
            <Link href="/register" className="mt-6 inline-block rounded-2xl bg-gold-500 px-6 py-3 font-semibold text-navy-900 hover:bg-gold-400">{t.start}</Link>
          </section>
        </div>
      </main>

      <footer className="bg-navy-900 px-4 py-8 text-center text-sm text-white/60">
        <SeoLinks current={l.slug} />
        <p className="mt-4 text-xs text-white/50">© {new Date().getFullYear()} HesabPro · <Link href="/mexfilik" className="underline hover:text-white">Məxfilik siyasəti</Link></p>
      </footer>
    </div>
  );
}
