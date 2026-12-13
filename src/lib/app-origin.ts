// A hosted build can inherit a development .env value. Only trust configured
// origins and the hosting platform, never request headers for server-side probes.
export function appOrigin(configured = process.env.NEXT_PUBLIC_APP_URL) {
  const value = configured?.trim();
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const hosted = process.env.VERCEL_ENV === "production" && domain && /^[a-z0-9.-]+$/i.test(domain);
  if (value) {
    try {
      const url = new URL(value);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if ((!hosted || !local) && ["http:", "https:"].includes(url.protocol)) return url.origin;
    } catch {
      // A missing or invalid public URL uses the deployment default below.
    }
  }
  return hosted ? "https://" + domain : "http://localhost:3000";
}
