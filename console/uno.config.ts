import presetHaloDesignTokens from "@halo-dev/design-tokens/unocss";
import { defineConfig, presetWind4, transformerCompileClass } from "unocss";

const PLUGIN_ID = "PluginS3ObjectStorage";
const halo = presetHaloDesignTokens({ preset: "wind4" });

export default defineConfig({
  presets: [
    presetWind4({
      dark: {
        dark: '[data-theme="dark"]',
      },
      variablePrefix: `${PLUGIN_ID}-`,
      preflights: {
        reset: false,
        property: {
          selector: ":where([data-theme])",
        },
      },
    }),
    { name: halo.name, theme: halo.theme },
  ],
  outputToCssLayers: {
    cssLayerName: (layer) => {
      if (layer === "properties") {
        return null;
      }
      return layer === "default"
        ? `halo-plugins.${PLUGIN_ID}.utilities`
        : `halo-plugins.${PLUGIN_ID}.${layer}`;
    },
  },
  transformers: [transformerCompileClass()],
});
