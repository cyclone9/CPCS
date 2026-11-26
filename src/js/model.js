// What the form's inputs mean: the bank to draw, the warnings, and whether a download is allowed. No DOM.
import { checkCard, checkIban, ibanBankCode } from './validate.js';
import { bluBankOf, detectByBin, detectByIbanCode, ibanCodeOf, keyOf } from './banks.js';

/**
 * @param {import('./banks.js').Bank[]} banks
 * @param {{number: string, ibanOn: boolean, iban: string, manualKey: string}} input  manualKey '' = automatic
 */
export function assess(banks, { number, ibanOn, iban, manualKey }) {
  const card = checkCard(number);
  const cardMatch = detectByBin(banks, card.digits);
  const cardUnsupported = Boolean(cardMatch && !cardMatch.supported);
  // Only cards of known, active banks are drawn for download; picking a bank by hand doesn't lift this.
  const cardUnknown = card.digits.length >= 6 && !cardMatch;

  const manual = manualKey ? banks.find((b) => b.supported && keyOf(b) === manualKey) ?? null : null;
  // A merged or disabled bank is never drawn and never stands in for its successor.
  const bank = manual ?? (cardMatch?.supported ? cardMatch.bank : null);

  const ibanCheck = ibanOn ? checkIban(iban) : null;
  const ibanMatch = ibanCheck?.state === 'valid' ? detectByIbanCode(banks, ibanBankCode(ibanCheck.iban)) : null;
  const ibanUnsupported = Boolean(ibanMatch && !ibanMatch.supported);
  // An IBAN of another bank than the card's (its BIN) or the one picked by hand blocks the image (owner,
  // 2026-11-10): a customer could pay into the wrong account. mismatchBank is the one that differs, the card's first.
  const ibanBank = ibanMatch?.supported ? ibanMatch.bank : null;
  const differs = (b) => Boolean(b && ibanBank && ibanCodeOf(b) !== ibanCodeOf(ibanBank));
  const cardBank = cardMatch?.supported ? cardMatch.bank : null;
  const mismatchBank = differs(cardBank) ? cardBank : differs(bank) ? bank : null;
  const mismatch = Boolean(mismatchBank);

  const ready = card.state === 'valid' && !cardUnsupported && !cardUnknown
    && (!ibanOn || (ibanCheck.state === 'valid' && !ibanUnsupported && !mismatch));

  const bluBank = bluBankOf(banks, bank, card.digits);

  return { card, cardMatch, cardUnsupported, cardUnknown, bank, bluBank, ibanCheck, ibanMatch, ibanUnsupported, mismatch, mismatchBank, ready };
}

export const CPCK_PAUSE_MS = 24 * 60 * 60 * 1000;
export const INSTALL_PAUSE_MS = 30 * CPCK_PAUSE_MS;

/** Whether a box closed at the stored timestamp stays closed for pauseMs. A future timestamp (clock moved back) doesn't count, so it can't hide the box for good. */
export function stillClosed(stored, now, pauseMs) {
  if (!/^\d+$/.test(stored)) return false;
  const age = now - Number(stored);
  return age >= 0 && age < pauseMs;
}

/** Which install guide a phone gets: 'ios' (any browser there, none offers an install prompt), 'android', or null for desktops and installed apps. iPadOS in desktop mode reports a Mac, so touch points tell it apart. */
export function installHint({ ua, maxTouchPoints, standalone }) {
  if (standalone) return null;
  if (/iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'ios';
  return /Android/.test(ua) ? 'android' : null;
}

/** Whether this visit came from the CPCK app. Source and medium both count, so a CPCK link elsewhere doesn't pass; the app can change its campaign and content. */
export function cameFromCpck(search) {
  const params = new URLSearchParams(search);
  return params.get('utm_source') === 'cpck' && params.get('utm_medium') === 'android_app';
}

/** The stored card choices that are still valid. allowed maps each key to the values offered now, so anything else is dropped. */
export function parseChoices(raw, allowed) {
  let stored;
  try {
    stored = JSON.parse(raw);
  } catch {
    return {};
  }
  const choices = {};
  for (const [key, values] of Object.entries(allowed)) {
    if (values.includes(stored?.[key])) choices[key] = stored[key];
  }
  return choices;
}
