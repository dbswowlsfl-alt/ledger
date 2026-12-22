const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ledgerDesktop", {
  isDesktop: true,
  setCollapsed: (collapsed) => {
    ipcRenderer.send("ledger:set-collapsed", Boolean(collapsed));
  },
  setAlwaysOnTop: (enabled) => {
    ipcRenderer.send("ledger:set-always-on-top", Boolean(enabled));
  },
  setMinimizeToTray: (enabled) => {
    ipcRenderer.send("ledger:set-minimize-to-tray", Boolean(enabled));
  },
  getAutoLaunch: () => ipcRenderer.invoke("ledger:get-auto-launch"),
  setAutoLaunch: (enabled) =>
    ipcRenderer.invoke("ledger:set-auto-launch", Boolean(enabled)),
});
