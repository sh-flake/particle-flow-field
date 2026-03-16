import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: parseInt(process.env.PORT || "3000"),
    host: "0.0.0.0",
  },
});
