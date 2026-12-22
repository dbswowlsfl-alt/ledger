"use client";

import { useEffect } from "react";
import { isLedgerDesktop } from "@/lib/popup";
import { applyTheme } from "@/lib/settings";

export function ThemeBoot() {
  useEffect(() => {
    applyTheme();
    if (isLedgerDesktop()) {
      document.documentElement.classList.add("ledger-desktop");
    }
  }, []);
  return null;
}
