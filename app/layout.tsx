import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Exit Market",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
