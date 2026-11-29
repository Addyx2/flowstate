import { ImageResponse } from "next/og";

// iPhones use a PNG for the home-screen icon (they ignore the SVG one).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#121110", color: "#edebe6", fontSize: 112, fontFamily: "serif" }}>
        F
      </div>
    ),
    size,
  );
}
