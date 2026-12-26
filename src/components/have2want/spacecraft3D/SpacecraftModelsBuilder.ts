// BUILDER 3D DEI 13 VEICOLI SPAZIALI INGEGNERISTICI – HAVE2WANT PLUS
// Ciascun modello rappresenta i 13 satelliti canonici reali (NORAD/CelesTrak)
// con geometrie metalliche PBR ad alta fedeltà, pannelli solari fotovoltaici, parabole,
// sensori ottici, alone orbitale luminoso e targhetta billboard nitida.
// Geometrie e materiali condivisi per 60 FPS fluidi su Pi Browser, Mobile e Desktop.

import * as THREE from 'three';
import { SatelliteConfig, SatelliteId } from '@/lib/satelliteModularEngine';

export type SatelliteLightMode = 'BLINKING' | 'NORMAL' | 'BRIGHT';

export function getSatelliteLightMode(id: SatelliteId): SatelliteLightMode {
  if (id === 'METEO_SAT' || id === 'MAP_SAT') return 'BLINKING';
  if (id === 'EXTERNAL_MARKET_SAT') return 'NORMAL';
  return 'BRIGHT';
}

export interface SpacecraftRenderInstance {
  config: SatelliteConfig;
  craftGroup: THREE.Group;
  orbitLine: THREE.LineLoop;
  clickables: THREE.Object3D[];
  leftBeacon?: THREE.Mesh;
  rightBeacon?: THREE.Mesh;
  strobeBeacons?: THREE.Mesh[];
  radarPulse?: THREE.Mesh;
  badgeSprite?: THREE.Sprite;
  wingSolarMat?: THREE.MeshStandardMaterial;
  lightMode: SatelliteLightMode;
  angle: number;
  orbitRadius: number;
}

export interface SpacecraftBuildResult {
  group: THREE.Group;
  craftGroup: THREE.Group;
  clickables: THREE.Object3D[];
  leftBeacon?: THREE.Mesh;
  rightBeacon?: THREE.Mesh;
  strobeBeacons?: THREE.Mesh[];
  radarPulse?: THREE.Mesh;
  badgeSprite?: THREE.Sprite;
  wingSolarMat?: THREE.MeshStandardMaterial;
  lightMode: SatelliteLightMode;
}

// Generatore procedurale di texture fotovoltaica ad alta definizione con celle e busbars
function createSolarCellCanvasTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 8;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;

      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      if (typeof ctx.beginPath === 'function') {
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
        ctx.lineWidth = 1;
        for (let l = 6; l < cellH - 4; l += 5) {
          ctx.beginPath();
          ctx.moveTo(x + 3, y + l);
          ctx.lineTo(x + cellW - 5, y + l);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + cellW / 3, y + 2);
        ctx.lineTo(x + cellW / 3, y + cellH - 2);
        ctx.moveTo(x + (cellW * 2) / 3, y + 2);
        ctx.lineTo(x + (cellW * 2) / 3, y + cellH - 2);
        ctx.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Generatore procedurale di normal map delle pieghe termiche MLI (Kapton / Mylar)
function createMliNormalTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, 256, 256);

  if (typeof ctx.beginPath === 'function') {
    ctx.strokeStyle = 'rgba(175, 145, 255, 0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 35; i++) {
      const x0 = (i * 31) % 256;
      const y0 = (i * 47) % 256;
      const x1 = (x0 + (i % 2 === 0 ? 30 : -30)) % 256;
      const y1 = (y0 + 40) % 256;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

// Materiali PBR aerospaziali condivisi per massime prestazioni senza sprechi GPU
export function createSharedAerospaceMaterials() {
  const solarTexture = createSolarCellCanvasTexture();
  const mliNormal = createMliNormalTexture();

  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    metalness: 0.94,
    roughness: 0.22,
    emissive: 0x241502,
    emissiveIntensity: 0.15,
    ...(mliNormal ? { normalMap: mliNormal, normalScale: new THREE.Vector2(0.35, 0.35) } : {}),
  });

  const silverFoilMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.25,
    ...(mliNormal ? { normalMap: mliNormal, normalScale: new THREE.Vector2(0.25, 0.25) } : {}),
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.88,
    roughness: 0.32,
  });

  const carbonFiberMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.35,
    roughness: 0.70,
  });

  const solarCellMat = new THREE.MeshStandardMaterial({
    color: 0x0d2146,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.35,
    metalness: 0.88,
    roughness: 0.16,
    ...(solarTexture ? { map: solarTexture } : {}),
  });

  const rescueRedMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.70,
    roughness: 0.30,
    emissive: 0x991b1b,
    emissiveIntensity: 0.25,
  });

  const whiteRadiatorMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.20,
    roughness: 0.35,
  });

  const dishMeshMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.20,
    side: THREE.DoubleSide,
  });

  const ionPlasmaMat = new THREE.MeshStandardMaterial({
    color: 0x00f5ff,
    emissive: 0x00f5ff,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });

  return {
    goldFoilMat,
    silverFoilMat,
    titaniumMat,
    carbonFiberMat,
    solarCellMat,
    solarTexture,
    rescueRedMat,
    whiteRadiatorMat,
    dishMeshMat,
    ionPlasmaMat,
  };
}

// Crea la targhetta billboard sempre orientata verso la camera con identificativo e canale
export function createCraftBadge(
  codeName: string,
  h2wName: string,
  colorHex: string,
  icon = '🛰️'
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 208;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, 768, 208);
    }

    // Sfondo scuro ad alto contrasto con cornice luminosa del satellite
    const radius = 28;
    const x = 10;
    const y = 10;
    const w = 748;
    const h = 188;
    if (typeof ctx.beginPath === 'function' && typeof ctx.quadraticCurveTo === 'function') {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(3, 6, 14, 0.97)';
      ctx.fill();
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 10;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#03060e';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(x, y, w, h);
    }

    // Nome Canale HAVE2WANT (auto-ridimensionato proporzionalmente per non schiacciare né tagliare i nomi lunghi)
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    const titleText = `${icon} ${h2wName.toUpperCase()}`;
    let titleFontPx = 54;
    ctx.font = `900 ${titleFontPx}px "Inter", -apple-system, sans-serif`;
    if (typeof ctx.measureText === 'function') {
      while (titleFontPx > 26 && ctx.measureText(titleText).width > 700) {
        titleFontPx -= 2;
        ctx.font = `900 ${titleFontPx}px "Inter", -apple-system, sans-serif`;
      }
    }
    ctx.fillText(titleText, 384, 96, 700);

    // Codice identificativo orbitale / missione
    ctx.fillStyle = colorHex;
    ctx.font = '800 36px "Inter", -apple-system, sans-serif';
    ctx.fillText(codeName.toUpperCase(), 384, 158, 700);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  // Posizionato radialmente sopra il satellite ingrandito (+Y = lontano dalla superficie terrestre)
  sprite.position.set(0, 23.5, 0);
  sprite.scale.set(36.0, 10.0, 1);
  sprite.renderOrder = 30;
  sprite.userData = { baseLocalY: 23.5 };
  return sprite;
}

// Costruzione geometrica ingegneristica per ciascuno dei 13 veicoli spaziali canonici
export function buildEngineeredSpacecraft(
  sat: SatelliteConfig,
  materials: ReturnType<typeof createSharedAerospaceMaterials>,
  _textureLoader?: any
): SpacecraftBuildResult {
  const craftGroup = new THREE.Group();
  // Contenitore interno ingrandito (4.2x) così veicoli e ali colorate risultano ben visibili sul Globo 3D
  // mantenendo craftGroup.scale = 0.50 per compatibilità orbitale
  const group = new THREE.Group();
  group.scale.set(4.2, 4.2, 4.2);
  craftGroup.add(group);
  const clickables: THREE.Object3D[] = [];
  const {
    goldFoilMat,
    silverFoilMat,
    titaniumMat,
    carbonFiberMat,
    solarTexture,
    rescueRedMat,
    whiteRadiatorMat,
    dishMeshMat,
    ionPlasmaMat,
  } = materials;

  const lightMode = getSatelliteLightMode(sat.id);
  const neonEmissiveIntensity =
    lightMode === 'BRIGHT' ? 2.2 : lightMode === 'BLINKING' ? 1.5 : 0.35;

  const satColorObj = new THREE.Color(sat.color);

  // Materiale ali solari nel colore di riferimento del satellite (mantiene celle fotovoltaiche nitide)
  const wingSolarMat = new THREE.MeshStandardMaterial({
    color: satColorObj,
    emissive: satColorObj,
    emissiveIntensity: lightMode === 'BRIGHT' ? 0.52 : lightMode === 'BLINKING' ? 0.42 : 0.25,
    metalness: 0.68,
    roughness: 0.22,
    ...(solarTexture ? { map: solarTexture } : {}),
  });

  const neonMat = new THREE.MeshStandardMaterial({
    color: satColorObj,
    emissive: satColorObj,
    emissiveIntensity: neonEmissiveIntensity,
    roughness: 0.1,
  });

  let leftBeaconPos = new THREE.Vector3(-6, 0, 0);
  let rightBeaconPos = new THREE.Vector3(6, 0, 0);

  switch (sat.id) {
    // -------------------------------------------------------------------------
    // 1. METEO_SAT: METEOSAT THIRD GENERATION (MTG) – Osservatorio Meteo GEO
    // -------------------------------------------------------------------------
    case 'METEO_SAT': {
      // Chassis centrale cubico con radiatori termici nord/sud e lamina d'oro nadir
      const bus = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.8, 4.6), whiteRadiatorMat);
      const goldDeck = new THREE.Mesh(new THREE.BoxGeometry(3.9, 3.9, 0.4), goldFoilMat);
      goldDeck.position.set(0, 0, 2.3);
      group.add(bus, goldDeck);
      clickables.push(bus, goldDeck);

      // Strumento FCI (Flexible Combined Imager): barilotto telescopico con cono ottico rivolto alla Terra
      const fciBase = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1.2, 24), titaniumMat);
      fciBase.rotation.x = Math.PI / 2;
      fciBase.position.set(0, 0, 3.0);
      const fciHood = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 2.0, 24, 1, true), carbonFiberMat);
      fciHood.rotation.x = Math.PI / 2;
      fciHood.position.set(0, 0, 4.2);
      const fciLens = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), neonMat);
      fciLens.position.set(0, 0, 4.2);
      group.add(fciBase, fciHood, fciLens);
      clickables.push(fciBase, fciHood, fciLens);

      // Sensore Lightning Imager (LI) secondario
      const liSensor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.4), carbonFiberMat);
      liSensor.position.set(1.4, -1.4, 2.8);
      group.add(liSensor);
      clickables.push(liSensor);

      // Singola ala fotovoltaica asimmetrica a 6 segmenti (design MTG autentico) nel colore METEO_SAT
      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.6, 8), titaniumMat);
      yoke.rotation.z = Math.PI / 2;
      yoke.position.set(-2.8, 0, 0);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.2, 0.22), wingSolarMat);
      wing.position.set(-7.5, 0, 0);
      group.add(yoke, wing);
      clickables.push(wing);

      // Vela solare di controbilanciamento sul lato opposto (solar sail boom)
      const sailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 8), titaniumMat);
      sailBoom.rotation.z = Math.PI / 2;
      sailBoom.position.set(3.8, 0, 0);
      const sailFin = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 4), wingSolarMat);
      sailFin.rotation.z = -Math.PI / 2;
      sailFin.position.set(6.2, 0, 0);
      group.add(sailBoom, sailFin);
      clickables.push(sailBoom, sailFin);

      // Parabole di telemetria Ka-band & antenna SAR
      const dish = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), dishMeshMat);
      dish.rotation.x = Math.PI;
      dish.position.set(1.4, 1.4, 2.6);
      group.add(dish);
      clickables.push(dish);

      leftBeaconPos.set(-11.5, 0, 0);
      rightBeaconPos.set(6.8, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 2. KM0_SAT: COPERNICUS SENTINEL-2 (ESA) – Multispettrale Agricolo & Suolo
    // -------------------------------------------------------------------------
    case 'KM0_SAT': {
      // Corpo cilindrico-ottagonale in lamina dorata multistrato (MLI oro)
      const bus = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 5.2, 8), goldFoilMat);
      bus.rotation.z = Math.PI / 2;
      group.add(bus);
      clickables.push(bus);

      // Strumento MSI (MultiSpectral Instrument): cono ottico a specchi con lente VNIR/SWIR
      const msiHousing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 2.4), carbonFiberMat);
      msiHousing.position.set(0, -0.6, 1.8);
      const msiBaffle = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 1.6, 16, 1, true), titaniumMat);
      msiBaffle.rotation.x = Math.PI / 2;
      msiBaffle.position.set(0, -0.6, 3.2);
      const msiLens = new THREE.Mesh(new THREE.CircleGeometry(0.85, 16), neonMat);
      msiLens.position.set(0, -0.6, 3.2);
      group.add(msiHousing, msiBaffle, msiLens);
      clickables.push(msiHousing, msiBaffle, msiLens);

      // Pannello solare articolato a 3 sezioni nel colore KM0_SAT
      const solarArm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 8), titaniumMat);
      solarArm.rotation.z = Math.PI / 2;
      solarArm.position.set(-3.2, 0, 0);
      const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.8, 0.2), wingSolarMat);
      solarPanel.position.set(-7.2, 0, 0);
      group.add(solarArm, solarPanel);
      clickables.push(solarPanel);

      // Antenna circolare di downlink X-Band per trasmissione dati territoriali
      const xBandDish = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.2, 16), dishMeshMat);
      xBandDish.rotation.x = Math.PI / 2;
      xBandDish.position.set(1.5, 0.8, 1.8);
      group.add(xBandDish);
      clickables.push(xBandDish);

      leftBeaconPos.set(-10.6, 0, 0);
      rightBeaconPos.set(3.4, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 2B. MAP_SAT: COPERNICUS SENTINEL-2B – Mappa 3D, Stradario 360°, Webcam & Meteo
    // -------------------------------------------------------------------------
    case 'MAP_SAT': {
      // Barilotto telescopico multispettrale aperto in carbonio e titanio
      const telescopeTube = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.75, 5.4, 24), carbonFiberMat);
      telescopeTube.rotation.x = Math.PI / 2;
      telescopeTube.position.set(0, 0, 1.3);
      const sunshadeRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 16, 24), goldFoilMat);
      sunshadeRing.position.set(0, 0, 4.1);
      const apertureLens = new THREE.Mesh(new THREE.CircleGeometry(1.32, 24), neonMat);
      apertureLens.position.set(0, 0, 4.05);
      group.add(telescopeTube, sunshadeRing, apertureLens);
      clickables.push(telescopeTube, apertureLens);

      // Modulo avionico + sensore LiDAR nadir
      const avionicsBus = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 2.2), silverFoilMat);
      avionicsBus.position.set(0, 0, -1.7);
      const lidarPod = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 1.2, 16), titaniumMat);
      lidarPod.position.set(0, -2.1, -1.2);
      group.add(avionicsBus, lidarPod);
      clickables.push(avionicsBus, lidarPod);

      // Pannelli solari gemelli nel colore MAP_SAT
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 0.2), wingSolarMat);
      wingL.position.set(-4.9, 0, -1.3);
      wingL.rotation.y = 0.22;
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 0.2), wingSolarMat);
      wingR.position.set(4.9, 0, -1.3);
      wingR.rotation.y = -0.22;
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      const xBandDish = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), dishMeshMat);
      xBandDish.rotation.x = Math.PI / 2;
      xBandDish.position.set(1.4, 1.4, 0);
      group.add(xBandDish);
      clickables.push(xBandDish);

      leftBeaconPos.set(-7.6, 0, -1.3);
      rightBeaconPos.set(7.6, 0, -1.3);
      break;
    }

    // -------------------------------------------------------------------------
    // 5. PI_CHAT_SAT: IRIDIUM-NEXT – Costellazione Mesh & Canale Pi Chat
    // -------------------------------------------------------------------------
    case 'PI_CHAT_SAT': {
      // Iconico chassis a prisma triangolare con coperte termiche argento e bianco
      const prismGeo = new THREE.CylinderGeometry(2.0, 2.0, 5.4, 3);
      const bus = new THREE.Mesh(prismGeo, silverFoilMat);
      bus.rotation.y = Math.PI / 6;
      group.add(bus);
      clickables.push(bus);

      // 3 Grandi Antenne phased-array MMA (Main Mission Antennas) disposte sui 3 lati
      for (let i = 0; i < 3; i++) {
        const angle = (i * 2 * Math.PI) / 3;
        const mma = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.4, 0.22), whiteRadiatorMat);
        mma.position.set(Math.cos(angle) * 1.6, 0, Math.sin(angle) * 1.6);
        mma.rotation.y = -angle + Math.PI / 2;
        group.add(mma);
        clickables.push(mma);
      }

      // Parabole orientabili per cross-link laser e Ka-band inter-satellite
      const dishL = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), dishMeshMat);
      dishL.position.set(-1.6, 2.6, 0);
      const dishR = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), dishMeshMat);
      dishR.position.set(1.6, 2.6, 0);
      group.add(dishL, dishR);
      clickables.push(dishL, dishR);

      // Ali fotovoltaiche bilaterali nel colore PI_CHAT_SAT
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.18), wingSolarMat);
      wingL.position.set(-5.6, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.18), wingSolarMat);
      wingR.position.set(5.6, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-8.4, 0, 0);
      rightBeaconPos.set(8.4, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 9. GLOBAL_MARKET_SAT: INMARSAT-6 – Antenna Riflettente Gigante da 9m
    // -------------------------------------------------------------------------
    case 'GLOBAL_MARKET_SAT': {
      // Chassis principale ottagonale in alluminio e fibra di carbonio
      const bus = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 4.4, 8), silverFoilMat);
      group.add(bus);
      clickables.push(bus);

      // Braccio carbonio estendibile con gigantesca parabola ombrello unfurlable da 9 metri
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.8, 8), titaniumMat);
      boom.position.set(0, 2.4, 1.6);
      boom.rotation.x = Math.PI / 4;
      const bigMeshDish = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 24, 0, Math.PI * 2, 0, Math.PI / 2.4), dishMeshMat);
      bigMeshDish.position.set(0, 4.2, 3.2);
      bigMeshDish.rotation.x = Math.PI / 4;
      group.add(boom, bigMeshDish);
      clickables.push(bigMeshDish);

      // Ali solari nel colore GLOBAL_MARKET_SAT
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 0.22), wingSolarMat);
      wingL.position.set(-6.8, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 0.22), wingSolarMat);
      wingR.position.set(6.8, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-10.4, 0, 0);
      rightBeaconPos.set(10.4, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 11. EXTERNAL_MARKET_SAT: SES-17 – Spacebus NEO con 4 Parabole Ka-Band
    // -------------------------------------------------------------------------
    case 'EXTERNAL_MARKET_SAT': {
      // Chassis spaziale Spacebus NEO in alluminio e carbonio
      const bus = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.6, 4.4), silverFoilMat);
      group.add(bus);
      clickables.push(bus);

      // 4 Parabole riflettenti orientabili (Ka-band spot-beams indipendenti)
      const dishPositions = [
        new THREE.Vector3(-2.6, 1.6, 1.2),
        new THREE.Vector3(2.6, 1.6, 1.2),
        new THREE.Vector3(-2.6, -1.6, 1.2),
        new THREE.Vector3(2.6, -1.6, 1.2),
      ];
      dishPositions.forEach((pos) => {
        const dish = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2.2), dishMeshMat);
        dish.position.copy(pos);
        dish.rotation.y = pos.x > 0 ? -0.4 : 0.4;
        group.add(dish);
        clickables.push(dish);
      });

      // Ali fotovoltaiche nel colore EXTERNAL_MARKET_SAT
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.0, 0.2), wingSolarMat);
      wingL.position.set(-6.8, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.0, 0.2), wingSolarMat);
      wingR.position.set(6.8, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-10.2, 0, 0);
      rightBeaconPos.set(10.2, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 6. SOCCORSO_SAT: NOAA-20 / COSPAS-SARSAT – Soccorso & Emergenza
    // -------------------------------------------------------------------------
    case 'SOCCORSO_SAT': {
      // Chassis ad alta visibilità con bande alternate bianche e rosso soccorso (#dc2626)
      const busWhite = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 3.4), whiteRadiatorMat);
      const busRedStripe = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.4, 3.5), rescueRedMat);
      group.add(busWhite, busRedStripe);
      clickables.push(busWhite, busRedStripe);

      // Antenna SAR elicoidale spirale a 406 MHz per localizzazione beacon di soccorso
      const spiralMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.4, 12), titaniumMat);
      spiralMast.rotation.x = Math.PI / 2;
      spiralMast.position.set(0, 0, 3.2);
      const helixRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.12, 8, 24), neonMat);
      helixRing1.position.set(0, 0, 2.4);
      const helixRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.12, 8, 24), neonMat);
      helixRing2.position.set(0, 0, 3.4);
      const helixRing3 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.12, 8, 24), neonMat);
      helixRing3.position.set(0, 0, 4.4);
      group.add(spiralMast, helixRing1, helixRing2, helixRing3);
      clickables.push(spiralMast, helixRing1, helixRing2, helixRing3);

      // Ali solari nel colore SOCCORSO_SAT
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.18), wingSolarMat);
      wingL.position.set(-5.4, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.18), wingSolarMat);
      wingR.position.set(5.4, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      // Fari stroboscopici di soccorso ad alta intensità
      leftBeaconPos.set(-8.2, 0, 0);
      rightBeaconPos.set(8.2, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 10. CREATOR_ADS_SAT: TERRA – Pubblicità H2W (Ali Oro #ffd700)
    // -------------------------------------------------------------------------
    case 'CREATOR_ADS_SAT': {
      // Piattaforma commerciale geostazionaria Maxar 1300 con lamina Kapton oro
      const bus = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.2, 4.6), goldFoilMat);
      group.add(bus);
      clickables.push(bus);

      // Strumento ottico per monitoraggio campagne territoriali
      const tempoPod = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 2.2), carbonFiberMat);
      tempoPod.position.set(0, -1.4, 2.8);
      const tempoAperture = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.8, 16), titaniumMat);
      tempoAperture.rotation.x = Math.PI / 2;
      tempoAperture.position.set(0, -1.4, 3.8);
      const opticalSensor = new THREE.Mesh(new THREE.CircleGeometry(0.65, 16), neonMat);
      opticalSensor.position.set(0, -1.4, 4.2);
      group.add(tempoPod, tempoAperture, opticalSensor);
      clickables.push(tempoPod, tempoAperture, opticalSensor);

      // Doppie parabole orientabili in fibra di carbonio per trasmissione ad aziende e sponsor
      const dishL = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 20, 0, Math.PI * 2, 0, Math.PI / 2.2), dishMeshMat);
      dishL.rotation.y = Math.PI / 3;
      dishL.position.set(-2.8, 0.8, 1.2);
      const dishR = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 20, 0, Math.PI * 2, 0, Math.PI / 2.2), dishMeshMat);
      dishR.rotation.y = -Math.PI / 3;
      dishR.position.set(2.8, 0.8, 1.2);
      group.add(dishL, dishR);
      clickables.push(dishL, dishR);

      // Ali solari Oro (#ffd700) coordinate ai pin inserzionisti
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.2, 0.22), wingSolarMat);
      wingL.position.set(-7.8, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.2, 0.22), wingSolarMat);
      wingR.position.set(7.8, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-11.8, 0, 0);
      rightBeaconPos.set(11.8, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 11. PUBLISH_STORE_SAT: ICESAT-2 – Vetrina Negozi (Ali Viola + Cornice Oro)
    // -------------------------------------------------------------------------
    case 'PUBLISH_STORE_SAT': {
      // Bus ottagonale argento/oro dedicato alle vetrine locali e negozi fisici
      const storeBus = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 4.4, 8), silverFoilMat);
      const goldBand = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.1, 8), goldFoilMat);
      group.add(storeBus, goldBand);
      clickables.push(storeBus, goldBand);

      // Faro laser / cupola vetrina rivolta verso il territorio
      const atlasPod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 1.8, 16), carbonFiberMat);
      atlasPod.rotation.x = Math.PI / 2;
      atlasPod.position.set(0, 0, 2.8);
      const storeBeacon = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), neonMat);
      storeBeacon.position.set(0, 0, 3.72);
      group.add(atlasPod, storeBeacon);
      clickables.push(atlasPod, storeBeacon);

      // Anello di broadcast locale per attività e professionisti
      const broadcastRing = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.16, 10, 28), neonMat);
      broadcastRing.rotation.x = Math.PI / 2;
      group.add(broadcastRing);
      clickables.push(broadcastRing);

      // Doppie ali fotovoltaiche Viola (#8b5cf6) con fascia Oro (#d4af37) coordinata ai pin commercianti
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.8, 0.2), wingSolarMat);
      wingL.position.set(-6.2, 0, 0);
      const wingLTrim = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.38, 0.24), goldFoilMat);
      wingLTrim.position.set(-6.2, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.8, 0.2), wingSolarMat);
      wingR.position.set(6.2, 0, 0);
      const wingRTrim = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.38, 0.24), goldFoilMat);
      wingRTrim.position.set(6.2, 0, 0);
      group.add(wingL, wingLTrim, wingR, wingRTrim);
      clickables.push(wingL, wingLTrim, wingR, wingRTrim);

      leftBeaconPos.set(-9.4, 0, 0);
      rightBeaconPos.set(9.4, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 9. ACTIONFLOW_SAT: NODO MODULARE HUB APP ESTERNE
    // -------------------------------------------------------------------------
    case 'ACTIONFLOW_SAT': {
      const corePrism = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.8, 3), carbonFiberMat);
      corePrism.rotation.x = Math.PI / 2;
      const emeraldRing = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.18, 12, 32), ionPlasmaMat);
      emeraldRing.rotation.y = Math.PI / 2;
      group.add(corePrism, emeraldRing);
      clickables.push(corePrism, emeraldRing);

      // 3 moduli/ali esterni nel colore ACTIONFLOW_SAT
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI * 2) / 3;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 0.22), wingSolarMat);
        arm.position.set(Math.cos(angle) * 4.4, Math.sin(angle) * 4.4, 0);
        arm.rotation.z = angle;
        group.add(arm);
        clickables.push(arm);
      }

      leftBeaconPos.set(-6.8, 0, 0);
      rightBeaconPos.set(6.8, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 10. DEFIANCE_PULSE_SAT: SATELLITE CREATIVO MEDIA, MUSICA & VIDEO
    // -------------------------------------------------------------------------
    case 'DEFIANCE_PULSE_SAT': {
      const pulseCore = new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 1), goldFoilMat);
      const harmonicRing = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.2, 12, 36), neonMat);
      harmonicRing.rotation.x = Math.PI / 3;
      group.add(pulseCore, harmonicRing);
      clickables.push(pulseCore, harmonicRing);

      const sailL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.8, 0.2), wingSolarMat);
      sailL.position.set(-6.4, 0, 0);
      const sailR = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.8, 0.2), wingSolarMat);
      sailR.position.set(6.4, 0, 0);
      group.add(sailL, sailR);
      clickables.push(sailL, sailR);

      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.6, 8), titaniumMat);
      antenna.position.set(0, 3.4, 0);
      group.add(antenna);
      clickables.push(antenna);

      leftBeaconPos.set(-9.8, 0, 0);
      rightBeaconPos.set(9.8, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 12. WORLD_PRODUCTS_SAT: SENTINEL-2A – Catalogo Prodotti del Mondo
    // -------------------------------------------------------------------------
    case 'WORLD_PRODUCTS_SAT': {
      const bus = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.2, 4.4), goldFoilMat);
      const scannerPod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 2.0, 12), carbonFiberMat);
      scannerPod.rotation.x = Math.PI / 2;
      scannerPod.position.set(0, 0, 2.8);
      const opticalAperture = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), neonMat);
      opticalAperture.position.set(0, 0, 3.85);
      const cargoRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.16, 10, 28), neonMat);
      cargoRing.rotation.x = Math.PI / 2;
      group.add(bus, scannerPod, opticalAperture, cargoRing);
      clickables.push(bus, scannerPod, opticalAperture, cargoRing);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.8, 0.2), wingSolarMat);
      wingL.position.set(-6.6, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.8, 0.2), wingSolarMat);
      wingR.position.set(6.6, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-9.9, 0, 0);
      rightBeaconPos.set(9.9, 0, 0);
      break;
    }

    // -------------------------------------------------------------------------
    // 13. TRACKTRICK_SAT: SENTINEL-2B – Comparazione Neutrale & Trasparenza
    // -------------------------------------------------------------------------
    case 'TRACKTRICK_SAT': {
      const shieldBus = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 4.4, 6), silverFoilMat);
      const goldSensorBand = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.0, 6), goldFoilMat);
      const radarDish = new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2.2), dishMeshMat);
      radarDish.position.set(0, 2.1, 1.4);
      const radarBeacon = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.16, 10, 28), neonMat);
      radarBeacon.rotation.x = Math.PI / 2;
      group.add(shieldBus, goldSensorBand, radarDish, radarBeacon);
      clickables.push(shieldBus, goldSensorBand, radarDish, radarBeacon);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.8, 0.2), wingSolarMat);
      wingL.position.set(-6.4, 0, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.8, 0.2), wingSolarMat);
      wingR.position.set(6.4, 0, 0);
      group.add(wingL, wingR);
      clickables.push(wingL, wingR);

      leftBeaconPos.set(-9.6, 0, 0);
      rightBeaconPos.set(9.6, 0, 0);
      break;
    }
  }

  // Targhetta billboard ad alta leggibilità sopra il satellite (+Y radiale lontano dalla Terra)
  const badgeSprite = createCraftBadge(sat.codeName, sat.name, sat.color, sat.icon || '🛰️');
  craftGroup.add(badgeSprite);
  clickables.push(badgeSprite);

  // Luci di posizione discrete alle estremità delle ali (il colore protagonista resta sulle ali)
  // - BLINKING (METEO_SAT, MAP_SAT): lampeggio di navigazione compatto (ON/OFF)
  // - Altri satelliti: piccole luci neutre di posizione
  const isBlinking = lightMode === 'BLINKING';
  const isBright = lightMode === 'BRIGHT';

  const beaconRadius = isBlinking ? 0.45 : 0.34;
  const beaconGeo = new THREE.SphereGeometry(beaconRadius, 12, 12);
  const leftColor = isBlinking ? new THREE.Color(0xef4444) : new THREE.Color(0xf8fafc);
  const rightColor = isBlinking ? new THREE.Color(0x10b981) : new THREE.Color(0xf8fafc);

  const leftMat = new THREE.MeshBasicMaterial({
    color: leftColor,
    transparent: !isBlinking,
    opacity: isBlinking ? 1.0 : 0.65,
  });
  const leftBeacon = new THREE.Mesh(beaconGeo, leftMat);
  leftBeacon.position.copy(leftBeaconPos);
  group.add(leftBeacon);

  const rightMat = new THREE.MeshBasicMaterial({
    color: rightColor,
    transparent: !isBlinking,
    opacity: isBlinking ? 1.0 : 0.65,
  });
  const rightBeacon = new THREE.Mesh(beaconGeo, rightMat);
  rightBeacon.position.copy(rightBeaconPos);
  group.add(rightBeacon);

  // Corona luminosa centrale attorno al satellite ingrandito (AdditiveBlending)
  const coronaGeo = new THREE.SphereGeometry(7.8, 16, 16);
  const coronaMat = new THREE.MeshBasicMaterial({
    color: satColorObj,
    transparent: true,
    opacity: isBright ? 0.16 : isBlinking ? 0.14 : 0.10,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  craftGroup.add(coronaMesh);

  // Sfera invisibile ampia di aggancio tocco/clic proporzionata alle ali ingrandite
  const hitGeo = new THREE.SphereGeometry(24.0, 12, 12);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false, wireframe: false });
  const hitSphere = new THREE.Mesh(hitGeo, hitMat);
  craftGroup.add(hitSphere);
  clickables.push(hitSphere);

  // Anello radar luminoso ben visibile attorno al satellite ingrandito in orbita
  const pulseGeo = new THREE.RingGeometry(8.2, isBright ? 10.6 : 9.6, 32);
  const pulseMat = new THREE.MeshBasicMaterial({
    color: satColorObj,
    transparent: true,
    opacity: isBright ? 0.42 : isBlinking ? 0.34 : 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const radarPulse = new THREE.Mesh(pulseGeo, pulseMat);
  radarPulse.rotation.x = Math.PI / 2;
  craftGroup.add(radarPulse);

  // Scala esterna 0.50 invariata (geometria interna scalata 4.2x + corona + badge + hitbox ampliati)
  craftGroup.scale.set(0.50, 0.50, 0.50);

  // Metadati per interazione raycasting touch/click (preservando eventuali campi esistenti es. baseLocalY)
  clickables.forEach((mesh) => {
    mesh.userData = {
      ...(mesh.userData || {}),
      isSatellite: true,
      satelliteId: sat.id,
      lightMode,
      name: `${sat.name} (${sat.codeName})`,
      description: sat.h2wRole,
    };
  });

  return {
    group: craftGroup,
    craftGroup,
    clickables,
    leftBeacon,
    rightBeacon,
    strobeBeacons: isBlinking ? [leftBeacon, rightBeacon] : [],
    radarPulse,
    badgeSprite,
    wingSolarMat,
    lightMode,
  };
}
