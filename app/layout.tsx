import type { Metadata } from "next";
import "./globals.css";
import Dashboard from "./components/dashboard";

export const metadata: Metadata = {
  title: "Exit Market",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <Dashboard>{children}</Dashboard>
      </body>
    </html>
  );
}
