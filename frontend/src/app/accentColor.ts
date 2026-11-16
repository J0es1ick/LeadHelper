export function normalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, "");
  if (/^[\da-f]{3}$/i.test(hex))
    return "#" + [...hex.toLowerCase()].map((c) => c + c).join("");
  return /^[\da-f]{6}$/i.test(hex) ? "#" + hex.toLowerCase() : null;
}

export function rgbFromHex(hex: string): number[] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

export function hexFromRgb(rgb: number[]): string {
  return (
    "#" +
    rgb
      .map((c) =>
        Math.round(Math.max(0, Math.min(255, c)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function mix(hex: string, target: number, amount: number): string {
  return hexFromRgb(rgbFromHex(hex).map((c) => c + (target - c) * amount));
}

export function luminance(hex: string): number {
  const rgb = rgbFromHex(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

// Keep the selected color intact in decoration; derive legible action surfaces.
export function customAccent(hex: string) {
  let base = hex;
  for (
    let amount = 0;
    1.05 / (luminance(base) + 0.05) < 4.6 && amount <= 1;
    amount += 0.01
  )
    base = mix(hex, 0, amount);
  return {
    base,
    deep: mix(base, 0, 0.18),
    tint: mix(hex, 255, 0.72),
    wash: mix(hex, 255, 0.94),
  };
}
