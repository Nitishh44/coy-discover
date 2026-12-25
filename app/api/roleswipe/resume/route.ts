import { assertDatabaseWritesEnabled } from "@/lib/db/write-pause";
import {
  clearCandidateResumeUpload,
  getCandidateStorageKeys,
  saveCandidateResumeUpload,
} from "@/lib/roleswipe/ats-service";
import {
  MAX_RESUME_BYTES,
  deletePrivateBlob,
  readPrivateBlob,
  sanitizeFileName,
  uploadPrivateBlob,
  validateResumePdfUpload,
} from "@/lib/roleswipe/blob-storage";
import {
  handleRoleSwipeError,
  jsonNoStore,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";
import { extractResumeSignalsFromPdf } from "@/lib/roleswipe/resume-parser";

function toHeaderFileName(raw: string): string {
  const sanitized = sanitizeFileName(raw, "resume.pdf");
  const asciiSafe = sanitized
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\;]/g, "_")
    .trim()
    .slice(0, 100);
  return asciiSafe || "resume.pdf";
}

export async function GET(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    const keys = await getCandidateStorageKeys(resolved.value.candidate.id);
    if (!keys?.resumeStorageKey) {
      return jsonNoStore({ error: "No resume PDF uploaded." }, 404);
    }

    const blob = await readPrivateBlob(keys.resumeStorageKey);
    if (!blob) {
      return jsonNoStore({ error: "Resume file not found." }, 404);
    }

    const url = new URL(request.url);
    const disposition =
      url.searchParams.get("download") === "1" ? "attachment" : "inline";
    const fileName = toHeaderFileName(keys.resumeFileName || "resume.pdf");

    return new Response(blob.stream, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleRoleSwipeError("GET /api/roleswipe/resume", error);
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
        { error: "Please select a PDF resume to upload." },
        400,
      );
    }

    if (file.size > MAX_RESUME_BYTES) {
      return jsonNoStore(
        { error: "Resume PDF must be 4 MB or smaller." },
        400,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateResumePdfUpload(file.name, file.type, bytes);
    const parsed = await extractResumeSignalsFromPdf(validated.bytes);

    const stored = await uploadPrivateBlob(
      "resumes",
      resolved.value.candidate.id,
      validated,
    );

    let result: Awaited<ReturnType<typeof saveCandidateResumeUpload>>;
    try {
      result = await saveCandidateResumeUpload(resolved.value.candidate.id, {
        storageKey: stored.storageKey,
        fileName: validated.fileName,
        mimeType: stored.contentType,
        sizeBytes: stored.sizeBytes,
        extractedText: parsed.text,
        suggestedDegree: parsed.suggestedDegree,
        suggestedGraduationYear: parsed.suggestedGraduationYear,
      });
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

    return jsonNoStore({
      candidate: result.candidate,
      parsed: {
        pageCount: parsed.pageCount,
        wordCount: parsed.wordCount,
        detectedSections: parsed.detectedSections,
        missingCoreSections: parsed.missingCoreSections,
        hasEmail: parsed.hasEmail,
        hasPhone: parsed.hasPhone,
        hasProfileLink: parsed.hasProfileLink,
        suggestedDegree: parsed.suggestedDegree,
        suggestedGraduationYear: parsed.suggestedGraduationYear,
      },
    });
  } catch (error) {
    return handleRoleSwipeError("POST /api/roleswipe/resume", error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved.response;
  }

  try {
    const url = new URL(request.url);
    const clearText = url.searchParams.get("clearText") === "true";
    const result = await clearCandidateResumeUpload(
      resolved.value.candidate.id,
      clearText,
    );
    if (result.previousStorageKey) {
      await deletePrivateBlob(result.previousStorageKey);
    }
    return jsonNoStore({ candidate: result.candidate });
  } catch (error) {
    return handleRoleSwipeError("DELETE /api/roleswipe/resume", error);
  }
}