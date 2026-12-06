import { LandingView, landingMetadata } from "@/components/seo/LandingView";

export const metadata = landingMetadata("programma-dlya-magazina");

export default function Page() {
  return <LandingView slug="programma-dlya-magazina" />;
}
