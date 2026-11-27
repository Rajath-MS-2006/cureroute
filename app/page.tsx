"use client";

import dynamic from "next/dynamic";

// The app reads localStorage, the microphone and geolocation, so it renders client-side only.
const CureRouteApp = dynamic(() => import("@/components/CureRouteApp"), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading CureRoute">
      <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
    </div>
  ),
});

export default function Home() {
  return <CureRouteApp />;
}
