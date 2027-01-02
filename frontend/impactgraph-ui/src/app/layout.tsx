import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import GlobalBackground from "./global-background";
import "./globals.css";
import "./global-background.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ImpactGraph",
  description:
    "Explore Java dependencies and see which classes a change could affect.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <GlobalBackground />
        <ClerkProvider
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          afterSignOutUrl="/"
          signInFallbackRedirectUrl="/workspace"
          signUpFallbackRedirectUrl="/workspace"
          appearance={{
            variables: {
              colorPrimary: "#b9a4ff",
              colorPrimaryForeground: "#18112c",
              colorBackground: "#151826",
              colorForeground: "#f4f3ff",
              colorMutedForeground: "#b6bed1",
              colorInput: "#0b0e18",
              colorInputForeground: "#f4f3ff",
              colorDanger: "#ff92a6",
              borderRadius: "0.75rem",
            },
          }}
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
