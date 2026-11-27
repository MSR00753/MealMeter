import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = { title: "MealMeter | Mess management", description: "Manage your mess meals, deposits, and shared expenses with MealMeter." };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
