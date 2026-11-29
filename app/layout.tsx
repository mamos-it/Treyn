import type { Metadata } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata:Metadata={title:"Ferrovia Live — Italia",description:"Panoramica ferroviaria live e stime di posizione per l'Italia"};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="it"><body>{children}</body></html>;
}
