import type { OpeningInfo } from './types';

/**
 * Chess.com ECO URLs look like
 *   https://www.chess.com/openings/Scandinavian-Defense-2...Qxd5-3.Nc3
 * The name is everything before the first move-number segment ("2...Qxd5", "3.Nc3").
 */
export function openingNameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /\/openings\/([^/?#]+)/.exec(url);
  if (!m) return null;
  let slug = m[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    /* keep raw slug */
  }
  const words: string[] = [];
  for (const part of slug.split('-')) {
    if (/^\d+\./.test(part)) break;
    if (part !== '') words.push(part);
  }
  const name = words.join(' ').trim();
  return name === '' ? null : name;
}

export function buildOpening(headers: Record<string, string>, fallbackUrl?: string | null): OpeningInfo {
  const url = headers.ECOUrl || fallbackUrl || null;
  const eco = headers.ECO && headers.ECO !== '?' ? headers.ECO : null;
  const fromHeader = headers.Opening && headers.Opening !== '?' ? headers.Opening : null;
  return { eco, name: fromHeader ?? openingNameFromUrl(url), url };
}
