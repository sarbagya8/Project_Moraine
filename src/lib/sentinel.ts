export type CheckStatus = "healthy" | "warning" | "failed" | "unconfigured" | "unverified";
export const checkNames = [
  "website",
  "trekker",
  "responder",
  "manifest",
  "image",
  "api",
  "database",
  "integrity",
  "notifications",
  "authentication",
  "history",
] as const;
export type Checks = Record<(typeof checkNames)[number], CheckStatus>;
export type Review = {
  run_id: string;
  kind: "manual" | "scheduled" | "daily";
  status: CheckStatus;
  duration_ms: number;
  checks: Checks;
};
export type Probe = Pick<Checks, "database" | "integrity" | "notifications" | "history">;
const day = 86400000;
const offset = (3 * 60 + 17) * 60000;

export function schedule(now: number) {
  const slot = Math.floor((now - offset) / day);
  const full = slot % 3 === 0;
  return {
    full,
    runId: (full ? "scheduled-" : "daily-") + slot,
    next: new Date((slot - (slot % 3) + 3) * day + offset).toISOString(),
  };
}

export function overall(checks: Checks, daily: boolean): CheckStatus {
  const values = daily ? [checks.website, checks.api, checks.database] : Object.values(checks);
  if (values.includes("failed")) return "failed";
  if (values.includes("warning") || values.includes("unconfigured")) return "warning";
  return values.includes("unverified") ? "unverified" : "healthy";
}

type Options = {
  url: string;
  email?: string;
  password?: string;
  runId: string;
  kind: Review["kind"];
  probe: () => Promise<Probe>;
  request?: typeof fetch;
};

export function safeOrigin(url: string) {
  const base = new URL(url);
  if (
    (base.protocol !== "https:" &&
      !(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname))) ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  )
    throw new Error("Invalid monitor origin");
  return base.origin;
}

export async function runReview({
  url,
  email,
  password,
  runId,
  kind,
  probe,
  request = fetch,
}: Options): Promise<Review> {
  const start = Date.now();
  const daily = kind === "daily";
  const checks = Object.fromEntries(checkNames.map((key) => [key, "unverified"])) as Checks;
  const get = (path: string, init?: RequestInit) =>
    request(safeOrigin(url) + path, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8500),
      ...init,
    });
  async function verify(name: keyof Checks, fn: () => Promise<boolean>) {
    try {
      checks[name] = (await fn()) ? "healthy" : "failed";
    } catch {
      checks[name] = "failed";
    }
  }
  async function page(path: string, expected: RegExp) {
    const response = await get(path);
    return response.ok && expected.test(await response.text());
  }
  async function authentication() {
    if (!email || !password) {
      checks.authentication = "unconfigured";
      return;
    }
    await verify("authentication", async () => {
      const login = await get("/api/auth/trekker/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!login.ok) return false;
      const cookie = login.headers.get("set-cookie")?.split(";")[0];
      if (!cookie) return false;
      const headers = { cookie };
      let own = false;
      let signedOut = false;
      try {
        const identity = await get("/api/trekker/me?scope=identity", { headers });
        own = identity.ok && (await identity.json()).data?.authorized === true;
      } finally {
        const logout = await get("/api/auth/logout", { method: "POST", headers });
        signedOut =
          logout.ok &&
          (await logout.json()).data?.signedOut === true &&
          /max-age=0/i.test(logout.headers.get("set-cookie") || "");
      }
      return own && signedOut;
    });
  }
  const tasks = [
    verify("website", () => page("/", /Follow the signal/i)),
    verify("api", async () => {
      const r = await get(daily ? "/api/health?deep=true" : "/api/health");
      const data = (await r.json()).data;
      if (daily)
        checks.database =
          data?.databaseStatus === "reachable" && data?.hardwareSchemaReady === true
            ? "healthy"
            : "failed";
      return r.ok && data?.service === "MORAINE API";
    }),
  ];
  if (!daily)
    tasks.push(
      verify("trekker", () => page("/user/login", /Trekker sign in/i)),
      verify("responder", () => page("/responder/login", /Responder sign in/i)),
      verify("manifest", () => page("/manifest.webmanifest", /MORAINE/)),
      verify("image", async () => {
        const images = await Promise.all(
          ["/field.webp", "/prototype.jpg", "/moraine.jpg"].map(async (file) => {
            const r = await get(file);
            return (
              r.ok &&
              r.headers.get("content-type")?.startsWith("image/") &&
              (await r.arrayBuffer()).byteLength > 5000
            );
          }),
        );
        return images.every(Boolean);
      }),
      authentication(),
      probe()
        .then((result) => {
          for (const key of ["database", "integrity", "notifications", "history"] as const)
            checks[key] = ["healthy", "warning", "failed", "unconfigured", "unverified"].includes(
              result[key],
            )
              ? result[key]
              : "unverified";
        })
        .catch(() => {
          checks.database = "failed";
        }),
    );
  await Promise.all(tasks);
  return {
    run_id: runId,
    kind,
    status: overall(checks, daily),
    duration_ms: Date.now() - start,
    checks,
  };
}
