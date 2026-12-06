// Receipt printing for the Windows till.
//
// Two ways to get a receipt out of a thermal printer:
//  - "driver" (default): Chromium prints the receipt HTML through the Windows printer driver. The page size is
//    set to the paper roll (80 / 58 mm) and the receipt's own height; without it most POS-80/XPrinter drivers
//    print an empty strip or only the top of the receipt.
//  - "escpos": the receipt is drawn as a picture and sent to the printer as raw ESC/POS bytes, past the driver.
//    Works with any ESC/POS printer even when its driver prints blank, and every letter (ə, ı, ş, ğ) comes out
//    as it is shown, because it is a picture.
const { BrowserWindow } = require("electron");
const { execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const MM_PER_CSS_PX = 25.4 / 96;

/** Paper width (mm) the receipt asks for in its @page rule; 80 when it says nothing. */
function paperWidthMm(html) {
  const m = /@page\s*\{[^}]*size:\s*(\d+(?:\.\d+)?)mm/i.exec(html);
  const w = m ? Number(m[1]) : 80;
  return w > 20 && w < 300 ? w : 80;
}

/** Printable dots across the roll at 203 dpi: 576 on 80 mm paper, 384 on 58 mm paper. */
function printableDots(widthMm) {
  return widthMm <= 60 ? 384 : 576;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits until the pictures (logo, barcode) and fonts are in, then two frames so the page is painted. */
const SETTLE_JS = `new Promise((done) => {
  const imgs = [...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }));
  Promise.race([Promise.all([...imgs, document.fonts ? document.fonts.ready : null]), new Promise((r) => setTimeout(r, 3000))])
    .then(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
})`;

/**
 * Opens the HTML in a hidden window. It goes through a file, not a data: URL: Chromium refuses data: URLs over
 * 2 MB, so a receipt with a big logo would never load and never print.
 */
async function loadHidden(html, dataDir, extra = {}) {
  const dir = path.join(dataDir, "print-tmp");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.randomUUID() + ".html");
  fs.writeFileSync(file, html);
  const win = new BrowserWindow({ show: false, width: 800, height: 600, ...extra, webPreferences: { sandbox: true, ...(extra.webPreferences || {}) } });
  try {
    await win.loadFile(file);
  } finally {
    fs.rm(file, { force: true }, () => undefined);
  }
  await win.webContents.insertCSS("::-webkit-scrollbar { display: none }").catch(() => undefined);
  await win.webContents.executeJavaScript(SETTLE_JS).catch(() => undefined);
  return win;
}

/** Page size for a receipt: the paper width and the receipt's own height (Chromium can't do "auto" height). */
async function receiptPageSize(win, widthMm) {
  const heightPx = await win.webContents.executeJavaScript(
    "Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0))",
  ).catch(() => 0);
  // a little paper under the last line so the cutter does not cut through it
  const heightMm = Math.max(40, Math.ceil(heightPx * MM_PER_CSS_PX) + 8);
  return { width: Math.round(widthMm * 1000), height: Math.round(heightMm * 1000) };
}

/** Prints HTML silently through the Windows driver. Receipts get their exact page size; labels pass their own. */
async function printWithDriver(html, { printer = "", pageSize = null, dataDir }) {
  const win = await loadHidden(html, dataDir);
  try {
    const size = pageSize || await receiptPageSize(win, paperWidthMm(html));
    return await new Promise((resolve) => {
      win.webContents.print(
        { silent: true, deviceName: printer, printBackground: true, margins: { marginType: "none" }, pageSize: size },
        (ok, reason) => {
          if (!ok) console.error("print failed:", reason);
          resolve(ok);
        },
      );
    });
  } finally {
    setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 2000);
  }
}

/**
 * Draws the receipt as black-and-white rows of dots, `dots` wide (the printer's printable width): the page is
 * zoomed so the receipt fills that width, then captured screen by screen. Returns { width, height, bits } with one
 * byte per dot (1 = black).
 */
async function rasterize(html, dots, dataDir) {
  const win = await loadHidden(html, dataDir, { width: dots, height: 600, useContentSize: true, webPreferences: { offscreen: true } });
  try {
    win.webContents.setFrameRate(30);
    const cssWidth = await win.webContents.executeJavaScript(
      "Math.ceil((document.body && document.body.getBoundingClientRect().width) || document.documentElement.scrollWidth)",
    ).catch(() => 0);
    const zoom = cssWidth > 0 ? dots / cssWidth : 1;
    win.webContents.setZoomFactor(zoom);
    await wait(150);
    const total = Math.ceil(await win.webContents.executeJavaScript("document.documentElement.scrollHeight") * zoom);
    const height = Math.min(Math.max(total, 1), 20000);
    const bits = new Uint8Array(dots * height);
    const take = (img, skip, y, rows) => {
      if (img.getSize().width !== dots) img = img.resize({ width: dots, quality: "best" });
      const { width: w, height: h } = img.getSize();
      const bgra = img.toBitmap();
      rows = Math.min(rows, h - skip, height - y);
      for (let r = 0; r < rows; r++) {
        for (let x = 0; x < Math.min(w, dots); x++) {
          const i = ((r + skip) * w + x) * 4;
          const lum = 0.114 * bgra[i] + 0.587 * bgra[i + 1] + 0.299 * bgra[i + 2];
          // 200, not 160: the soft edges of the letters count as ink too, so thin text comes out solid, not broken
          if (bgra[i + 3] > 0 && lum < 200) bits[(y + r) * dots + x] = 1; // transparent = paper
        }
      }
      return Math.max(rows, 0);
    };
    // the whole receipt in one window, one picture
    win.setContentSize(dots, height);
    await wait(250);
    const whole = await win.webContents.capturePage();
    let done = take(whole, 0, 0, height);
    // a window that could not grow that tall: the rest screen by screen
    for (let y = done; y < height;) {
      await win.webContents.executeJavaScript(`window.scrollTo(0, ${Math.floor(y / zoom)}); 0`);
      await wait(150);
      const top = Math.round(await win.webContents.executeJavaScript("window.scrollY") * zoom);
      const got = take(await win.webContents.capturePage(), y - top, y, height - y);
      if (got <= 0) break;
      y += got;
      done = y;
    }
    return { width: dots, height: trimBottom(bits, dots, height), bits };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

/** Height without the empty paper at the bottom (a few blank rows stay). */
function trimBottom(bits, width, height) {
  let last = height - 1;
  while (last > 0) {
    let blank = true;
    for (let x = 0, o = last * width; x < width; x++) if (bits[o + x]) { blank = false; break; }
    if (!blank) break;
    last--;
  }
  return Math.min(height, last + 1 + 16);
}

/**
 * ESC/POS bytes for a picture: GS v 0 raster in bands (small printers drop one huge image), then feed and cut.
 * Exported for the tests.
 */
function escposRaster({ width, height, bits }, { cut = true } = {}) {
  const bytesPerRow = Math.ceil(width / 8);
  const parts = [Buffer.from([0x1b, 0x40])]; // ESC @: reset
  const band = 128;
  for (let y0 = 0; y0 < height; y0 += band) {
    const rows = Math.min(band, height - y0);
    const data = Buffer.alloc(bytesPerRow * rows);
    for (let r = 0; r < rows; r++) {
      for (let x = 0; x < width; x++) {
        if (bits[(y0 + r) * width + x]) data[r * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    parts.push(Buffer.from([0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8]), data);
  }
  parts.push(Buffer.from([0x1b, 0x64, 0x04])); // ESC d 4: feed 4 lines past the cutter
  if (cut) parts.push(Buffer.from([0x1d, 0x56, 0x42, 0x00])); // GS V B 0: cut (printers without a cutter ignore it)
  return Buffer.concat(parts);
}

// Windows has no raw print API in Electron: a small PowerShell script sends the bytes through winspool, past the
// driver's page layout (the same way the cash drawer is opened).
const RAW_PS = `
param([string]$Printer, [string]$Data)
$src = @"
using System; using System.Runtime.InteropServices;
public class RawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool StartDocPrinter(IntPtr h, int l, DOCINFO d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int c, out int w);
  public static bool Send(string printer, byte[] data) {
    IntPtr h; if (!OpenPrinter(printer, out h, IntPtr.Zero)) return false;
    var di = new DOCINFO { pDocName = "HesabPro", pDataType = "RAW" };
    bool ok = StartDocPrinter(h, 1, di) && StartPagePrinter(h);
    int w = 0; if (ok) ok = WritePrinter(h, data, data.Length, out w) && w == data.Length;
    EndPagePrinter(h); EndDocPrinter(h); ClosePrinter(h); return ok;
  }
}
"@
Add-Type -TypeDefinition $src
if (-not $Printer) { $Printer = (Get-CimInstance Win32_Printer | Where-Object Default).Name }
$bytes = [System.IO.File]::ReadAllBytes($Data)
if ([RawPrint]::Send($Printer, $bytes)) { "ok" } else { "fail" }
`;

/** Sends bytes to the printer as they are (RAW). `dataDir` holds the script and the temporary file. */
function sendRaw(bytes, printer, dataDir) {
  return new Promise((resolve) => {
    const script = path.join(dataDir, "raw-print.ps1");
    const file = path.join(dataDir, "raw-" + crypto.randomUUID() + ".bin");
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(script, RAW_PS);
      fs.writeFileSync(file, bytes);
    } catch {
      return resolve(false);
    }
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Data", file];
    if (printer) args.push("-Printer", printer);
    execFile("powershell.exe", args, { windowsHide: true, timeout: 30000 }, (err, out) => {
      fs.rm(file, { force: true }, () => undefined);
      resolve(!err && String(out).trim().endsWith("ok"));
    });
  });
}

/** The receipt as a picture straight to an ESC/POS printer. */
async function printEscpos(html, { printer = "", dataDir }) {
  const raster = await rasterize(html, printableDots(paperWidthMm(html)), dataDir);
  return sendRaw(escposRaster(raster), printer, dataDir);
}

module.exports = { paperWidthMm, printableDots, escposRaster, printWithDriver, printEscpos, sendRaw, rasterize };
