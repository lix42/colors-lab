import { defineConfig } from "@pandacss/dev";
import { INK_ON_COLOR } from "./src/color/hsl";
import { SCHEME_COLORS } from "./src/hsl/theme";

// A picker scheme token: the light value by default, the dark one under `data-scheme="dark"`.
const schemeToken = (key: keyof typeof SCHEME_COLORS.light) => ({
  value: { base: SCHEME_COLORS.light[key], _schemeDark: SCHEME_COLORS.dark[key] },
});

export default defineConfig({
  // v2 no longer injects these implicitly; without them there are no default utilities, tokens or conditions
  presets: ["@pandacss/preset-base", "@pandacss/preset-panda"],

  // Whether to use css reset
  preflight: true,

  // Where to look for your css declarations
  include: ["./src/**/*.{js,jsx,ts,tsx}"],

  // Files to exclude
  exclude: [],

  conditions: {
    extend: {
      // The picker root carries `data-scheme` (spec §7); semantic tokens declare their dark values
      // on it, so the root and everything inside it pick them up.
      schemeDark: "[data-scheme=dark] &",
    },
  },

  theme: {
    extend: {
      tokens: {
        fonts: {
          body: { value: "'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif" },
          mono: { value: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" },
        },
        // The patch pitch (spec §4.4, §7): the grid, the peek strips and the texture share it.
        sizes: { patch: { value: "48px" } },
        spacing: { patchGap: { value: "4px" } },
      },
      semanticTokens: {
        colors: {
          picker: {
            ground: schemeToken("ground"),
            surface: schemeToken("surface"),
            ink: schemeToken("ink"),
            muted: schemeToken("muted"),
            line: schemeToken("line"),
            // Text on patches, swatch and confirm button, chosen by `contrastInk`; the same in both schemes.
            inkOnColor: {
              dark: { value: INK_ON_COLOR.dark },
              light: { value: INK_ON_COLOR.light },
            },
          },
        },
      },
    },
  },

  // The output directory for your css system
  outdir: "styled-system",
});
