import { Geist, Geist_Mono } from "next/font/google";

// Downloaded at build time and served with the site, so every device gets them
export const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
export const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});
