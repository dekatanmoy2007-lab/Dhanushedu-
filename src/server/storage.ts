import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Response } from 'express';
import multer from 'multer';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { studyNotes } from '../db/schema.ts';

// 5 GB total library storage quota across Study Notes, PYQ Papers, and Exam Question Papers
export const TOTAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
export const MAX_UPLOAD_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB per file
// Files <= 12 MB are kept in PostgreSQL so they survive container restarts & redeployments;
// larger files (12 MB – 100 MB) stream to disk storage to keep RAM and DB lean.
export const INLINE_DB_MAX_BYTES = 12 * 1024 * 1024;
export const DISK_POINTER_PREFIX = '@file:';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const TEMP_DIR = path.join(UPLOADS_ROOT, '.tmp');

function ensureUploadDirs() {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

export const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function sanitizeStoredFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document';
}

function extensionForMime(mime: string, originalName: string): string {
  if (mime === 'application/pdf') return '.pdf';
  if (mime === 'image/png') return '.png';
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/webp') return '.webp';
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return ext.slice(0, 10) || '.bin';
}

export function createDocumentUpload() {
  ensureUploadDirs();
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        ensureUploadDirs();
        cb(null, TEMP_DIR);
      },
      filename: (_req, file, cb) => {
        const ext = extensionForMime(file.mimetype, file.originalname);
        cb(null, `${crypto.randomUUID()}${ext}`);
      },
    }),
    limits: { fileSize: MAX_UPLOAD_FILE_SIZE_BYTES },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_DOCUMENT_MIMES.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Only PDF, PNG, JPEG, and WEBP files are allowed.'));
      }
    },
  });
}

export function verifyMagicBytesBuffer(buffer: Buffer, mime: string): boolean {
  if (buffer.length < 4) return false;
  if (mime === 'application/pdf') {
    return buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46; // %PDF
  }
  if (mime === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mime === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

export function verifyMagicBytesFromFile(filePath: string, mime: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    return verifyMagicBytesBuffer(header.subarray(0, bytesRead), mime);
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

export function safeUnlink(filePath: string | null | undefined) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failures
  }
}

function resolveDiskPathFromPointer(pointer: string): string | null {
  if (!pointer.startsWith(DISK_POINTER_PREFIX)) return null;
  const rawName = pointer.slice(DISK_POINTER_PREFIX.length);
  const safeName = path.basename(rawName);
  if (!safeName || safeName !== rawName || safeName.includes('..')) return null;
  const fullPath = path.resolve(UPLOADS_ROOT, safeName);
  if (!fullPath.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return fullPath;
}

export interface StorageUsageSummary {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  maxFileSizeBytes: number;
  percentUsed: number;
  fileCount: number;
}

export async function getStorageUsage(): Promise<StorageUsageSummary> {
  const rows = await db
    .select({
      used: sql<string>`COALESCE(SUM(${studyNotes.fileSize}), 0)`,
      count: sql<string>`COUNT(*) FILTER (WHERE ${studyNotes.fileName} IS NOT NULL)`,
    })
    .from(studyNotes);

  const usedBytes = Math.max(0, Number(rows[0]?.used ?? 0));
  const fileCount = Math.max(0, Number(rows[0]?.count ?? 0));
  const remainingBytes = Math.max(0, TOTAL_STORAGE_QUOTA_BYTES - usedBytes);
  const percentUsed = Math.min(100, Number(((usedBytes / TOTAL_STORAGE_QUOTA_BYTES) * 100).toFixed(2)));

  return {
    usedBytes,
    quotaBytes: TOTAL_STORAGE_QUOTA_BYTES,
    remainingBytes,
    maxFileSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES,
    percentUsed,
    fileCount,
  };
}

export async function assertStorageQuota(incomingBytes: number, replacingBytes = 0): Promise<void> {
  const usage = await getStorageUsage();
  const projected = Math.max(0, usage.usedBytes - Math.max(0, replacingBytes)) + incomingBytes;
  if (projected > TOTAL_STORAGE_QUOTA_BYTES) {
    const remainingMb = (usage.remainingBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`Storage quota exceeded (5 GB limit). Remaining space: ${remainingMb} MB.`);
  }
}

export async function persistUploadedFile(file: Express.Multer.File): Promise<{
  fileName: string;
  fileMime: string;
  fileSize: number;
  fileDataBase64: string;
}> {
  ensureUploadDirs();
  const safeName = sanitizeStoredFileName(file.originalname);

  if (file.size <= INLINE_DB_MAX_BYTES) {
    const buffer = await fs.promises.readFile(file.path);
    safeUnlink(file.path);
    return {
      fileName: safeName,
      fileMime: file.mimetype,
      fileSize: file.size,
      fileDataBase64: buffer.toString('base64'),
    };
  }

  const ext = extensionForMime(file.mimetype, file.originalname);
  const diskName = `${crypto.randomUUID()}${ext}`;
  const destPath = path.join(UPLOADS_ROOT, diskName);
  try {
    await fs.promises.rename(file.path, destPath);
  } catch {
    await fs.promises.copyFile(file.path, destPath);
    safeUnlink(file.path);
  }

  return {
    fileName: safeName,
    fileMime: file.mimetype,
    fileSize: file.size,
    fileDataBase64: `${DISK_POINTER_PREFIX}${diskName}`,
  };
}

export function cleanupStoredFile(fileDataBase64: string | null | undefined) {
  if (!fileDataBase64 || !fileDataBase64.startsWith(DISK_POINTER_PREFIX)) return;
  const fullPath = resolveDiskPathFromPointer(fileDataBase64);
  safeUnlink(fullPath);
}

export function sendStoredFile(
  res: Response,
  row: {
    fileName: string | null;
    fileMime: string | null;
    fileDataBase64: string | null;
  },
  isInlinePreview: boolean,
  fallbackName: string,
) {
  if (!row.fileDataBase64 || !row.fileMime) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const safeName = sanitizeStoredFileName(row.fileName ?? fallbackName);
  const disposition = isInlinePreview ? 'inline' : 'attachment';

  res.setHeader('Content-Type', row.fileMime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);

  if (row.fileDataBase64.startsWith(DISK_POINTER_PREFIX)) {
    const diskPath = resolveDiskPathFromPointer(row.fileDataBase64);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Stored file is unavailable on server. Please ask teacher to re-upload.' });
      return;
    }
    const stat = fs.statSync(diskPath);
    const total = stat.size;
    const rangeHeader = res.req?.headers?.range;

    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
      const start = startStr ? Math.min(Number(startStr), total - 1) : 0;
      const end = endStr ? Math.min(Number(endStr), total - 1) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(diskPath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(diskPath).pipe(res);
    return;
  }

  const buffer = Buffer.from(row.fileDataBase64, 'base64');
  res.setHeader('Content-Length', String(buffer.length));
  res.send(buffer);
}
