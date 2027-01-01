/**
 * Formato unico dell'equivalente in valuta locale mostrato all'utente.
 * L'importo in π resta sempre la cifra principale; questo è solo il controvalore.
 * Nessun USD: la valuta arriva dal Price Lock del Paese di residenza.
 */
export function formatLocalCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
