import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Newport Folk, kept by its fans: an unofficial archive and planner";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const RINGS = Array.from({ length: 13 }, (_, i) => 200 + i * 44);

/** A record sleeve in two inks, matching app/press.css. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", overflow: "hidden", background: "#cbcdc4", color: "#151715" }}>
        <div style={{ position: "absolute", left: 850, top: 280, width: 640, height: 640, borderRadius: 640, background: "#2f74c9", display: "flex" }} />
        {RINGS.map((d) => (
          <div
            key={d}
            style={{ position: "absolute", left: 1170 - d / 2, top: 600 - d / 2, width: d, height: d, borderRadius: d, border: "3px solid #151715", display: "flex" }}
          />
        ))}
        <div style={{ position: "absolute", left: 64, top: 56, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 116, fontWeight: 700, lineHeight: 1, letterSpacing: -5 }}>Newport Folk,</div>
          <div style={{ display: "flex", fontSize: 116, fontWeight: 700, lineHeight: 1, letterSpacing: -5 }}>kept by its fans</div>
        </div>
        <div style={{ position: "absolute", left: 64, bottom: 56, display: "flex", flexDirection: "column", fontSize: 32 }}>
          <div style={{ display: "flex" }}>Unofficial archive and planner, 1959 to now</div>
          <div style={{ display: "flex", marginTop: 8 }}>newportfolkschedule.com</div>
        </div>
      </div>
    ),
    size
  );
}
