import { auth } from '@/lib/firebase';
import { getCurrentPiAccessToken } from '@/lib/piSdkService';

/**
 * Costruisce gli header di autenticazione reali (Pi Bearer e/o Firebase ID token)
 * per le rotte protette /api/ai/assist, /api/merchant/ai e /api/campaigns.
 */
export async function getClientAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  const piToken = getCurrentPiAccessToken();
  if (piToken) {
    headers.Authorization = `Bearer ${piToken}`;
  }

  try {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const fbToken = await currentUser.getIdToken();
      if (fbToken) {
        headers['X-Firebase-Token'] = fbToken;
      }
      if (!headers['x-user-id'] && currentUser.uid) {
        headers['x-user-id'] = currentUser.uid;
      }
    }
  } catch {
    // fallback silenzioso agli altri header disponibili
  }

  return headers;
}
