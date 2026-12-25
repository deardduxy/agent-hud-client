import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultHUDConfig, simpleNumberColor } from "@agent-hud/hud/model";
import {
  getScreenHUDConfig,
  parseHUDConfigStore,
  updateScreenHUDConfig,
} from "../src/lib/hud-config-store.ts";

const screen = { id: "main", monitorIndex: 0, hasNotch: false };
const second = { ...screen, id: "second", monitorIndex: 1 };
const saved = { version: 3 as const, global: {}, screens: {} };

test("older HUD settings use opaque text tuned to each surface", () => {
  const config = getScreenHUDConfig(saved, screen);
  assert.equal(config.greyNumbers, false);
  assert.equal(config.greyNumberOpacity, 1);
  assert.equal(simpleNumberColor(config, true, "#ffd23f"), "#805500");
});

test("grey numbers persist per display and use neutral text in both themes", () => {
  const updated = updateScreenHUDConfig(saved, screen.id, {
    greyNumbers: true,
    greyNumberOpacity: 0.25,
  });
  const restored = parseHUDConfigStore(JSON.parse(JSON.stringify(updated)))!;
  const config = getScreenHUDConfig(restored, screen);
  assert.equal(
    simpleNumberColor(config, true, "#ffd23f"),
    "rgba(48, 48, 48, 0.25)",
  );
  assert.equal(
    simpleNumberColor(config, false, "#ff453a"),
    "rgba(224, 224, 224, 0.25)",
  );
  assert.equal(getScreenHUDConfig(restored, second).greyNumbers, false);

  const colored = updateScreenHUDConfig(restored, screen.id, {
    greyNumbers: false,
  });
  const coloredConfig = getScreenHUDConfig(colored, screen);
  assert.equal(simpleNumberColor(coloredConfig, false, "#ff453a"), "#ff766c");
  assert.equal(coloredConfig.greyNumberOpacity, 0.25);

  const reset = updateScreenHUDConfig(restored, screen.id, {
    greyNumbers: defaultHUDConfig.greyNumbers,
    greyNumberOpacity: defaultHUDConfig.greyNumberOpacity,
  });
  assert.equal(getScreenHUDConfig(reset, screen).greyNumbers, false);
  assert.equal(getScreenHUDConfig(reset, screen).greyNumberOpacity, 1);
});

test("invalid saved opacity falls back to full opacity", () => {
  for (const opacity of [-0.1, 0.2, 1.1, Infinity, "0.5", null]) {
    const store = parseHUDConfigStore({
      ...saved,
      screens: { main: { greyNumbers: true, greyNumberOpacity: opacity } },
    })!;
    assert.equal(getScreenHUDConfig(store, screen).greyNumberOpacity, 1);
  }
});

test("compact HUD status text has sufficient contrast on both surfaces", () => {
  const brightness = (hex: string) => {
    const [r, g, b] = hex
      .slice(1)
      .match(/../g)!
      .map((part) => {
        const c = parseInt(part, 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const light of [true, false]) {
    const bg = brightness(light ? "#f5f5f5" : "#202020");
    for (const color of ["#3ddc84", "#ffd23f", "#ff453a", "#8e8e93"]) {
      const fg = brightness(simpleNumberColor(defaultHUDConfig, light, color));
      assert.ok((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5);
    }
  }
});
