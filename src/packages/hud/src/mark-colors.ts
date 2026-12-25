/** The colours a mark draws its level and its number in. */
import type { HUDConfig, HUDVendor } from "./model.ts";

export function statusColor(level: HUDVendor["level"]): string {
  return level === "critical"
    ? "#ff453a"
    : level === "warning"
      ? "#ffd23f"
      : level === "normal"
        ? "#3ddc84"
        : "#8e8e93";
}

// Keep the ring colours intact. Text needs darker ink on light surfaces
// and brighter reds and neutrals on dark surfaces.
const textPalette = new Map([
  ["#3ddc84", { light: "#196732", dark: "#56e69a" }],
  ["#ffd23f", { light: "#805500", dark: "#ffda63" }],
  ["#ff453a", { light: "#bd1829", dark: "#ff766c" }],
  ["#8e8e93", { light: "#50535b", dark: "#d0d2da" }],
]);

export function simpleTextColor(color: string, light: boolean): string {
  return textPalette.get(color)?.[light ? "light" : "dark"] ?? color;
}

export function simpleNumberColor(
  config: Pick<HUDConfig, "greyNumbers" | "greyNumberOpacity">,
  light: boolean,
  levelColor: string,
): string {
  const color = simpleTextColor(levelColor, light);
  if (!config.greyNumbers) return color;
  // Keep the user's chosen transparency; only move the grey toward the ink so
  // it remains legible on both surfaces.
  const shade = light ? 48 : 224;
  return `rgba(${shade}, ${shade}, ${shade}, ${config.greyNumberOpacity})`;
}
