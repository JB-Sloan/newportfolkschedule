import { ImageResponse } from "next/og";

/**
 * Link-preview image for a single archive page: the same two-ink record
 * sleeve as app/opengraph-image.tsx, with the page's own name on it.
 */
export const OG_SIZE = { width: 1200, height: 630 };

const RINGS = Array.from({ length: 13 }, (_, i) => 200 + i * 44);

function titleSize(title: string): number {
  const n = title.length;
  if (n <= 14) return 112;
  if (n <= 22) return 92;
  if (n <= 34) return 74;
  if (n <= 52) return 60;
  return 48;
}

export function sleeveImage({ kicker, title, lines }: { kicker: string; title: string; lines: string[] }): ImageResponse {
  const size = titleSize(title);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          overflow: "hidden",
          background: "#cbcdc4",
          color: "#151715"
        }}
      >
        <div
          style={{ position: "absolute", left: 850, top: 280, width: 640, height: 640, borderRadius: 640, background: "#2f74c9", display: "flex" }}
        />
        {RINGS.map((d) => (
          <div
            key={d}
            style={{
              position: "absolute",
              left: 1170 - d / 2,
              top: 600 - d / 2,
              width: d,
              height: d,
              borderRadius: d,
              border: "3px solid #151715",
              display: "flex"
            }}
          />
        ))}
        <div style={{ position: "absolute", left: 64, top: 56, width: 900, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>{kicker}</div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              marginTop: 18,
              fontSize: size,
              fontWeight: 700,
              lineHeight: 1.02,
              letterSpacing: size >= 90 ? -4 : -2
            }}
          >
            {title}
          </div>
        </div>
        <div style={{ position: "absolute", left: 64, bottom: 56, width: 760, display: "flex", flexDirection: "column", fontSize: 32 }}>
          {lines.filter(Boolean).map((line) => (
            <div key={line} style={{ display: "flex", marginBottom: 8 }}>
              {line}
            </div>
          ))}
          <div style={{ display: "flex", marginTop: 4 }}>newportfolkschedule.com</div>
        </div>
      </div>
    ),
    OG_SIZE
  );
}
