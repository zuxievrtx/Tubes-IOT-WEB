"use client";

import dynamic from "next/dynamic";

// Leaflet touches `window` on import, so maps render on the client only.
const LazyMap = dynamic(() => import("./MapCanvas"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-light-surface-variant" aria-hidden="true" />,
});

export default LazyMap;
