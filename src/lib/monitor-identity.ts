import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const issuer = "https://token.actions.githubusercontent.com";
const repository = "sarbagya8/Project_Moraine";
export const production = "https://project-moraine.vercel.app";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"), { timeoutDuration: 4000 });

export function acceptsWorkflow() {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") === production ||
    (process.env.VERCEL_ENV === "production" &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL === new URL(production).host)
  );
}

export async function fromWorkflow(token: string, getKey: JWTVerifyGetKey = keys) {
  if (!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(token) || token.length > 8192) return false;
  try {
    const { payload } = await jwtVerify(token, getKey, {
      issuer,
      audience: production + "/api/sentinel",
      algorithms: ["RS256"],
      maxTokenAge: "5m",
      requiredClaims: ["exp", "iat"],
    });
    return (
      payload.repository === repository &&
      payload.repository_id === "1318964670" &&
      payload.ref === "refs/heads/main" &&
      payload.workflow_ref ===
        repository + "/.github/workflows/moraine-sentinel.yml@refs/heads/main" &&
      (payload.event_name === "schedule" || payload.event_name === "workflow_dispatch")
    );
  } catch {
    return false;
  }
}
