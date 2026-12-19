// Store per progetti creativi e libreria media (Punto 1 — Creative Studio).
// Persistenza su file JSON locale, stesso pattern di adStore/adOrders.
// Nessuna nuova dipendenza esterna.

import fs from 'fs';
import path from 'path';
import { safeKey } from './adStore';

const PROJECTS_PATH = path.resolve(process.cwd(), '.runtime-creative-projects.json');
const MEDIA_PATH = path.resolve(process.cwd(), '.runtime-creative-media.json');

export interface CreativeProject {
  id: string;
  advertiserId: string;
  advertiserUsername?: string;
  name: string;
  type: 'banner' | 'video';
  canvasState: Record<string, unknown>;
  exportedUrl?: string;
  mimeType?: string;
  width: number;
  height: number;
  format?: string;
  status: 'draft' | 'exported' | 'submitted';
  campaignId?: string;
  orderId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MediaItem {
  id: string;
  advertiserId: string;
  fileKey: string;
  fileUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
  tags?: string[];
}

interface ProjectsStore {
  projects: Record<string, CreativeProject>;
}

interface MediaStore {
  media: Record<string, MediaItem>;
}

function toNullProtoMap<T>(src: Record<string, T> | null | undefined): Record<string, T> {
  const out: Record<string, T> = Object.create(null);
  if (!src || typeof src !== 'object') return out;
  for (const [k, v] of Object.entries(src)) {
    const key = safeKey(k);
    if (key && Object.prototype.hasOwnProperty.call(src, k)) {
      out[key] = v;
    }
  }
  return out;
}

function readMapEntry<T>(map: Record<string, T>, id: unknown): T | null {
  const key = safeKey(id);
  if (!key || !Object.prototype.hasOwnProperty.call(map, key)) return null;
  return map[key] ?? null;
}

let _projectsCache: ProjectsStore | null = null;
let _mediaCache: MediaStore | null = null;
let _projectsDirty = false;
let _mediaDirty = false;

function loadProjects(): ProjectsStore {
  if (_projectsCache) return _projectsCache;
  try {
    if (fs.existsSync(PROJECTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PROJECTS_PATH, 'utf8')) as Partial<ProjectsStore>;
      _projectsCache = { projects: toNullProtoMap(parsed.projects) };
    } else {
      _projectsCache = { projects: Object.create(null) };
    }
  } catch {
    _projectsCache = { projects: Object.create(null) };
  }
  return _projectsCache;
}

function saveProjects(): void {
  if (!_projectsCache || !_projectsDirty) return;
  try {
    fs.writeFileSync(PROJECTS_PATH, JSON.stringify(_projectsCache, null, 2), 'utf8');
    _projectsDirty = false;
  } catch {
    // scrittura fallita: il cache resta in memoria
  }
}

function loadMedia(): MediaStore {
  if (_mediaCache) return _mediaCache;
  try {
    if (fs.existsSync(MEDIA_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MEDIA_PATH, 'utf8')) as Partial<MediaStore>;
      _mediaCache = { media: toNullProtoMap(parsed.media) };
    } else {
      _mediaCache = { media: Object.create(null) };
    }
  } catch {
    _mediaCache = { media: Object.create(null) };
  }
  return _mediaCache;
}

function saveMedia(): void {
  if (!_mediaCache || !_mediaDirty) return;
  try {
    fs.writeFileSync(MEDIA_PATH, JSON.stringify(_mediaCache, null, 2), 'utf8');
    _mediaDirty = false;
  } catch {
    // scrittura fallita
  }
}

function genId(): string {
  const buf = new Uint8Array(4);
  try {
    crypto.getRandomValues(buf);
  } catch {
    // fallback se Web Crypto non disponibile
  }
  const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${Date.now().toString(36)}-${hex}`;
}

function nowMs(): number {
  return Date.now();
}

// ========== Progetti creativi ==========

export function getProject(id: string): CreativeProject | null {
  return readMapEntry(loadProjects().projects, id);
}

export function listProjectsByAdvertiser(advertiserId: string): CreativeProject[] {
  return Object.values(loadProjects().projects).filter((p) => p.advertiserId === advertiserId);
}

export function createProject(input: {
  advertiserId: string;
  advertiserUsername?: string;
  name: string;
  type: 'banner' | 'video';
  canvasState: Record<string, unknown>;
  width: number;
  height: number;
  format?: string;
}): CreativeProject {
  const project: CreativeProject = {
    id: genId(),
    advertiserId: input.advertiserId,
    advertiserUsername: input.advertiserUsername,
    name: input.name,
    type: input.type,
    canvasState: input.canvasState,
    width: input.width,
    height: input.height,
    format: input.format,
    status: 'draft',
    createdAt: nowMs(),
    updatedAt: nowMs(),
  };
  const key = safeKey(project.id);
  const store = loadProjects();
  if (key) {
    store.projects[key] = project;
    _projectsDirty = true;
    saveProjects();
  }
  return project;
}

const ALLOWED_PROJECT_STATUSES = new Set<CreativeProject['status']>(['draft', 'exported', 'submitted']);
const FORBIDDEN_PATCH_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeNestedValue(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    throw new Error('canvasState supera la profondità massima consentita');
  }
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('canvasState contiene numeri non finiti');
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeNestedValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_PATCH_KEYS.has(k)) continue;
      if (!Object.prototype.hasOwnProperty.call(value, k) || v === undefined) continue;
      clean[k] = sanitizeNestedValue(v, depth + 1);
    }
    return clean;
  }
  throw new Error('canvasState contiene tipi non supportati');
}

function isSafeProjectExportUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2_000_000) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/api/media/')) {
    return !trimmed.includes('..');
  }
  if (/^data:(image|video)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function updateProject(
  id: string,
  patch: Partial<Pick<CreativeProject, 'name' | 'canvasState' | 'width' | 'height' | 'format' | 'status' | 'exportedUrl' | 'mimeType' | 'campaignId' | 'orderId'>>
): CreativeProject | null {
  const store = loadProjects();
  const project = readMapEntry(store.projects, id);
  if (!project) return null;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('Patch progetto non valido');
  }

  const validated: Partial<CreativeProject> = {};
  const src = patch as Record<string, unknown>;

  if (Object.prototype.hasOwnProperty.call(src, 'name') && src.name !== undefined) {
    if (typeof src.name !== 'string') throw new Error('Campo name deve essere una stringa');
    const name = src.name.trim();
    if (name.length < 1 || name.length > 160) {
      throw new Error('Campo name deve avere lunghezza tra 1 e 160 caratteri');
    }
    validated.name = name;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'canvasState') && src.canvasState !== undefined) {
    if (typeof src.canvasState !== 'object' || src.canvasState === null || Array.isArray(src.canvasState)) {
      throw new Error('Campo canvasState deve essere un oggetto');
    }
    validated.canvasState = sanitizeNestedValue(src.canvasState) as Record<string, unknown>;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'width') && src.width !== undefined) {
    if (typeof src.width !== 'number' || !Number.isInteger(src.width) || src.width < 1 || src.width > 10000) {
      throw new Error('Campo width deve essere un intero tra 1 e 10000');
    }
    validated.width = src.width;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'height') && src.height !== undefined) {
    if (typeof src.height !== 'number' || !Number.isInteger(src.height) || src.height < 1 || src.height > 10000) {
      throw new Error('Campo height deve essere un intero tra 1 e 10000');
    }
    validated.height = src.height;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'format') && src.format !== undefined) {
    if (typeof src.format !== 'string') throw new Error('Campo format deve essere una stringa');
    const format = src.format.trim();
    if (format.length > 64) throw new Error('Campo format troppo lungo');
    validated.format = format;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'status') && src.status !== undefined) {
    if (typeof src.status !== 'string' || !ALLOWED_PROJECT_STATUSES.has(src.status as CreativeProject['status'])) {
      throw new Error('Campo status non valido');
    }
    validated.status = src.status as CreativeProject['status'];
  }

  if (Object.prototype.hasOwnProperty.call(src, 'exportedUrl') && src.exportedUrl !== undefined) {
    if (typeof src.exportedUrl !== 'string' || !isSafeProjectExportUrl(src.exportedUrl)) {
      throw new Error('Campo exportedUrl non valido o schema non consentito');
    }
    validated.exportedUrl = src.exportedUrl.trim();
  }

  if (Object.prototype.hasOwnProperty.call(src, 'mimeType') && src.mimeType !== undefined) {
    if (typeof src.mimeType !== 'string' || src.mimeType.length > 128 || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(src.mimeType.trim())) {
      throw new Error('Campo mimeType non valido');
    }
    validated.mimeType = src.mimeType.trim().toLowerCase();
  }

  if (Object.prototype.hasOwnProperty.call(src, 'campaignId') && src.campaignId !== undefined) {
    if (typeof src.campaignId !== 'string') throw new Error('Campo campaignId deve essere una stringa');
    const cid = safeKey(src.campaignId.trim());
    if (!cid || cid.length > 128) throw new Error('Campo campaignId non valido');
    validated.campaignId = cid;
  }

  if (Object.prototype.hasOwnProperty.call(src, 'orderId') && src.orderId !== undefined) {
    if (typeof src.orderId !== 'string') throw new Error('Campo orderId deve essere una stringa');
    const oid = safeKey(src.orderId.trim());
    if (!oid || oid.length > 128) throw new Error('Campo orderId non valido');
    validated.orderId = oid;
  }

  if (validated.name !== undefined) project.name = validated.name;
  if (validated.canvasState !== undefined) project.canvasState = validated.canvasState;
  if (validated.width !== undefined) project.width = validated.width;
  if (validated.height !== undefined) project.height = validated.height;
  if (validated.format !== undefined) project.format = validated.format;
  if (validated.status !== undefined) project.status = validated.status;
  if (validated.exportedUrl !== undefined) project.exportedUrl = validated.exportedUrl;
  if (validated.mimeType !== undefined) project.mimeType = validated.mimeType;
  if (validated.campaignId !== undefined) project.campaignId = validated.campaignId;
  if (validated.orderId !== undefined) project.orderId = validated.orderId;

  project.updatedAt = nowMs();
  _projectsDirty = true;
  saveProjects();
  return project;
}

export function deleteProject(id: string): boolean {
  const key = safeKey(id);
  if (!key) return false;
  const store = loadProjects();
  if (!readMapEntry(store.projects, key)) return false;
  delete store.projects[key];
  _projectsDirty = true;
  saveProjects();
  return true;
}

export function exportProject(id: string, exportedUrl: string, mimeType: string): CreativeProject | null {
  return updateProject(id, { exportedUrl, mimeType, status: 'exported' });
}

// ========== Libreria media ==========

export function getMedia(id: string): MediaItem | null {
  return readMapEntry(loadMedia().media, id);
}

export function listMediaByAdvertiser(advertiserId: string): MediaItem[] {
  return Object.values(loadMedia().media).filter((m) => m.advertiserId === advertiserId);
}

export function addMedia(input: {
  advertiserId: string;
  fileKey: string;
  fileUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  tags?: string[];
}): MediaItem {
  const item: MediaItem = {
    id: genId(),
    advertiserId: input.advertiserId,
    fileKey: input.fileKey,
    fileUrl: input.fileUrl,
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    tags: input.tags,
    uploadedAt: nowMs(),
  };
  const key = safeKey(item.id);
  const store = loadMedia();
  if (key) {
    store.media[key] = item;
    _mediaDirty = true;
    saveMedia();
  }
  return item;
}

export function deleteMedia(id: string): boolean {
  const key = safeKey(id);
  if (!key) return false;
  const store = loadMedia();
  if (!readMapEntry(store.media, key)) return false;
  delete store.media[key];
  _mediaDirty = true;
  saveMedia();
  return true;
}

/** Resetta entrambi gli store per i test. */
export function resetCreativeStoreForTests(): void {
  _projectsCache = null;
  _mediaCache = null;
  _projectsDirty = false;
  _mediaDirty = false;
  try {
    fs.unlinkSync(PROJECTS_PATH);
  } catch {
    // ignorato
  }
  try {
    fs.unlinkSync(MEDIA_PATH);
  } catch {
    // ignorato
  }
}
