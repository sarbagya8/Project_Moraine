import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  Radio,
  Bluetooth,
  MapPinned,
  ShieldCheck,
  Activity,
  CircleAlert,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Navigation, Journey, Prototype } from "./explorer";
import "./landing.css";

function WatchDisplay() {
  return (
    <div className="field-photo">
      <div className="field-crop">
        <Image
          src="/field.webp"
          alt="Concept of a trekker checking a wrist display in the Himalayas"
          fill
          priority
          sizes="(max-width:760px) min(150vw, 900px), (max-width:1100px) 1360px, 110vw"
        />
        <svg
          className="watch-display"
          viewBox="0 0 1860 846"
          role="img"
          aria-label="Demo readings. Pulse 82 beats per minute, blood oxygen 97 percent, altitude 3,420 meters."
        >
          <defs>
            <linearGradient id="screen" x1="0" y1="0" x2=".87" y2="1">
              <stop stopColor="#10232b" />
              <stop offset=".58" stopColor="#031015" />
              <stop offset="1" stopColor="#071417" />
            </linearGradient>
          </defs>
          <g transform="matrix(1 -.117 -.01 1 1274 324)">
            <path
              fill="url(#screen)"
              d="M12 0 H222 Q234 0 235 13 L239 156 Q239 167 228 168 L10 160 Q-4 160 -3 148 L0 11 Q0 0 12 0Z"
            />
            <g transform="translate(14 14)" fill="#f2fffb" fontWeight="700">
              <g transform="translate(4 5)" fill="#ff7e66">
                <path className="watch-heart" d="M10 17 2 9C-4 1 5 -4 10 2 15 -4 24 1 18 9Z" />
              </g>
              <text x="32" y="21" fill="#ffa48e" fontSize="19">
                BPM
              </text>
              <text x="116" y="22" fill="#74e5f6" fontSize="20">
                SpO₂
              </text>
              <path stroke="#38505a" d="M100 5V77 M2 88H207" />
              <text x="0" y="73" fontSize="58">
                82
              </text>
              <text x="113" y="76" fontSize="56">
                97
              </text>
              <text x="181" y="74" fontSize="26" fill="#74e5f6">
                %
              </text>
              <path
                fill="none"
                stroke="#caf677"
                strokeWidth="3.6"
                strokeLinejoin="round"
                d="m4 126 13-26 10 16 6-9 13 21z"
              />
              <text x="57" y="132" fill="#d3fa85" fontSize="42" fontWeight="650">
                3,420<tspan fontSize="27"> m</tspan>
              </text>
              <path
                className="watch-scan"
                d="M1 88H207"
                stroke="#8af5fa"
                strokeWidth="2"
                strokeDasharray="33 211"
              />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

export function LandingPage() {
  return (
    <div className="outdoor">
      <a href="#overview" className="sr-only focus:not-sr-only">
        Skip to overview
      </a>
      <Navigation />
      <main>
        <section className="summit" id="overview">
          <WatchDisplay />
          <div className="bound">
            <div className="kicker">
              <Radio size={20} /> Trekker safety · Nepal
            </div>
            <h1>
              An SOS with
              <br />
              more context<span>.</span>
            </h1>
            <p>
              On Nepal’s mountain trails, MORAINE connects your wearable and phone so responders can
              see your last shared location, symptoms and readings.
            </p>
            <div className="actions">
              <a className="launch" href="#journey">
                Explore MORAINE <ArrowDown size={18} />
              </a>
              <Link href="/user/login">
                Trekker sign in <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
          <a className="render-label" href="#device">
            Concept · Demo readings <ArrowUpRight size={15} />
          </a>
        </section>
        <div className="ribbon" id="capabilities">
          <div className="bound">
            {(
              [
                [Bluetooth, "Bluetooth pairing"],
                [MapPinned, "Himalayan terrain"],
                [Activity, "Pulse & SpO₂"],
                [ShieldCheck, "Responder access"],
              ] as const
            ).map(([Icon, label]) => (
              <span key={label}>
                <Icon />
                {label}
              </span>
            ))}
          </div>
        </div>
        <section className="bound story" id="journey">
          <div className="kicker">How it works</div>
          <div className="chapter">
            <h2>Follow the signal.</h2>
            <p>
              Follow a sample SOS from the button on your wrist to the responder who reviews it.
            </p>
          </div>
          <Journey />
        </section>
        <section id="device" className="bench">
          <div className="bound split">
            <Prototype />
            <div>
              <div className="kicker">The device</div>
              <h2>Built around a physical button.</h2>
              <p>
                Hold the button for 0.8 seconds to alert your paired phone. You can also send an SOS
                from the Trekker Portal without a wearable.
              </p>
              <dl>
                {[
                  ["Controller", "ESP32-C3"],
                  ["Optical sensor", "MAX30102"],
                  ["Phone link", "Bluetooth Low Energy"],
                  ["Position source", "Phone browser"],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
        <section className="bound split" id="responders">
          <div>
            <div className="kicker">For responders</div>
            <h2>Read the case behind the pin.</h2>
            <p>
              Place the last GPS fix among peaks, passes and trails. Check its age and accuracy
              before reviewing the case.
            </p>
            <div className="actions">
              <Link className="launch" href="/map">
                Explore Nepal <MapPinned size={18} />
              </Link>
              <Link href="/responder/login">
                Responder sign in <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
          <figure>
            <Image
              src="/khumjung.webp"
              alt="Two trekkers crossing rocky ground on the Everest Base Camp trail"
              width={1480}
              height={987}
              sizes="(max-width: 760px) 90vw, (max-width: 1480px) 44vw, 680px"
            />
            <figcaption>Khumjung, Nepal · Photograph by Polina Kneis</figcaption>
          </figure>
        </section>
        <section className="brief" id="about">
          <div className="bound split">
            <div>
              <div className="kicker">About MORAINE</div>
              <h2>Before you set out.</h2>
              <p>
                MORAINE is a trekking safety prototype by Sarbagya, Ayush, Michael and Raunak. Carry
                another way to call for help.
              </p>
            </div>
            <div>
              {[
                [
                  "What needs to stay connected?",
                  "Keep the Trekker Portal open on a compatible phone. The wearable needs Bluetooth. Sending an SOS to the server needs internet. There is no satellite link. GPS may be unavailable.",
                ],
                [
                  "Who receives an SOS?",
                  "Responders who enable alerts can get a private notification and open the case in MORAINE. Profile contacts are for reference. A notification does not confirm a rescue.",
                ],
                [
                  "What if a reading is missing?",
                  "You can send an SOS without GPS or sensor data. Motion and sensor contact affect readings. This prototype cannot diagnose illness or guarantee a response.",
                ],
              ].map(([q, a], i) => (
                <details key={q} open={!i}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer>
        <div className="bound">
          <BrandLogo variant="dark" />
          <span>
            <CircleAlert size={16} /> Prototype · No guaranteed dispatch
          </span>
          <Link href="/user/login">Trekker Portal ↗</Link>
          <Link href="/responder/login">Responder Portal ↗</Link>
        </div>
      </footer>
    </div>
  );
}
