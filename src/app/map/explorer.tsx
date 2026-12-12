"use client";

import dynamic from "next/dynamic";
const Map = dynamic(() => import("@/components/shared/safety-map"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading the Himalaya…</div>,
});

export default function NepalExplorer() {
  return <Map points={[]} explore="public" height="100%" />;
}
