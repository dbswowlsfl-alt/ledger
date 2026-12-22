export type LedgerDesktopBridge = {
  isDesktop: true;
  setCollapsed: (collapsed: boolean) => void;
  setAlwaysOnTop: (enabled: boolean) => void;
  setMinimizeToTray: (enabled: boolean) => void;
  getAutoLaunch: () => Promise<boolean>;
  setAutoLaunch: (enabled: boolean) => Promise<boolean>;
};

declare global {
  interface Window {
    ledgerDesktop?: LedgerDesktopBridge;
  }
}

export function isLedgerDesktop(): boolean {
  return typeof window !== "undefined" && Boolean(window.ledgerDesktop?.isDesktop);
}

export function isLedgerPopupMode(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("popup") === "1";
}

export function notifyDesktopCollapsed(collapsed: boolean): void {
  window.ledgerDesktop?.setCollapsed(collapsed);
}

export function notifyDesktopAlwaysOnTop(enabled: boolean): void {
  window.ledgerDesktop?.setAlwaysOnTop(enabled);
}

export function notifyDesktopMinimizeToTray(enabled: boolean): void {
  window.ledgerDesktop?.setMinimizeToTray(enabled);
}
