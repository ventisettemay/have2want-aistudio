import { resolveApiUrl } from '@/lib/apiConfig';

export interface CloudinaryPublicConfig {
  configured: boolean;
  cloudName: string;
  uploadPreset: string;
}

export async function fetchCloudinaryPublicConfig(): Promise<CloudinaryPublicConfig | null> {
  try {
    const res = await fetch(resolveApiUrl('/api/media/cloudinary-config'));
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.configured || !data.cloudName || !data.uploadPreset) return null;
    return {
      configured: true,
      cloudName: String(data.cloudName),
      uploadPreset: String(data.uploadPreset),
    };
  } catch {
    return null;
  }
}

/**
 * Carica un file video o immagine su Cloudinary usando il preset unsigned configurato nei Secrets server.
 * Non espone API secret al client.
 */
export async function uploadMediaToCloudinary(
  file: File
): Promise<{ url: string; resourceType: 'video' | 'image'; publicId: string } | null> {
  const cfg = await fetchCloudinaryPublicConfig();
  if (!cfg) return null;

  const isVideo = file.type.startsWith('video/');
  const resourceType: 'video' | 'image' = isVideo ? 'video' : 'image';
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${resourceType}/upload`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cfg.uploadPreset);

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });
  } catch {
    return null;
  }

  if (!res.ok) {
    return null;
  }

  const data = await res.json().catch(() => null);
  const secureUrl = typeof data?.secure_url === 'string' ? data.secure_url : '';
  if (!secureUrl) return null;

  return {
    url: secureUrl,
    resourceType,
    publicId: String(data?.public_id || ''),
  };
}
