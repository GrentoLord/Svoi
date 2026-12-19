import type { CapacitorConfig } from "@capacitor/cli";

// APK — оболочка вокруг опубликованного сайта «Свои».
// Адрес и название приходят из GitHub Actions (APP_URL, APP_NAME).
const url = process.env.APP_URL;

const config: CapacitorConfig = {
  appId: process.env.APP_ID || "app.svoi.messenger",
  appName: process.env.APP_NAME || "Свои",
  webDir: "www",
  server: url ? { url, cleartext: false } : undefined,
};

export default config;
