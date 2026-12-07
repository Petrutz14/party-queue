// Counts actions per key (an address or a user) in fixed windows.
export class RateLimit {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.counts = new Map();
    setInterval(() => this.sweep(), windowMs).unref();
  }

  isFull(key, now = Date.now()) {
    const entry = this.counts.get(key);
    return entry !== undefined && now < entry.resetAt && entry.count >= this.max;
  }

  // Records one action, or returns false if the key has used up its allowance.
  take(key, now = Date.now()) {
    if (this.isFull(key, now)) return false;
    const entry = this.counts.get(key);
    if (entry && now < entry.resetAt) entry.count += 1;
    else this.counts.set(key, { count: 1, resetAt: now + this.windowMs });
    return true;
  }

  sweep(now = Date.now()) {
    for (const [key, entry] of this.counts) if (now >= entry.resetAt) this.counts.delete(key);
  }
}

// Anyone can send X-Forwarded-For, so it only counts when a proxy in front of us is known to set it.
export const addressOf = (req) =>
  (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) ||
  req.socket.remoteAddress;

// Browsers always send Origin with a WebSocket, so this keeps other websites from opening one.
export function isSameOrigin(origin, host) {
  if (!origin) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}

export function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    // Room links work as invitations, so they shouldn't reach other sites.
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  next();
}

// The nonce, WebAssembly and blob workers are for Cap. Blob media is the preview of a chosen file.
export const pagePolicy = (nonce) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    'worker-src blob:',
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
