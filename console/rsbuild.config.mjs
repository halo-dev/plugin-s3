import { rsbuildConfig } from "@halo-dev/ui-plugin-bundler-kit/rsbuild";
import { pluginSass } from "@rsbuild/plugin-sass";
import { UnoCSSRspackPlugin } from "@unocss/webpack/rspack";
import Icons from "unplugin-icons/rspack";

export default rsbuildConfig({
  format: "esm",
  targetHaloVersion: "2.28.0",
  rsbuild: {
    resolve: {
      alias: {
        "@": "./src",
      },
    },
    plugins: [pluginSass()],
    tools: {
      rspack: {
        plugins: [
          Icons({ compiler: "vue3" }),
          UnoCSSRspackPlugin({
            configFile: "./uno.config.ts",
          }),
        ],
      },
    },
  },
});
