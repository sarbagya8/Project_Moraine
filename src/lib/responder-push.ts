import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHmac,
  ECDH,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { z } from "zod";
import { env } from "./env";

export const pushCookie = "moraine_push";
const subscriptions = "responder_push_subscriptions";
const reports = "responder_push_reports";
const providers = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
]);

function supportedEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.pathname.length > 1 &&
      (providers.has(url.hostname) || /^[a-z0-9.-]+\.notify\.windows\.com$/.test(url.hostname))
    );
  } catch {
    return false;
  }
}

function validPoint(value: string) {
  try {
    const key = Buffer.from(value, "base64url");
    return key.length === 65 && key[0] === 4 && ECDH.convertKey(key, "prime256v1").length === 65;
  } catch {
    return false;
  }
}

export const pushSubscription = z.object({
  endpoint: z.string().max(3072).refine(supportedEndpoint),
  keys: z.object({
    p256dh: z
      .string()
      .regex(/^[\w-]{87}$/)
      .refine(validPoint),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
  expirationTime: z.number().int().positive().nullish(),
});

type Subscription = z.infer<typeof pushSubscription>;
type Device = { id: string; payload: string; expires_at: string };

function derive(label: string) {
  if (env.sessionSecret.length < 32) throw new Error("Missing session secret");
  return Buffer.from(
    hkdfSync(
      "sha256",
      env.sessionSecret,
      new URL(env.appUrl).origin,
      `moraine/push/v1/${label}`,
      32,
    ),
  );
}

function vapid() {
  const pair = createECDH("prime256v1");
  const privateKey = derive("vapid");
  pair.setPrivateKey(privateKey);
  return {
    subject: env.appUrl.startsWith("https:") ? env.appUrl : "https://project-moraine.vercel.app",
    publicKey: pair.getPublicKey().toString("base64url"),
    privateKey: privateKey.toString("base64url"),
  };
}

function audience() {
  return derive(`audience/${env.demoMode}/${env.authorityUsername}`).toString("hex");
}

function encrypt(id: string, sub: Subscription) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive("storage"), iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(sub)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}

function decrypt(device: Device) {
  const packed = Buffer.from(device.payload, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", derive("storage"), packed.subarray(0, 12));
  decipher.setAAD(Buffer.from(device.id));
  decipher.setAuthTag(packed.subarray(-16));
  const bytes = Buffer.concat([decipher.update(packed.subarray(12, -16)), decipher.final()]);
  return pushSubscription.parse(JSON.parse(bytes.toString("utf8")));
}

export async function pushSettings(db: SupabaseClient, id?: string) {
  const scope = audience();
  const [active, recent] = await Promise.all([
    db
      .from(subscriptions)
      .select("id,expires_at")
      .eq("audience", scope)
      .gt("expires_at", new Date().toISOString()),
    db
      .from(reports)
      .select("sos_event_id,attempted,accepted,created_at")
      .eq("audience", scope)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (active.error || recent.error) throw new Error("Unable to read push status");
  return {
    publicKey: vapid().publicKey,
    expiresAt: active.data.find((row) => row.id === id)?.expires_at ?? null,
    devices: active.data.length,
    recent: recent.data,
    demo: env.demoMode,
    whatsapp: env.whatsappNotificationsEnabled,
  };
}

export async function registerPush(db: SupabaseClient, sub: Subscription, sessionEnd: number) {
  const expires = Math.min(sessionEnd * 1000, sub.expirationTime ?? Infinity);
  if (expires <= Date.now()) throw new Error("Expired subscription");
  const scope = audience();
  const id = createHmac("sha256", derive("device"))
    .update(scope)
    .update(sub.endpoint)
    .digest("hex");
  await db.from(subscriptions).delete().lte("expires_at", new Date().toISOString());
  const { error } = await db.from(subscriptions).upsert({
    id,
    audience: scope,
    payload: encrypt(id, sub),
    expires_at: new Date(expires).toISOString(),
  });
  if (error) throw new Error("Unable to store subscription");
  return id;
}

export async function removePush(db: SupabaseClient, id?: string, expiresAt?: string) {
  if (!id || !/^[0-9a-f]{64}$/.test(id)) return;
  const query = db.from(subscriptions).delete().eq("id", id).eq("audience", audience());
  if (expiresAt) query.eq("expires_at", expiresAt);
  const { error } = await query.abortSignal(AbortSignal.timeout(3500));
  if (error) throw new Error("Unable to revoke subscription");
}

async function send(db: SupabaseClient, device: Device, kind: "test" | "sos") {
  if (env.demoMode) return "simulated";
  if (Date.parse(device.expires_at) <= Date.now()) return "expired";
  try {
    await sendNotification(decrypt(device), kind, {
      vapidDetails: vapid(),
      TTL: kind === "test" ? 30 : 90,
      urgency: "high",
      timeout: 4000,
    });
    return "accepted";
  } catch (error) {
    const code = (error as { statusCode?: number })?.statusCode;
    if (code === 404 || code === 410) {
      await removePush(db, device.id, device.expires_at).catch(() => {});
      return "expired";
    }
    return "failed";
  }
}

export async function testPush(db: SupabaseClient, id?: string) {
  if (!id || !/^[0-9a-f]{64}$/.test(id)) return "expired";
  const { data, error } = await db
    .from(subscriptions)
    .select("id,payload,expires_at")
    .eq("audience", audience())
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Unable to check subscription");
  return data ? send(db, data, "test") : "expired";
}

export async function notifyResponders(db: SupabaseClient, eventId: string) {
  if (env.demoMode || !env.portalAuthConfigured) return;
  const scope = audience();
  const { data, error } = await db
    .from(subscriptions)
    .select("id,payload,expires_at")
    .eq("audience", scope)
    .gt("expires_at", new Date().toISOString());
  if (error) throw new Error("Unable to load subscriptions");
  const { error: claimError } = await db.from(reports).insert({
    sos_event_id: eventId,
    audience: scope,
    attempted: data.length,
    accepted: data.length ? null : 0,
  });
  if (claimError?.code === "23505") return;
  if (claimError) throw new Error("Unable to record push attempt");
  if (!data.length) return;
  let accepted = 0;
  for (let start = 0; start < data.length; start += 6) {
    const outcomes = await Promise.all(
      data.slice(start, start + 6).map((device) => send(db, device, "sos")),
    );
    accepted += outcomes.filter((result) => result === "accepted").length;
  }
  const result = await db.from(reports).update({ accepted }).eq("sos_event_id", eventId);
  if (result.error) throw new Error("Unable to record push result");
}
