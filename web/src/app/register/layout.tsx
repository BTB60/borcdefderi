import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Pulsuz qeydiyyat — HesabPro kassa və anbar proqramı" },
  description: "HesabPro-da mağazanızı bir dəqiqəyə qeydiyyatdan keçirin: kassa, satış, anbar, barkod və borc dəftəri bir proqramda.",
  alternates: { canonical: "/register" },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
