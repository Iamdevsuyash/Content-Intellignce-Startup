import type { Metadata, Viewport } from "next";
import { Geist_Mono, Mukta, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BRAND_NAME } from "@/lib/brand";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["600", "700", "800"] });
const mukta = Mukta({ variable: "--font-mukta", subsets: ["latin", "devanagari"], weight: ["400", "500", "600", "700"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `${BRAND_NAME} — Content Intelligence`, template: `%s · ${BRAND_NAME}` },
  description: "Know what content will work before you post. AI-powered social media analytics, trend intelligence and performance prediction for clinics, businesses and personal brands.",
  applicationName: BRAND_NAME,
  keywords: ["content intelligence", "social media analytics", "AI content strategy", "trend discovery", "performance prediction"],
};

export const viewport: Viewport = {
  themeColor: "#121216",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${jakarta.variable} ${poppins.variable} ${mukta.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        <Toaster position="bottom-right" richColors />
      </body>
    </html>
  );
}
