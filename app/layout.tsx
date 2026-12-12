import type { Metadata } from "next";
import "./globals.css";
import Dashboard from "./components/dashboard";

export const metadata: Metadata = {
  title: "Exit Market",
  icons: {
    icon: { url: "/Logo%20v2.png", type: "image/png" },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <Dashboard>{children}</Dashboard>
      </body>
    </html>
  );
}
