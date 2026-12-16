import path from "path";

const SAFE_ASSET_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;

const BLOCKED_UPLOAD_EXTS = new Set([
  ".html",
  ".htm",
  ".xhtml",
  ".svg",
  ".svgz",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".jsx",
  ".tsx",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".ps1",
  ".php",
  ".jsp",
  ".asp",
  ".aspx",
  ".msi",
  ".scr",
]);

const BLOCKED_MIME_PREFIXES = [
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/x-msdownload",
  "application/x-sh",
];

/**
 * Extracts the client IP preferring trusted reverse-proxy headers before falling back.
 */
export function getClientIp(req: Request): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xffParts = req.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (xffParts && xffParts.length > 0) {
    return xffParts[xffParts.length - 1] ?? "local";
  }
  return "local";
}

/**
 * Prevents SSRF by ensuring remote blob URLs strictly target official Vercel Blob HTTPS origins.
 */
export function isTrustedVercelBlobUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "blob.vercel-storage.com" || host.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/**
 * Validates and returns a path-safe asset identifier (blocking `..`, `/`, `\`, NUL).
 */
export function sanitizeAssetId(raw: string): string | null {
  if (!raw || !SAFE_ASSET_ID_RE.test(raw)) return null;
  return raw;
}

/**
 * Ensures a resolved filesystem path remains strictly inside `baseDir`.
 */
export function resolveContainedPath(baseDir: string, fileName: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

/**
 * Sanitizes filenames used in `Content-Disposition` headers and object keys.
 */
export function sanitizeDownloadFilename(rawName: string, fallback = "resource.txt"): string {
  const base = path.posix.basename(rawName.replace(/\\/g, "/")).replace(/[\r\n"]/g, "");
  const cleaned = base.replace(/[^a-zA-Z0-9._ -]/g, "_").trim();
  return cleaned.length > 0 ? cleaned.slice(0, 180) : fallback;
}

/**
 * Blocks executable, HTML, SVG, and script uploads to neutralize stored XSS and malware distribution.
 */
export function isSafeUploadFile(fileName: string, mimeType = ""): boolean {
  const lowerName = fileName.trim().toLowerCase();
  const ext = path.posix.extname(lowerName);
  if (ext && BLOCKED_UPLOAD_EXTS.has(ext)) return false;

  const lowerMime = mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (lowerMime && BLOCKED_MIME_PREFIXES.some((blocked) => lowerMime === blocked || lowerMime.startsWith(blocked))) {
    return false;
  }
  return true;
}

/**
 * Neutralizes CSV/Excel formula injection (CWE-1236) and properly quotes CSV cells.
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Checks whether a password meets minimum institutional complexity (min 8 chars + letter & number/symbol).
 */
export function isStrongPassword(password: string): boolean {
  if (password.length < 8 || password.length > 128) return false;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumberOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  return hasLetter && hasNumberOrSymbol;
}
