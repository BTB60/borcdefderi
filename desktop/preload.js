// Bridge between the HesabPro web till and the Windows app. The page sees it as window.hesabDesktop.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hesabDesktop", {
  version: ipcRenderer.sendSync("app-version"),
  printHtml: (html) => ipcRenderer.invoke("print-html", html),
  getPrintMode: () => ipcRenderer.invoke("get-print-mode"),
  setPrintMode: (mode) => ipcRenderer.invoke("set-print-mode", mode),
  getPrinters: () => ipcRenderer.invoke("get-printers"),
  getPrinter: () => ipcRenderer.invoke("get-printer"),
  setPrinter: (name) => ipcRenderer.invoke("set-printer", name),
  queueSale: (sale) => ipcRenderer.invoke("queue-sale", sale),
  pending: () => ipcRenderer.invoke("pending"),
  syncNow: () => ipcRenderer.invoke("sync-now"),
  updateStatus: () => ipcRenderer.invoke("update-status"),
  getAutoStart: () => ipcRenderer.invoke("get-auto-start"),
  setAutoStart: (on) => ipcRenderer.invoke("set-auto-start", on),
  openDrawer: () => ipcRenderer.invoke("open-drawer"),
  getDrawerAuto: () => ipcRenderer.invoke("get-drawer-auto"),
  setDrawerAuto: (on) => ipcRenderer.invoke("set-drawer-auto", on),
  openCustomerDisplay: () => ipcRenderer.invoke("open-customer-display"),
  getLabelPrinter: () => ipcRenderer.invoke("get-label-printer"),
  setLabelPrinter: (name) => ipcRenderer.invoke("set-label-printer", name),
  printLabels: (job) => ipcRenderer.invoke("print-labels", job),
  installUpdate: () => ipcRenderer.invoke("install-update"),
  checkUpdate: () => ipcRenderer.invoke("check-update"),
  scaleProtocols: () => ipcRenderer.invoke("scale-protocols"),
  scalePorts: () => ipcRenderer.invoke("scale-ports"),
  getScale: () => ipcRenderer.invoke("get-scale"),
  setScale: (cfg) => ipcRenderer.invoke("set-scale", cfg),
  scaleWeight: () => ipcRenderer.invoke("scale-weight"),
  onScale: (cb) => {
    const listener = (_e, reading) => cb(reading);
    ipcRenderer.on("scale-weight", listener);
    return () => ipcRenderer.removeListener("scale-weight", listener);
  },
  onUpdate: (cb) => {
    const listener = (_e, status) => cb(status);
    ipcRenderer.on("update-status", listener);
    return () => ipcRenderer.removeListener("update-status", listener);
  },
  onPendingChange: (cb) => {
    const listener = (_e, count) => cb(count);
    ipcRenderer.on("pending-changed", listener);
    return () => ipcRenderer.removeListener("pending-changed", listener);
  },
});
