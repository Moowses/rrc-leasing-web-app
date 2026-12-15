import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { Listing } from "./types";
import { shareImageSize, shareLocation, shareRent } from "./property-sharing";

// Local runtime assets avoid external font services and oversized bundled images.
const assets = Promise.all([
  // Satori cannot parse this site's variable fonts; keep static brand faces here.
  readFile(path.join(process.cwd(), "public/assets/Manrope-Bold.woff")),
  readFile(path.join(process.cwd(), "public/assets/SourceSans3-Regular.ttf")),
  readFile(path.join(process.cwd(), "public/assets/rrc-logo-white.png")),
]);

function fitText(value: string, limit: number) {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

export async function renderPropertyShareImage(listing: Listing, photos: string[]) {
  const [headingFont, bodyFont, logo] = await assets;
  const category = listing.type === "COMMERCIAL" ? "COMMERCIAL SPACE" : "RESIDENTIAL SPACE";
  const title = fitText(listing.title, 64);
  const [cover, ...gallery] = photos;
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#0B2A49", color: "#FFFFFF", fontFamily: "Source Sans", fontSize: 24 }}>
      <div style={{ display: "flex", position: "relative", width: 1200, height: 450, background: "#113B6A", overflow: "hidden" }}>
        {cover ? <img src={cover} width={gallery.length ? 800 : 1200} height={450} alt="" style={{ objectFit: "cover", objectPosition: "center" }} /> :
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", width: "100%", height: "100%" }}>
            <div style={{ color: "#E7A33A", fontSize: 20, letterSpacing: 3 }}>{category}</div>
            <div style={{ fontFamily: "Manrope, Source Sans", fontWeight: 700, fontSize: 58, marginTop: 24 }}>Find your next space.</div>
            <div style={{ color: "#C3CCD1", marginTop: 20 }}>{fitText(shareLocation(listing), 64)}</div>
          </div>}
        {gallery.length > 0 && <div style={{ display: "flex", flexDirection: "column", width: 400, height: 450, borderLeft: "6px solid #FFFFFF" }}>
          {gallery.map((photo, index) => <img key={index} src={photo} width={394} height={gallery.length === 1 ? 450 : 225} alt="" style={{ objectFit: "cover", objectPosition: "center", borderTop: index ? "6px solid #FFFFFF" : "0px solid #FFFFFF" }} />)}
        </div>}
        <div style={{ display: "flex", position: "absolute", top: 32, left: 32, background: "#0B2A49", borderBottom: "4px solid #E7A33A", borderRadius: 8, padding: "12px 22px", fontFamily: "Manrope, Source Sans", fontWeight: 700, fontSize: 22 }}>{listing.id}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", width: 1200, height: 180, padding: "24px 32px", borderTop: "6px solid #E7A33A", gap: 28 }}>
        <div style={{ display: "flex", alignItems: "center", width: 330, gap: 14, paddingRight: 20, borderRight: "1px solid #4676A8" }}>
          <img src={`data:image/png;base64,${logo.toString("base64")}`} width={140} height={95} alt="" />
          <div style={{ display: "flex", flexDirection: "column", fontFamily: "Manrope, Source Sans", fontWeight: 700, fontSize: 14, letterSpacing: 0.5 }}>
            <span>ROSEFOOD REALTY</span><span>CORPORATION</span>
            <span style={{ fontFamily: "Source Sans", fontWeight: 400, fontSize: 14, color: "#C3CCD1", letterSpacing: 0, marginTop: 12 }}>rosefoodrealtycorp.com</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 515, maxHeight: 126, overflow: "hidden" }}>
          <div style={{ fontFamily: "Manrope, Source Sans", fontWeight: 700, fontSize: title.length > 44 ? 28 : 32, lineHeight: 1.12 }}>{title}</div>
          <div style={{ color: "#C3CCD1", fontSize: 20, lineHeight: 1.2, marginTop: 8 }}>{fitText(shareLocation(listing), 64)}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: 235 }}>
          <div style={{ fontFamily: "Manrope, Source Sans", fontWeight: 700, fontSize: 40 }}>{shareRent(listing.rent)}</div>
          <div style={{ fontSize: 18, color: "#C3CCD1", marginTop: 2 }}>per month</div>
          <div style={{ fontSize: 18, color: "#C3CCD1", marginTop: 10 }}>{`${listing.size} m² · ${fitText(listing.floor, 20)}`}</div>
        </div>
      </div>
    </div>,
    {
      ...shareImageSize,
      fonts: [
        { name: "Manrope", data: Uint8Array.from(headingFont).buffer, weight: 700, style: "normal" },
        { name: "Source Sans", data: Uint8Array.from(bodyFont).buffer, weight: 400, style: "normal" },
      ],
    },
  ).arrayBuffer();
}
