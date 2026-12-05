import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./styles/global.css";

export const metadata: Metadata = {
  title: "MealMeter | Mess management",
  description: "Manage your mess meals, deposits, and shared expenses with MealMeter.",
  appleWebApp: { capable: true, title: "MealMeter", statusBarStyle: "default" },
  icons: { icon: "/app-icon-192.png", apple: "/app-icon-192.png" }
};
export const viewport: Viewport = { themeColor: "#07513a" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>
    <Script id="capture-install-prompt" strategy="beforeInteractive">{`
      window.addEventListener("beforeinstallprompt", function (event) {
        event.preventDefault();
        window.mealMeterInstallPrompt = event;
        window.dispatchEvent(new Event("mealmeterinstallready"));
      });
      window.addEventListener("appinstalled", function () {
        delete window.mealMeterInstallPrompt;
      });
    `}</Script>
    {children}
  </body></html>;
}
