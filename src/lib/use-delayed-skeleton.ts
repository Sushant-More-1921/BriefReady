"use client";

import * as React from "react";

/**
 * Only shows a skeleton when loading genuinely takes longer than `delayMs`
 * (default 150ms), avoiding any skeleton flash on fast or cached loads.
 */
export function useDelayedSkeleton(loading: boolean, delayMs = 150): boolean {
  const [showSkeleton, setShowSkeleton] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(
      () => setShowSkeleton(loading),
      loading ? delayMs : 0
    );
    return () => clearTimeout(timer);
  }, [loading, delayMs]);

  return loading && showSkeleton;
}
