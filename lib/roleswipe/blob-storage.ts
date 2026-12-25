import { randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_RESUME_BYTES = 4 * 1024 * 1024; // 4 MB (under Vercel 4.5 MB body cap)

const ALLOWED_IMAGE_MIMES = new Map<string, "jpg" | "png" | "webp">([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export type ValidatedUpload = {
  bytes: Uint8Array;
  contentType: string;
  extension: "jpg" | "png" | "webp" | "pdf";
  fileName: string;
  sizeBytes: number;
};

export type StoredPrivateBlob = {
  storageKey: string;
  contentType: string;
  sizeBytes: number;
};

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageValidationError";
  }
}

export class StorageUnavailableError extends Error {
  constructor(message = "File storage is not configured yet.") {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

export function isBlobStorageConfigured(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
      (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN),
  );
}

export function sanitizeFileName(rawName: string, fallback: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? fallback;
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"<>:|?*]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function startsWithBytes(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) {
    return false;
  }
  return signature.every((value, index) => bytes[index] === value);
}

function detectImageType(
  bytes: Uint8Array,
): { contentType: string; extension: "jpg" | "png" | "webp" } | null {
  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ) {
    return { contentType: "image/png", extension: "png" };
  }
  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

export function validateAvatarUpload(
  fileName: string,
  declaredMime: string,
  bytes: Uint8Array,
): ValidatedUpload {
  if (bytes.byteLength === 0) {
    throw new StorageValidationError("Profile photo file is empty.");
  }
  if (bytes.byteLength > MAX_AVATAR_BYTES) {
    throw new StorageValidationError("Profile photo must be 2 MB or smaller.");
  }
  if (declaredMime && !ALLOWED_IMAGE_MIMES.has(declaredMime.toLowerCase())) {
    throw new StorageValidationError(
      "Only JPEG, PNG, and WebP profile photos are allowed.",
    );
  }

  const detected = detectImageType(bytes);
  if (!detected) {
    throw new StorageValidationError(
      "File content does not match a valid JPEG, PNG, or WebP image.",
    );
  }

  return {
    bytes,
    contentType: detected.contentType,
    extension: detected.extension,
    fileName: sanitizeFileName(fileName, `avatar.${detected.extension}`),
    sizeBytes: bytes.byteLength,
  };
}

export function validateResumePdfUpload(
  fileName: string,
  declaredMime: string,
  bytes: Uint8Array,
): ValidatedUpload {
  if (bytes.byteLength === 0) {
    throw new StorageValidationError("Resume file is empty.");
  }
  if (bytes.byteLength > MAX_RESUME_BYTES) {
    throw new StorageValidationError("Resume PDF must be 4 MB or smaller.");
  }
  const normalizedMime = declaredMime.toLowerCase();
  if (
    normalizedMime &&
    normalizedMime !== "application/pdf" &&
    normalizedMime !== "application/x-pdf"
  ) {
    throw new StorageValidationError("Only PDF resumes are supported.");
  }

  // Standard PDF magic bytes: %PDF-
  if (!startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    throw new StorageValidationError("Uploaded file is not a valid PDF.");
  }

  return {
    bytes,
    contentType: "application/pdf",
    extension: "pdf",
    fileName: sanitizeFileName(fileName, "resume.pdf"),
    sizeBytes: bytes.byteLength,
  };
}

function assertStorageConfigured(): void {
  if (!isBlobStorageConfigured()) {
    throw new StorageUnavailableError(
      "Vercel Blob is not configured yet. Connect a Private Blob store and pull env vars.",
    );
  }
}

export async function uploadPrivateBlob(
  kind: "avatars" | "resumes",
  candidateId: string,
  upload: ValidatedUpload,
): Promise<StoredPrivateBlob> {
  assertStorageConfigured();

  const safeCandidateId = candidateId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeCandidateId) {
    throw new StorageValidationError("Invalid candidate identifier.");
  }

  const pathname = `roleswipe/${kind}/${safeCandidateId}/${randomUUID()}.${upload.extension}`;
  const blob = await put(pathname, Buffer.from(upload.bytes), {
    access: "private",
    contentType: upload.contentType,
    addRandomSuffix: false,
  });

  return {
    storageKey: blob.pathname,
    contentType: upload.contentType,
    sizeBytes: upload.sizeBytes,
  };
}

export async function readPrivateBlob(storageKey: string): Promise<{
  stream: ReadableStream<Uint8Array>;
  contentType: string;
} | null> {
  assertStorageConfigured();

  if (!storageKey || !storageKey.startsWith("roleswipe/")) {
    return null;
  }

  const result = await get(storageKey, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return null;
  }

  return {
    stream: result.stream,
    contentType: result.blob.contentType || "application/octet-stream",
  };
}

export async function deletePrivateBlob(
  storageKey: string | null | undefined,
): Promise<void> {
  if (!storageKey || !storageKey.startsWith("roleswipe/")) {
    return;
  }
  if (!isBlobStorageConfigured()) {
    return;
  }

  try {
    await del(storageKey);
  } catch (error) {
    console.error(
      "RoleSwipe blob cleanup failed",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
}