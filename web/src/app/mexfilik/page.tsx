import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: { absolute: "Məxfilik siyasəti — HesabPro" },
  description: "HesabPro hansı məlumatları toplayır, nə üçün istifadə edir və necə qoruyur.",
  alternates: { canonical: "/mexfilik" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Məxfilik siyasəti" updated="30 noyabr 2026">
      <p>
        HesabPro mağazalar üçün borc, satış, anbar və kassa proqramıdır (sayt <b>hesabpro.cloud</b>, Android tətbiqi
        „HesabPro“ və Windows kassa proqramı). Bu səhifə hansı məlumatları topladığımızı, nə üçün istifadə etdiyimizi və
        onları necə qoruduğumuzu izah edir.
      </p>

      <h2>1. Topladığımız məlumatlar</h2>
      <ul>
        <li><b>Hesab məlumatları:</b> ad, soyad, e-poçt, telefon nömrəsi və şifrə (şifrə yalnız şifrələnmiş — hash — şəklində saxlanılır), profil şəkli (istəsəniz).</li>
        <li><b>Mağaza məlumatları:</b> mağazanın adı, telefonu, ünvanı, abunəlik və ödəniş qəbzləri.</li>
        <li><b>Proqrama özünüzün yazdığınız iş məlumatları:</b> müştəri və tədarükçülərin adları, telefonları, borclar, ödənişlər, satışlar, məhsullar və onların şəkilləri, kassa və xərc qeydləri, işçilər.</li>
        <li><b>Texniki məlumatlar:</b> əməliyyat jurnalı (kim, nə vaxt, hansı əməliyyatı etdi və IP ünvanı) — təhlükəsizlik və mübahisəli halları aydınlaşdırmaq üçün.</li>
      </ul>
      <p>
        Tətbiq <b>kameradan</b> yalnız siz barkod skan edəndə və ya məhsul/profil şəkli çəkəndə istifadə edir; şəkil yalnız siz
        yadda saxlasanız serverə göndərilir. <b>Bildirişlər</b> telefonun özündə göstərilir. Yeri (lokasiyanı), kontaktlarınızı
        və ya telefonun digər fayllarını toplamırıq. Reklam və izləmə (tracking) xidmətlərindən istifadə etmirik.
      </p>

      <h2>2. Məlumatlardan necə istifadə edirik</h2>
      <ul>
        <li>Xidməti göstərmək: hesabınıza giriş, məlumatlarınızı saxlamaq və sizə göstərmək, hesabatlar hazırlamaq.</li>
        <li>Sizin istəyinizlə müştərilərinizə borc xatırlatması, çek və ya kart məlumatı göndərmək (WhatsApp, SMS).</li>
        <li>Abunəliyi idarə etmək və sizinlə dəstək üçün əlaqə saxlamaq.</li>
        <li>Xidmətin təhlükəsizliyini qorumaq və sui-istifadənin qarşısını almaq.</li>
      </ul>
      <p>Məlumatlarınızı <b>satmırıq</b> və reklam məqsədilə başqalarına vermirik.</p>

      <h2>3. Məlumatları kimlərlə bölüşürük</h2>
      <p>Yalnız xidmətin işləməsi üçün lazım olan hallarda, aşağıdakı xidmət təminatçıları ilə:</p>
      <ul>
        <li><b>Server və hostinq təminatçıları</b> — məlumatlar onların serverlərində saxlanılır.</li>
        <li><b>SMS təminatçısı</b> — yalnız siz SMS göndərəndə (məsələn, borc xatırlatması): alıcının nömrəsi və mesajın mətni.</li>
        <li><b>WhatsApp</b> — WhatsApp düyməsi telefonunuzda hazır mesajla WhatsApp-ı açır; mesajı siz göndərirsiniz.</li>
        <li><b>Telegram</b> — yalnız siz gün sonu hesabatını Telegram-a bağlasanız: hesabatın mətni.</li>
        <li><b>E-poçt təminatçısı</b> — şifrənin bərpası və giriş kodu məktubları üçün.</li>
        <li><b>Süni intellekt xidməti (Anthropic)</b> — yalnız siz „Köməkçi (AI)“ bölməsindən istifadə edəndə: sualınız və cavab üçün lazım olan mağaza məlumatları.</li>
      </ul>
      <p>Qanunla tələb olunarsa, məlumatlar səlahiyyətli dövlət orqanlarına təqdim edilə bilər.</p>

      <h2>4. Təhlükəsizlik</h2>
      <p>
        Bütün əlaqə HTTPS ilə şifrələnir, şifrələr açıq şəkildə saxlanılmır. Hər mağazanın məlumatları ayrıdır — başqa
        mağaza onları görə bilməz; işçilər yalnız sahibin icazə verdiyi bölmələri görür.
      </p>

      <h2>5. Saxlama müddəti və hesabın silinməsi</h2>
      <p>
        Məlumatlar hesabınız açıq qaldıqca saxlanılır. Hesabınızın və bütün məlumatlarınızın silinməsini istəyə bilərsiniz —
        necə ediləcəyi <Link href="/hesabi-sil">„Hesabın silinməsi“</Link> səhifəsində yazılıb. İstək təsdiqlənəndən sonra
        məlumatlar 30 gün ərzində həmişəlik silinir.
      </p>

      <h2>6. Hüquqlarınız</h2>
      <p>
        Məlumatlarınıza baxa, onları proqramda düzəldə, Excel/PDF kimi çıxara və hesabınızın silinməsini istəyə bilərsiniz.
        Sualınız varsa, aşağıdakı əlaqə vasitəsi ilə bizə yazın.
      </p>

      <h2>7. Uşaqlar</h2>
      <p>HesabPro biznes üçündür və 18 yaşdan kiçiklər üçün nəzərdə tutulmayıb.</p>

      <h2>8. Dəyişikliklər</h2>
      <p>Bu siyasət dəyişərsə, yeni mətn bu səhifədə „son yenilənmə“ tarixi ilə dərc olunur.</p>
    </LegalPage>
  );
}
