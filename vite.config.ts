import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** PDF.js yardımcı dosyaları (CMap, standart fontlar, WASM çözücüler) lokalden /pdfjs/ altında sunulur. */
function pdfjsAssets(): Plugin {
  const root = new URL("./node_modules/pdfjs-dist/", import.meta.url);
  const files = ["cmaps", "standard_fonts", "wasm", "iccs"].flatMap((dir) =>
    readdirSync(new URL(`${dir}/`, root)).map((name) => `${dir}/${name}`),
  );
  return {
    name: "pdfjs-assets",
    configureServer(server) {
      server.middlewares.use("/pdfjs/", (req, res, next) => {
        const file = req.url?.slice(1).split("?")[0] ?? "";
        if (!files.includes(file)) return next();
        if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        if (file.endsWith(".js")) res.setHeader("Content-Type", "text/javascript");
        res.end(readFileSync(new URL(file, root)));
      });
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: "asset", fileName: `pdfjs/${file}`, source: readFileSync(new URL(file, root)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
});
