import { BrandLogo } from "@/components/shared/brand-logo";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import NepalExplorer from "./explorer";
import "@/components/shared/nepal-map.css";

export const metadata = {
  title: "Nepal Himalaya",
  description:
    "Explore Himalayan peaks, passes, hiking trails and estimated terrain heights in Nepal.",
};

export default function NepalMap() {
  return (
    <main className="atlas-page">
      <header>
        <BrandLogo variant="dark" size="sm" />
        <Link href="/">
          <ArrowLeft size={16} /> Back home
        </Link>
      </header>
      <NepalExplorer />
    </main>
  );
}
