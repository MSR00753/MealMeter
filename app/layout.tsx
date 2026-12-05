import type { Metadata, Viewport } from "next";
import "./styles/global.css";

export const metadata: Metadata = {
  title: "MealMeter | Mess management",
  description: "Manage your mess meals, deposits, and shared expenses with MealMeter.",
  icons: { icon: "/app-icon-192.png", apple: "/app-icon-192.png" }
};
export const viewport: Viewport = { themeColor: "#07513a" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
