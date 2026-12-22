const THEME_KEY = "ledger-theme";
const TOP_KEY = "ledger-always-on-top";
const TRAY_KEY = "ledger-minimize-to-tray";

export const SETTINGS_EVENT = "ledger-settings";

export function applyTheme(): void {
  if (typeof document === "undefined") return;
  const dark = localStorage.getItem(THEME_KEY) === "dark";
  document.documentElement.classList.toggle("dark", dark);
}

export function isDarkMode(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(THEME_KEY) === "dark";
}

export function setDarkMode(enabled: boolean): void {
  localStorage.setItem(THEME_KEY, enabled ? "dark" : "light");
  applyTheme();
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

export function isAlwaysOnTopEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(TOP_KEY) === "1";
}

export function setAlwaysOnTopEnabled(enabled: boolean): void {
  localStorage.setItem(TOP_KEY, enabled ? "1" : "0");
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

export function isMinimizeToTrayEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(TRAY_KEY) !== "0";
}

export function setMinimizeToTrayEnabled(enabled: boolean): void {
  localStorage.setItem(TRAY_KEY, enabled ? "1" : "0");
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
