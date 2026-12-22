import type { Config } from "tailwindcss";
const config: Config = { content: ["./src/**/*.{ts,tsx}"], theme: { extend: { colors: { ink: "#12252b", leaf: "#d8f36a", paper: "#f6f7f2", ocean: "#315e65" } } }, plugins: [] };
export default config;
