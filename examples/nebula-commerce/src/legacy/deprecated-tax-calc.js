// Legacy module left behind after the 2025 billing rewrite (unreferenced orphan!)
export function calculateLegacyVat(amountCents, region) {
  if (region === 'EU') return Math.round(amountCents * 0.2);
  if (region === 'UK') return Math.round(amountCents * 0.2);
  return 0;
}
