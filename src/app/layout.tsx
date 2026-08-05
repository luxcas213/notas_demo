import type { Metadata } from "next";
import { Inter, Source_Serif_4, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
// The document reads as a printed page, so it gets a text face, not the UI face.
const serif = Source_Serif_4({ variable: "--font-document", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AI Notes",
  description: "El cuaderno inteligente para Ingeniería",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${sans.variable} ${serif.variable} ${mono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      {/* h-full, not min-h-full: the app shell relies on a fixed-height chain
          (html -> body -> main) so panels scroll internally instead of the
          whole page growing. */}
      <body className="flex h-full flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
