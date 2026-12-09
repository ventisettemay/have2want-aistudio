/**
 * globeFraming.ts
 * Calcolo geometrico della distanza ottimale della telecamera Three.js
 * affinché il Globo (raggio 60 + cornice orbitale) resti interamente dentro la cornice
 * del telefono in modalità portrait (es. 360x740, 390x844) senza tagli laterali o zoom eccessivo.
 */

export interface GlobeCameraPose {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  distance: number;
  maxDistance: number;
  isPortrait: boolean;
}

export function computeGlobeCameraPose(
  width: number,
  height: number,
  fovDeg = 45,
  globeRadius = 60
): GlobeCameraPose {
  const safeW = Math.max(240, Number.isFinite(width) && width > 0 ? width : 390);
  const safeH = Math.max(240, Number.isFinite(height) && height > 0 ? height : 844);
  const aspect = safeW / safeH;
  const isPortrait = aspect < 1;

  const halfFovRad = ((fovDeg * Math.PI) / 180) / 2;
  const tanHalfFov = Math.tan(halfFovRad);

  if (!isPortrait) {
    const distance = Math.max(165, Math.ceil((globeRadius * 1.18) / tanHalfFov));
    return {
      x: 20,
      y: 36,
      z: distance,
      targetX: 0,
      targetY: -6,
      targetZ: 0,
      distance,
      maxDistance: Math.max(300, Math.round(distance * 1.6)),
      isPortrait: false,
    };
  }

  // In portrait, la larghezza orizzontale è il fattore limitante:
  // tan(hfov_x / 2) = tan(fov_y / 2) * aspect
  const horizontalHalfTan = tanHalfFov * Math.max(aspect, 0.34);
  // Margine 1.24x sul raggio sfera (60 * 1.24 = 74.4) per includere atmosfera, satelliti e respiro ai bordi
  const fitDistance = Math.ceil((globeRadius * 1.24) / horizontalHalfTan);
  const distance = Math.max(220, fitDistance);

  return {
    x: 0,
    y: Math.round(distance * 0.14),
    z: Math.round(distance * 0.99),
    targetX: 0,
    targetY: -4,
    targetZ: 0,
    distance,
    maxDistance: Math.max(420, Math.round(distance * 1.45)),
    isPortrait: true,
  };
}
