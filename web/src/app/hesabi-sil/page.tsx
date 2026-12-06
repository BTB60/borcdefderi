import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: { absolute: "Hesabın silinməsi — HesabPro" },
  description: "HesabPro hesabınızın və məlumatlarınızın silinməsini necə istəmək olar.",
  alternates: { canonical: "/hesabi-sil" },
};

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Hesabın silinməsi" updated="30 noyabr 2026">
      <p>
        <b>HesabPro</b> hesabınızın və onunla bağlı məlumatların silinməsini istəyə bilərsiniz. Mağaza sahibinin hesabı
        silinəndə mağaza və onun bütün məlumatları silinir; işçinin hesabı silinəndə yalnız onun istifadəçisi silinir,
        mağazanın məlumatları sahibində qalır.
      </p>

      <h2>Tətbiqdən (Android)</h2>
      <ol>
        <li>HesabPro tətbiqini açın və hesabınıza daxil olun.</li>
        <li><b>Daha</b> bölməsində yuxarıdakı adınıza toxunun (<b>Parametrlər</b> açılır).</li>
        <li>Ən aşağıda <b>Hesabı sil</b> düyməsinə toxunun, şifrənizi yazın və <b>Silinməsini istə</b> düyməsini basın.</li>
      </ol>

      <h2>Tətbiq yoxdursa</h2>
      <p>
        Aşağıdakı WhatsApp düyməsi ilə bizə qeydiyyatdan keçdiyiniz <b>e-poçtu</b> və <b>mağazanın adını</b> yazın.
        Hesabın sizə aid olduğunu təsdiqləyəndən sonra silinmə istəyini qəbul edirik.
      </p>

      <h2>Nə silinir və nə vaxt</h2>
      <ul>
        <li>Hesab məlumatları: ad, e-poçt, telefon, şifrə, profil şəkli.</li>
        <li>Mağaza sahibi üçün: mağazanın bütün iş məlumatları — müştərilər, borclar, ödənişlər, satışlar, məhsullar, kassa, xərclər, işçilər.</li>
        <li>Məlumatlar istək təsdiqlənəndən sonra <b>30 gün ərzində</b> həmişəlik silinir. Silinənə qədər istəyi tətbiqdə ləğv edə bilərsiniz.</li>
        <li>Abunəlik ödənişlərinin qeydləri qanunla tələb olunan müddətdə saxlanıla bilər.</li>
      </ul>

      <p>
        Hesabı silmədən yalnız bəzi məlumatları silmək istəyirsinizsə (məsələn, müştəri və ya məhsul), bunu proqramın özündə
        edə bilərsiniz, ya da bizə yazın. Ətraflı: <Link href="/mexfilik">Məxfilik siyasəti</Link>.
      </p>
    </LegalPage>
  );
}
