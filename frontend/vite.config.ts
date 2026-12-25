import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  envDir: "..",
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
  },
});
