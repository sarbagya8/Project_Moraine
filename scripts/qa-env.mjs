import { randomBytes } from "node:crypto";
import { hashScryptPassword } from "../src/lib/auth-protocol.ts";
export const base = "http://127.0.0.1:3167";
export const qaEnv = {
  ...process.env,
  MORAINE_QA: "1",
  NODE_ENV: "production",
  NEXT_PUBLIC_APP_URL: base,
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3158",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SESSION_SECRET: randomBytes(36).toString("hex"),
  DEMO_MODE: "true",
  WHATSAPP_NOTIFICATIONS_ENABLED: "false",
  WHATSAPP_RECIPIENT_NUMBER: "",
  WHATSAPP_ACCESS_TOKEN: "",
  META_APP_SECRET: "",
  ADMIN_API_KEY: "fixture",
  DEVICE_API_KEY: "fixture",
  MONITOR_BASE_URL: base,
  MONITOR_TOKEN: randomBytes(36).toString("hex"),
  MONITOR_EMAIL: "test@example.invalid",
  MONITOR_PASSWORD: "test-123456",
  AUTHORITY_USERNAME: "drill",
  AUTHORITY_PASSWORD_HASH: hashScryptPassword("trail-1234"),
};
