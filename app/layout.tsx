import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const title="Treyn — Treni in Italia, in tempo reale";
const description="Mappa live dei treni in Italia: posizioni stimate, ritardi e avvisi RFI";
// Share images come from app/opengraph-image.png and app/twitter-image.png (Next file conventions).
export const metadata:Metadata={
  metadataBase:new URL(process.env.NEXT_PUBLIC_SITE_URL??"https://treyn.vercel.app"),
  title,description,applicationName:"Treyn",
  openGraph:{type:"website",siteName:"Treyn",locale:"it_IT",url:"/",title,description},
  twitter:{card:"summary_large_image",title,description},
};
export const viewport:Viewport={themeColor:[{media:"(prefers-color-scheme: light)",color:"#fcfcfb"},{media:"(prefers-color-scheme: dark)",color:"#0b0c0f"}]};

// Applies the saved (or system) theme before first paint, so there is no flash.
const themeScript=`try{var t=localStorage.getItem("treyn-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="it" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head>
    <body>{children}</body>
  </html>;
}
