import { assertDatabaseWritesEnabled } from "@/lib/db/write-pause";
import {
  clearCandidateAvatar,
  getCandidateStorageKeys,
  saveCandidateAvatar,
} from "@/lib/roleswipe/ats-service";
import {
  MAX_AVATAR_BYTES,
  deletePrivateBlob,
  readPrivateBlob,
  uploadPrivateBlob,
  validateAvatarUpload,
} from "@/lib/roleswipe/blob-storage";
import {
  handleRoleSwipeError,
  jsonNoStore,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    const keys = await getCandidateStorageKeys(resolved.value.candidate.id);
    if (!keys?.avatarStorageKey) {
      return jsonNoStore({ error: "No profile photo uploaded." }, 404);
    }

    const blob = await readPrivateBlob(keys.avatarStorageKey);
    if (!blob) {
      return jsonNoStore({ error: "Profile photo not found." }, 404);
    }

    return new Response(blob.stream, {
      status: 200,
      headers: {
        "Content-Type": blob.contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/avatar", error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    assertDatabaseWritesEnabled();

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonNoStore({ error: "Invalid multipart form data." }, 400);
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonNoStore(
        { error: "Please select an image file to upload." },
        400,
      );
    }

    if (file.size > MAX_AVATAR_BYTES) {
      return jsonNoStore(
        { error: "Profile photo must be 2 MB or smaller." },
        400,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateAvatarUpload(file.name, file.type, bytes);
    const stored = await uploadPrivateBlob(
      "avatars",
      resolved.value.candidate.id,
      validated,
    );

    let result: Awaited<ReturnType<typeof saveCandidateAvatar>>;
    try {
      result = await saveCandidateAvatar(
        resolved.value.candidate.id,
        stored.storageKey,
      );
    } catch (error) {
      await deletePrivateBlob(stored.storageKey);
      throw error;
    }

    if (
      result.previousStorageKey &&
      result.previousStorageKey !== stored.storageKey
    ) {
      await deletePrivateBlob(result.previousStorageKey);
    }

    return jsonNoStore({ candidate: result.candidate });
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/avatar", error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    const result = await clearCandidateAvatar(resolved.value.candidate.id);
    if (result.previousStorageKey) {
      await deletePrivateBlob(result.previousStorageKey);
    }
    return jsonNoStore({ candidate: result.candidate });
  } catch (error) {
    return handleRoleSwipeError("DELETE /api/roleswipe/avatar", error);
  }
}