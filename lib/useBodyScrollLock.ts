"use client";

import { useLayoutEffect } from "react";

let lockCount = 0;
let previousOverflow = "";

/**
 * Prevents the page behind an open dialog/sheet from scrolling. Reference
 * counted, since more than one overlay can theoretically be mounted at once
 * (e.g. the export dialog opened while the mobile filter sheet is present) —
 * the lock only lifts once every active lock has released it.
 */
export function useBodyScrollLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;

    if (lockCount === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    lockCount++;

    return () => {
      lockCount--;
      if (lockCount === 0) document.body.style.overflow = previousOverflow;
    };
  }, [active]);
}
