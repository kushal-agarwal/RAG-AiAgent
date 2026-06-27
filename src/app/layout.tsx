import type { Metadata } from "next";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "RAG Lab - Learn Retrieval-Augmented Generation Internally",
  description: "An interactive workspace visualizing chunking, retrieval, vectors, prompts, and generation.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
