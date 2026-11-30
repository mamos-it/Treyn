import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const title="Treyn — Treni in Italia, in tempo reale";
const description="Mappa live dei treni in Italia: posizioni stimate, ritardi e avvisi RFI";
// Share image (1200×630): logo + live rail map, drawn from the real network.
const ogImage={url:"/og.png",width:1200,height:630,alt:"Treyn: mappa live dei treni in Italia con posizioni, ritardi e avvisi RFI"};
export const metadata:Metadata={
  metadataBase:new URL(process.env.NEXT_PUBLIC_SITE_URL??"https://treyn.vercel.app"),
  title,description,applicationName:"Treyn",
  openGraph:{type:"website",siteName:"Treyn",locale:"it_IT",url:"/",title,description,images:[ogImage]},
  twitter:{card:"summary_large_image",title,description,images:[ogImage]},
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
