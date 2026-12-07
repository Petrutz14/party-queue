import { createHash, randomBytes } from 'node:crypto';
import { generateChallenge, validateChallenge } from 'capjs-core';
import * as db from './db.js';

// BOT_CHECK=off exists for automated tests, which are exactly what the check refuses.
export const BOT_CHECK = process.env.BOT_CHECK !== 'off';

// A new secret each start also voids old challenges, so used ones only need remembering in memory.
const SECRET = randomBytes(32);
const SCOPE = 'party-queue';
const TOKEN_TTL_MS = 5 * 60_000;

const usedChallenges = new Map();
const tokens = new Map();

setInterval(() => {
  for (const store of [usedChallenges, tokens]) {
    for (const [key, expires] of store) if (expires < Date.now()) store.delete(key);
  }
}, 60_000).unref();

export const newChallenge = () =>
  generateChallenge(SECRET, {
    format: 2,
    protocols: ['hashwx', 'instrumentation'],
    scope: SCOPE,
    instrumentation: { blockAutomatedBrowsers: true },
    behavior: { block: true, blockAgents: 'identified' },
  });

export async function redeemChallenge(body, headers) {
  const result = await validateChallenge(SECRET, body, {
    scope: SCOPE,
    tokenTtlMs: TOKEN_TTL_MS,
    request: { headers },
    consumeNonce(signature, ttlMs) {
      if (usedChallenges.has(signature)) return false;
      usedChallenges.set(signature, Date.now() + ttlMs);
      return true;
    },
  });
  if (!result.success) {
    const details = [result.blockedBy?.join(', '), result.behavior?.agent?.name].filter(Boolean).join('; ');
    console.log(`Bot check refused a visitor: ${result.reason}${details && ` (${details})`}`);
    // The visitor isn't told which check failed, because that would help a bot's author.
    return { success: false, error: 'The check failed. Try again.' };
  }
  tokens.set(result.tokenKey, result.expires);
  return { success: true, token: result.token, expires: result.expires };
}

// Each token works once.
export function useToken(token) {
  if (typeof token !== 'string') return false;
  const [id, secret = ''] = token.split(':');
  const key = `${id}:${createHash('sha256').update(secret).digest('hex')}`;
  const expires = tokens.get(key);
  tokens.delete(key);
  return expires > Date.now();
}

export const isHuman = async (userId) => !BOT_CHECK || db.isHuman(userId);
