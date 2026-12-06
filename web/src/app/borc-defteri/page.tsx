import { LandingView, landingMetadata } from "@/components/seo/LandingView";

export const metadata = landingMetadata("borc-defteri");

export default function Page() {
  return <LandingView slug="borc-defteri" />;
}
