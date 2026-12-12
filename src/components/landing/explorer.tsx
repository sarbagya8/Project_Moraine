"use client";
import Link from "next/link";
import Image from "next/image";
import { useState, useRef } from "react";
import { BrandLogo } from "@/components/shared/brand-logo";
import {
  Menu,
  X,
  ChevronDown,
  ArrowRight,
  Watch,
  Bluetooth,
  MapPin,
  Server,
  Headset,
  Backpack,
  RadioTower,
} from "lucide-react";

export function Navigation() {
  const [menu, open] = useState(false);
  const [portals, show] = useState(false);
  const [pinned, pin] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const mobile = useRef<HTMLButtonElement>(null);
  function close() {
    open(false);
    show(false);
    pin(false);
  }
  return (
    <header
      className="out-nav"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          (portals ? trigger : mobile).current?.focus();
          close();
        }
      }}
    >
      <div className="bound">
        <BrandLogo variant="dark" onClick={close} />
        <nav id="pages" aria-label="Main" data-open={menu}>
          {Object.entries({
            overview: "Overview",
            journey: "How it works",
            device: "The device",
            responders: "For responders",
            map: "Nepal map",
          }).map(([id, name]) => (
            <a key={id} href={id === "map" ? "/map" : "#" + id} onClick={close}>
              {name}
            </a>
          ))}
        </nav>
        <div
          className="sign"
          onMouseEnter={() => {
            if (matchMedia("(hover:hover)").matches) show(true);
          }}
          onMouseLeave={(e) => {
            if (!pinned && !e.currentTarget.contains(document.activeElement)) show(false);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              show(false);
              pin(false);
            }
          }}
        >
          <button
            ref={trigger}
            type="button"
            aria-expanded={portals}
            aria-controls="portals"
            onClick={() => {
              open(false);
              pin(!pinned);
              show(!pinned);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                show(true);
                requestAnimationFrame(() =>
                  document.querySelector<HTMLAnchorElement>("#portals a")?.focus(),
                );
              }
            }}
          >
            Sign in <ChevronDown size={17} />
          </button>
          <div id="portals" hidden={!portals}>
            <Link href="/user/login">
              <Backpack /> Trekker Portal
            </Link>
            <Link href="/responder/login">
              <RadioTower /> Responder Portal
            </Link>
          </div>
        </div>
        <button
          ref={mobile}
          className="hamburger"
          aria-controls="pages"
          aria-expanded={menu}
          aria-label="Navigation"
          onClick={() => {
            show(false);
            open(!menu);
          }}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}

const steps = [
  {
    icon: Watch,
    name: "Wearable",
    title: "A press starts the signal.",
    detail: "Hold the button to send an SOS to your phone, even without a pulse reading.",
    example: "Button held · Pulse unavailable",
  },
  {
    icon: Bluetooth,
    name: "Bluetooth",
    title: "The paired phone listens.",
    detail: "Keep the Trekker Portal open and the wearable connected by Bluetooth.",
    example: "Device paired · One press",
  },
  {
    icon: MapPin,
    name: "Phone GPS",
    title: "The phone adds a position.",
    detail:
      "With permission, the phone shares a fix and its accuracy. An older fix stays labeled as historical.",
    example: "Last fix 8 min ago · Historical",
  },
  {
    icon: Server,
    name: "Server",
    title: "The server saves the case.",
    detail:
      "With internet access, MORAINE saves the case and can alert responders who turned on notifications.",
    example: "Case recorded · Delivery pending",
  },
  {
    icon: Headset,
    name: "Responder",
    title: "A person reviews the case.",
    detail:
      "An authorized responder checks the age of each signal and can acknowledge the case. Acknowledgment alone does not confirm dispatch.",
    example: "Case acknowledged · Dispatch unknown",
  },
];

export function Journey() {
  const [step, set] = useState(0);
  const s = steps[step];
  return (
    <div className="journey">
      <div className="track" role="group" aria-label="Signal stages">
        {steps.map(({ icon: Icon, name }, i) => (
          <button key={name} aria-label={name} aria-pressed={step === i} onClick={() => set(i)}>
            <span>
              <Icon size={28} />
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="explain">
        <div aria-live="polite" key={s.name}>
          <h3>{s.title}</h3>
          <p>{s.detail}</p>
        </div>
        <div className="example">
          <strong>Demo only · No alerts sent</strong>
          {s.example}
        </div>
        <button
          onClick={() => set((step + 1) % steps.length)}
          aria-label={step === 4 ? "Restart demo" : "Next stage"}
        >
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}

export function Prototype() {
  const [bench, set] = useState(true);
  return (
    <figure className="prototype">
      <div>
        <Image
          key={String(bench)}
          src={bench ? "/prototype.jpg" : "/assembly.webp"}
          alt={
            bench
              ? "Actual ESP32 prototype with illuminated optical sensor and OLED on the workbench"
              : "Concept illustration of a possible enclosure and strap"
          }
          fill
          sizes="(max-width:800px) 90vw, 46vw"
        />
      </div>
      <figcaption>
        {bench ? "Photograph · Working prototype" : "Concept drawing · Proposed enclosure"}
      </figcaption>
      <div className="toggle">
        <button aria-pressed={bench} onClick={() => set(true)}>
          Prototype
        </button>
        <button aria-pressed={!bench} onClick={() => set(false)}>
          Design concept
        </button>
      </div>
    </figure>
  );
}
