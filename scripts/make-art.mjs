// Genera la grafica del programma e del setup partendo dai sorgenti in build/:
//   build/icon.svg                      -> build/icon.png (1024 px, Mac e Linux) e build/icon.ico (Windows, 32-256 px)
//   build/icon-small.svg                -> voci da 16-24 px di build/icon.ico (disegno semplificato, leggibile in piccolo)
//   build/art/sidebar.html + scassinatore -> build/installerSidebar.bmp (barra laterale del setup)
//   build/art/header.html               -> build/installerHeader.bmp (intestazione delle schermate interne)
// Uso: npm run art  (avvia Electron in modalità invisibile).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const SMALL_MAX = 24; // fino a questa misura si usa build/icon-small.svg
const SCALE = 2; // le immagini del setup sono rese a 2× per restare nitide sugli schermi ad alta densità

/** Estrae dall'interfaccia il disegno dello scassinatore con la cassaforte, senza fumetto. */
async function crackerMarkup() {
  const html = await readFile(path.join(root, 'src/renderer/index.html'), 'utf8');
  const defs = html.match(/<svg class="svg-defs"[^>]*>\s*<defs>([\s\S]*?)<\/defs>/)?.[1];
  const body = html.match(/<svg class="cracker"[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  if (!defs || !body) throw new Error('Disegno dello scassinatore non trovato in src/renderer/index.html');
  const still = body.replace(/<path class="speech-tail"[^>]*><\/path>/, '');
  return `<defs>${defs}</defs>${still}`;
}

function offscreenWindow(width, height) {
  return new BrowserWindow({
    width,
    height,
    useContentSize: true,
    show: false,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true },
  });
}

async function capture(win, width, height) {
  // Lascia al motore il tempo di caricare i caratteri e disegnare.
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))');
  const image = await win.webContents.capturePage({ x: 0, y: 0, width, height });
  const size = image.getSize();
  if (size.width !== width || size.height !== height) {
    throw new Error(`Cattura di ${size.width}×${size.height} invece di ${width}×${height}`);
  }
  return image;
}

/** Pixel BGRA con alfa non premoltiplicato, come li vogliono ICO e BMP. */
function straightBgra(image) {
  const px = Buffer.from(image.toBitmap());
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a > 0 && a < 255) {
      for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, Math.round((px[i + c] * 255) / a));
    }
  }
  return px;
}

/** Voce ICO in formato DIB a 32 bit (dal basso verso l'alto) con maschera AND, letta da ogni versione di Windows e da NSIS. */
function dibEntry(bgra, size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const rowBytes = size * 4;
  const pixels = Buffer.alloc(rowBytes * size);
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size);
  for (let y = 0; y < size; y++) {
    const src = y * rowBytes;
    const dst = (size - 1 - y) * rowBytes;
    bgra.copy(pixels, dst, src, src + rowBytes);
    for (let x = 0; x < size; x++) {
      if (bgra[src + x * 4 + 3] === 0) mask[(size - 1 - y) * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  header.writeUInt32LE(pixels.length + mask.length, 20);
  return Buffer.concat([header, pixels, mask]);
}

function buildIco(entries) {
  const dir = Buffer.alloc(6 + 16 * entries.length);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(entries.length, 4);
  let offset = dir.length;
  entries.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    dir.writeUInt8(size >= 256 ? 0 : size, at);
    dir.writeUInt8(size >= 256 ? 0 : size, at + 1);
    dir.writeUInt16LE(1, at + 4);
    dir.writeUInt16LE(32, at + 6);
    dir.writeUInt32LE(data.length, at + 8);
    dir.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([dir, ...entries.map((e) => e.data)]);
}

/** BMP a 24 bit senza trasparenza, il formato richiesto dalle immagini di NSIS. */
function buildBmp(image) {
  const { width, height } = image.getSize();
  const bgra = image.toBitmap();
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const pixels = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = (height - 1 - y) * rowBytes + x * 3;
      pixels[dst] = bgra[src];
      pixels[dst + 1] = bgra[src + 1];
      pixels[dst + 2] = bgra[src + 2];
    }
  }
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(54 + pixels.length, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(pixels.length, 34);
  header.writeInt32LE(3780, 38);
  header.writeInt32LE(3780, 42);
  return Buffer.concat([header, pixels]);
}

async function makeIcons() {
  const win = offscreenWindow(1024, 1024);
  const show = async (file, size) => {
    await win.loadFile(path.join(buildDir, file));
    await win.webContents.executeJavaScript(
      `Object.assign(document.documentElement.style, { width: '${size}px', height: '${size}px', display: 'block' }); true`,
    );
    return capture(win, size, size);
  };

  await writeFile(path.join(buildDir, 'icon.png'), (await show('icon.svg', 1024)).toPNG());

  const entries = [];
  for (const size of ICO_SIZES) {
    const image = await show(size <= SMALL_MAX ? 'icon-small.svg' : 'icon.svg', size);
    // Fino a 128 px voci DIB (massima compatibilità), a 256 px PNG come fa Windows stesso.
    entries.push({ size, data: size >= 256 ? image.toPNG() : dibEntry(straightBgra(image), size) });
  }
  await writeFile(path.join(buildDir, 'icon.ico'), buildIco(entries));
  win.destroy();
}

async function makeBitmap(page, width, height, output, prepare) {
  const win = offscreenWindow(width * SCALE, height * SCALE);
  await win.loadFile(path.join(buildDir, 'art', page));
  if (prepare) await prepare(win);
  const image = await capture(win, width * SCALE, height * SCALE);
  await writeFile(path.join(buildDir, output), buildBmp(image));
  win.destroy();
}

// Tra una finestra e l'altra il programma non deve chiudersi.
app.on('window-all-closed', () => {});
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app
  .whenReady()
  .then(async () => {
    const cracker = await crackerMarkup();
    await makeIcons();
    await makeBitmap('sidebar.html', 164, 314, 'installerSidebar.bmp', (win) =>
      win.webContents.executeJavaScript(`document.querySelector('.cracker').innerHTML = ${JSON.stringify(cracker)}; true`),
    );
    await makeBitmap('header.html', 150, 57, 'installerHeader.bmp');
    process.stdout.write('Grafica generata in build/\n');
    app.exit(0);
  })
  .catch((error) => {
    process.stderr.write(`${error.stack ?? error}\n`);
    app.exit(1);
  });
