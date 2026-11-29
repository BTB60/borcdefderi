import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "HesabPro — Borc və mühasibat idarəetməsi",
    template: "%s · HesabPro",
  },
  description: "Mağazalar üçün borc, ödəniş və mühasibat idarəetmə platforması.",
  applicationName: "HesabPro",
  // iPhone: "Ana ekrana əlavə et" opens HesabPro full-screen like an app, with its own name and icon
  appleWebApp: { capable: true, title: "HesabPro", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#101C35",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="az">
      <head>
        {/* the mobile app's Material icons, for the phone layout (only the glyphs it uses) */}
        {/* display=block on purpose: an icon font must not show its ligature words ("dashboard") while loading */}
        {/* eslint-disable-next-line @next/next/google-font-display, @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0..1,0&icon_names=account_balance,account_balance_wallet,add,add_shopping_cart,arrow_back,assignment_return,auto_awesome,badge,business,check,chevron_left,chevron_right,credit_card,dashboard,delete,done_all,fact_check,group,insights,inventory_2,local_shipping,lock,logout,money,more_horiz,more_vert,north_east,notifications,notifications_active,payments,point_of_sale,qr_code_scanner,receipt_long,remove,schedule,search,settings,south_west,summarize,support_agent,swap_horiz,task_alt,timer,today,volume_off,volume_up,warning,workspace_premium&display=block" />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
