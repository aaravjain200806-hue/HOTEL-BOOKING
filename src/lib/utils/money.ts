export type SupportedCurrency = "INR" | "USD" | "EUR" | "GBP";

const CURRENCY_LOCALE_MAP: Record<SupportedCurrency, string> = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "en-IE",
  GBP: "en-GB",
};

export function formatMinorCurrency(
  amountMinor: number,
  currency: SupportedCurrency = "INR",
  options?: { showDecimals?: boolean }
): string {
  const major = amountMinor / 100;
  const showDecimals = options?.showDecimals ?? amountMinor % 100 !== 0;
  return new Intl.NumberFormat(CURRENCY_LOCALE_MAP[currency] ?? "en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(major);
}

export function majorToMinor(amountMajor: number): number {
  return Math.round(amountMajor * 100);
}

export function minorToMajor(amountMinor: number): number {
  return Number((amountMinor / 100).toFixed(2));
}

export function roundPercentageMinor(baseMinor: number, basisPoints: number): number {
  // basisPoints: 1200 = 12.00%, 500 = 5.00%
  return Math.round((baseMinor * basisPoints) / 10_000);
}
