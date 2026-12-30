"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Same conditions as the `mobile:` and `touch:` CSS variants in globals.css. */
export const MOBILE_QUERY =
  "(max-width: 767px), ((max-height: 499px) and (orientation: landscape) and (pointer: coarse)), ((max-width: 1023px) and (orientation: portrait) and (pointer: coarse))";
export const TOUCH_QUERY = "(pointer: coarse) and (hover: none)";

/** False during server rendering and hydration, then follows the media query. */
function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
export const useIsTouch = () => useMediaQuery(TOUCH_QUERY);
