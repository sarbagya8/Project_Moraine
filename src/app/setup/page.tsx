import Link from "next/link";
import { SetupConsole } from "@/components/setup-console";
import { BrandLogo } from "@/components/shared/brand-logo";

const steps = [
  {
    title: "Apply the database migration",
    body: "Run migrations 001 through 021 in numeric order. Apply only missing migrations after a backup.",
  },
  {
    title: "Set server environment variables",
    body: "Configure Supabase, access keys, responder sign-in and the public HTTPS address. Web Push uses the server session secret.",
  },
  {
    title: "Keep physical runs real",
    body: "Use DEMO_MODE=false while checking the ESP32, dashboards, GPS, SOS duplicate protection, response briefs, and persistence.",
  },
  {
    title: "Try a private notification",
    body: "Open Responder Settings, turn on alerts and send a test to your own browser. This creates no SOS case.",
  },
];

export default function SetupPage() {
  return (
    <main className="setup-shell min-h-screen bg-slate-50 text-slate-950">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <nav className="flex flex-wrap items-center justify-between gap-3">
          <BrandLogo size="md" />
          <div className="flex flex-wrap gap-2">
            <Link
              href="/user/login"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold"
            >
              Trekker Portal
            </Link>
            <Link
              href="/responder/login"
              className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white"
            >
              Responder Command
            </Link>
          </div>
        </nav>

        <header className="mt-8 overflow-hidden rounded-[2rem] bg-slate-950 p-6 text-white shadow-xl sm:p-9">
          <p className="text-xs font-black tracking-[0.18em] text-teal-300">SETUP AND CONNECTION</p>
          <h1 className="mt-3 max-w-4xl text-4xl font-black tracking-tight sm:text-5xl">
            Connect, verify, and field-test MORAINE safely.
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-slate-300">
            Check database access, device connections and browser alerts before heading out.
          </p>
        </header>

        <section className="my-6 grid gap-3 md:grid-cols-2">
          {steps.map((step, index) => (
            <article
              key={step.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-900 text-xs font-black text-white">
                  {index + 1}
                </span>
                <h2 className="text-base font-black text-slate-900">{step.title}</h2>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
            </article>
          ))}
        </section>

        <SetupConsole />

        <p className="mt-8 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
          MORAINE is an emergency-support prototype. Keep a charged phone, local emergency contacts,
          and a manual communication method available during every field test.
        </p>
      </div>
    </main>
  );
}
