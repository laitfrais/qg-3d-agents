"use client";

import { useEffect } from "react";
import { MOBILE_QUERY, TOUCH_QUERY } from "./use-mobile";

/** A smaller loss of height is a browser toolbar, not a keyboard. */
const KEYBOARD_MIN_HEIGHT = 120;
const TEXT_FIELD = "textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url]";

/**
 * Tracks the on-screen keyboard through the Visual Viewport API and publishes it on <html>:
 * data-qg-keyboard, --qg-kb (height hidden at the bottom), --qg-vv-top and --qg-vvh.
 * Android shrinks the whole page (see `interactiveWidget` in layout.tsx), so --qg-kb stays
 * at 0 there; iOS only shrinks the visual viewport.
 */
export function useVisualViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let width = 0;
    let fullHeight = 0;
    let frame = 0;

    const reset = () => {
      delete root.dataset.qgKeyboard;
      root.style.removeProperty("--qg-kb");
      root.style.removeProperty("--qg-vv-top");
      root.style.removeProperty("--qg-vvh");
    };

    const update = () => {
      // Pinch zoom also shrinks the visual viewport: leave the layout alone then.
      const phone = window.matchMedia(MOBILE_QUERY).matches || window.matchMedia(TOUCH_QUERY).matches;
      if (!phone || viewport.scale > 1.01) return reset();
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fullHeight = 0;
      }
      fullHeight = Math.max(fullHeight, window.innerHeight);
      const shrunk = fullHeight - viewport.height > KEYBOARD_MIN_HEIGHT;
      // Once open, the keyboard only counts as closed when the height comes back: a tap on a
      // button blurs the field first, and the layout must not move under the finger.
      const open = shrunk && (root.dataset.qgKeyboard !== undefined || Boolean(document.activeElement?.matches(TEXT_FIELD)));
      if (!open) return reset();
      const opened = root.dataset.qgKeyboard === undefined;
      const height = `${Math.round(viewport.height)}px`;
      const resized = root.style.getPropertyValue("--qg-vvh") !== height;
      root.dataset.qgKeyboard = "";
      root.style.setProperty("--qg-kb", `${Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))}px`);
      root.style.setProperty("--qg-vv-top", `${Math.round(viewport.offsetTop)}px`);
      root.style.setProperty("--qg-vvh", height);
      if (opened || resized) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const field = document.activeElement;
          if (field?.matches(TEXT_FIELD)) field.scrollIntoView({ block: "nearest" });
        });
      }
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", update);
      reset();
    };
  }, []);
}
