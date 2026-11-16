// Shared by both desktop sidecars. No QML fallback: one desktop implementation.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
export function desktopExecutable(appRoot) {
  const name = process.platform === 'win32' ? 'hourglass-desktop.exe' : 'hourglass-desktop';
  const candidates = [process.env.HOURGLASS_DESKTOP_EXE, join(appRoot, name), join(appRoot, '..', name), join(appRoot, '..', 'desktop', name)];
  return candidates.find(p => p && existsSync(p)) || null;
}
// Only the installed Tauri origins get CORS, never arbitrary web pages.
export function desktopCors(req, res) {
  if (!['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(req.headers.origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
  return false;
}
