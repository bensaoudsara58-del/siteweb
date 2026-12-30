import type { DocumentFolder } from '../types/index.ts';

const DB_NAME = 'expert_digital_files_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 Mo per file

export const DOCUMENT_FOLDERS: DocumentFolder[] = [
  'Contrats',
  'Devis',
  'Factures',
  'Fichiers clients',
  'Autres',
];

export const ACCEPTED_EXTENSIONS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
  '.json',
  '.zip',
];

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function getFileKind(
  mimeType: string,
  fileName: string,
): 'pdf' | 'image' | 'sheet' | 'doc' | 'text' | 'archive' | 'other' {
  const mime = (mimeType || '').toLowerCase();
  const ext = (fileName || '').toLowerCase().split('.').pop() ?? '';

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return 'image';
  }
  if (['xls', 'xlsx', 'csv'].includes(ext) || mime.includes('spreadsheet') || mime.includes('excel')) {
    return 'sheet';
  }
  if (['doc', 'docx'].includes(ext) || mime.includes('word')) return 'doc';
  if (['txt', 'md', 'json'].includes(ext) || mime.startsWith('text/')) return 'text';
  if (['zip', 'rar', '7z'].includes(ext) || mime.includes('zip')) return 'archive';
  return 'other';
}

export function isPreviewableKind(kind: ReturnType<typeof getFileKind>): boolean {
  return kind === 'pdf' || kind === 'image' || kind === 'text';
}

export function validateUploadFile(file: File): string | null {
  if (file.size <= 0) {
    return 'Le fichier sélectionné est vide.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `Le fichier dépasse la taille maximale autorisée (${formatFileSize(MAX_FILE_SIZE_BYTES)}).`;
  }
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt && !file.type.startsWith('image/') && !file.type.startsWith('text/')) {
    return 'Format non pris en charge. Utilisez PDF, image, Word, Excel, CSV, TXT, JSON ou ZIP.';
  }
  return null;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB non disponible dans ce navigateur.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Impossible d'ouvrir le stockage local."));
  });
}

export async function saveDocumentBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Échec de la sauvegarde du fichier.'));
    };
  });
}

export async function getDocumentBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Blob | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Échec de la lecture du fichier.'));
      };
    });
  } catch {
    return null;
  }
}

export async function deleteDocumentBlob(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function clearAllDocumentBlobs(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'document';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
