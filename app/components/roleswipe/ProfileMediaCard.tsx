"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/app/components/Icon";
import type { CandidateProfileDTO } from "@/lib/roleswipe/types";
import { readApiError } from "./ui-helpers";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_RESUME_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

type ParsedResumeSummary = {
  pageCount: number;
  wordCount: number;
  detectedSections: string[];
  missingCoreSections: string[];
};

type ProfileMediaCardProps = {
  candidate: CandidateProfileDTO;
  onCandidateUpdated: (
    candidate: CandidateProfileDTO,
    refreshScores: boolean,
  ) => void | Promise<void>;
  onToast: (message: string, tone?: "success" | "error" | "info") => void;
  onGoToAts: () => void;
};

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (parts.length === 0) return "RS";
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUploadedDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function ProfileMediaCard({
  candidate,
  onCandidateUpdated,
  onToast,
  onGoToAts,
}: ProfileMediaCardProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const resumeInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [parsedSummary, setParsedSummary] =
    useState<ParsedResumeSummary | null>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const showAvatarImage =
    Boolean(candidate.avatarUrl) && failedAvatarUrl !== candidate.avatarUrl;

  const downloadUrl = candidate.resumeFileUrl
    ? `${candidate.resumeFileUrl}${candidate.resumeFileUrl.includes("?") ? "&" : "?"}download=1`
    : "";

  async function handleAvatarSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setMediaError(null);
    if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      setMediaError("Only JPEG, PNG, and WebP profile photos are allowed.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setMediaError("Profile photo must be 2 MB or smaller.");
      return;
    }

    setAvatarBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/roleswipe/avatar", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      if (!response.ok) {
        const message = await readApiError(
          response,
          "Could not upload profile photo.",
        );
        setMediaError(message);
        onToast(message, "error");
        return;
      }

      const data = (await response.json()) as {
        candidate: CandidateProfileDTO;
      };
      setFailedAvatarUrl(null);
      await onCandidateUpdated(data.candidate, false);
      onToast("Profile photo updated.", "success");
    } catch {
      setMediaError("Network error while uploading photo. Please try again.");
      onToast("Photo upload failed.", "error");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setMediaError(null);
    setAvatarBusy(true);
    try {
      const response = await fetch("/api/roleswipe/avatar", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const message = await readApiError(
          response,
          "Could not remove profile photo.",
        );
        setMediaError(message);
        onToast(message, "error");
        return;
      }

      const data = (await response.json()) as {
        candidate: CandidateProfileDTO;
      };
      setFailedAvatarUrl(null);
      await onCandidateUpdated(data.candidate, false);
      onToast("Profile photo removed.", "info");
    } catch {
      setMediaError("Network error while removing photo. Please try again.");
      onToast("Could not remove photo.", "error");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleResumeSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setMediaError(null);
    setParsedSummary(null);

    const lowerName = file.name.toLowerCase();
    const validType =
      file.type === "application/pdf" ||
      file.type === "application/x-pdf" ||
      (file.type === "" && lowerName.endsWith(".pdf"));

    if (!validType) {
      setMediaError("Only PDF resumes are supported.");
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setMediaError("Resume PDF must be 4 MB or smaller.");
      return;
    }

    setResumeBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/roleswipe/resume", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      if (!response.ok) {
        const message = await readApiError(
          response,
          "Could not upload and parse resume PDF.",
        );
        setMediaError(message);
        onToast(message, "error");
        return;
      }

      const data = (await response.json()) as {
        candidate: CandidateProfileDTO;
        parsed: ParsedResumeSummary;
      };
      setParsedSummary(data.parsed);
      await onCandidateUpdated(data.candidate, true);
      onToast("Resume PDF parsed — skills & match scores refreshed.", "success");
    } catch {
      setMediaError("Network error while uploading PDF. Please try again.");
      onToast("Resume upload failed.", "error");
    } finally {
      setResumeBusy(false);
    }
  }

  async function handleRemoveResume() {
    setMediaError(null);
    setParsedSummary(null);
    setResumeBusy(true);
    try {
      const response = await fetch("/api/roleswipe/resume", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const message = await readApiError(
          response,
          "Could not remove resume PDF.",
        );
        setMediaError(message);
        onToast(message, "error");
        return;
      }

      const data = (await response.json()) as {
        candidate: CandidateProfileDTO;
      };
      await onCandidateUpdated(data.candidate, false);
      onToast("Resume PDF removed (extracted text kept).", "info");
    } catch {
      setMediaError("Network error while removing PDF. Please try again.");
      onToast("Could not remove PDF.", "error");
    } finally {
      setResumeBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_12px_32px_rgb(91_72_61_/_5%)] sm:p-6">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        {/* Profile Photo */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#f1d5d1] bg-[#fff0ed]">
            {showAvatarImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={candidate.avatarUrl}
                alt={candidate.fullName || "Candidate avatar"}
                onError={() => setFailedAvatarUrl(candidate.avatarUrl)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-serif text-2xl text-[#c84e5d]">
                {getInitials(candidate.fullName)}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <h2 className="font-serif text-xl text-[#292725]">Profile Photo</h2>
            <p className="mt-0.5 text-xs text-[#7f7872]">
              JPEG, PNG, or WebP · Max 2 MB · Stored privately
            </p>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void handleAvatarSelect(event)}
              className="hidden"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#292725] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#3f3a36] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Icon name="upload" className="h-3.5 w-3.5" />
                <span>
                  {avatarBusy
                    ? "Uploading..."
                    : candidate.avatarUrl
                      ? "Change photo"
                      : "Upload photo"}
                </span>
              </button>
              {candidate.avatarUrl ? (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#f4cbd2] bg-[#fff4f6] px-3 py-2 text-xs font-semibold text-[#b43647] transition hover:bg-[#fdecef] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon name="trash" className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="hidden h-20 w-px bg-[#eee5df] lg:block" />

        {/* Resume PDF */}
        <div className="flex-1 lg:max-w-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#f1d5d1] bg-[#fff0ed] text-[#df6573]">
                <Icon name="file" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-serif text-xl text-[#292725]">Resume PDF</h2>
                {candidate.resumeFileName ? (
                  <p
                    className="mt-0.5 truncate text-xs font-semibold text-[#3f3935]"
                    title={candidate.resumeFileName}
                  >
                    {candidate.resumeFileName}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-[#7f7872]">
                    PDF only · Max 4 MB · Auto-extracts text &amp; skills
                  </p>
                )}
                {candidate.resumeFileName ? (
                  <p className="mt-0.5 text-[11px] text-[#7f7872]">
                    {[
                      formatFileSize(candidate.resumeSizeBytes),
                      formatUploadedDate(candidate.resumeUploadedAt),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <input
            ref={resumeInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(event) => void handleResumeSelect(event)}
            className="hidden"
          />

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={resumeBusy}
              onClick={() => resumeInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#df6573] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon name="upload" className="h-3.5 w-3.5" />
              <span>
                {resumeBusy
                  ? "Parsing PDF..."
                  : candidate.resumeFileName
                    ? "Replace PDF"
                    : "Upload PDF"}
              </span>
            </button>

            <button
              type="button"
              onClick={onGoToAts}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-2 text-xs font-semibold text-[#3f3935] transition hover:bg-[#f2ebe4]"
            >
              <Icon name="sparkles" className="h-3.5 w-3.5 text-[#df6573]" />
              <span>Check ATS Score</span>
            </button>

            {candidate.resumeFileUrl ? (
              <>
                <a
                  href={candidate.resumeFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-xl border border-[#e3d7ce] bg-white px-3 py-2 text-xs font-semibold text-[#3f3935] transition hover:bg-[#f6f1ec]"
                >
                  View
                </a>
                <a
                  href={downloadUrl}
                  className="inline-flex items-center rounded-xl border border-[#e3d7ce] bg-white px-3 py-2 text-xs font-semibold text-[#3f3935] transition hover:bg-[#f6f1ec]"
                >
                  Download
                </a>
                <button
                  type="button"
                  disabled={resumeBusy}
                  onClick={() => void handleRemoveResume()}
                  className="inline-flex cursor-pointer items-center rounded-xl border border-[#f4cbd2] bg-[#fff4f6] px-3 py-2 text-xs font-semibold text-[#b43647] transition hover:bg-[#fdecef] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Remove PDF
                </button>
              </>
            ) : null}
          </div>

          {candidate.resumeFileUrl ? (
            <p className="mt-2 text-[11px] text-[#8e867e]">
              Removing the PDF deletes the stored file; extracted text stays in
              your profile below until you edit it.
            </p>
          ) : null}
        </div>
      </div>

      {parsedSummary ? (
        <div className="mt-4 rounded-2xl border border-[#c8e7d6] bg-[#f3fbf6] px-4 py-3 text-xs text-[#267050]">
          <p className="font-semibold">
            Parsed {parsedSummary.pageCount}{" "}
            {parsedSummary.pageCount === 1 ? "page" : "pages"} ·{" "}
            {parsedSummary.wordCount} words ·{" "}
            {parsedSummary.detectedSections.length} sections detected
          </p>
          {parsedSummary.missingCoreSections.length > 0 ? (
            <p className="mt-1 text-[11px]">
              Missing core sections:{" "}
              {parsedSummary.missingCoreSections.join(", ")}. Run an ATS scan
              for detailed suggestions.
            </p>
          ) : (
            <p className="mt-1 text-[11px]">
              All core resume sections were detected. Run an ATS scan to check
              keyword alignment against target jobs.
            </p>
          )}
        </div>
      ) : null}

      {mediaError ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-[#f4cbd2] bg-[#fff4f6] px-4 py-2.5 text-xs font-semibold text-[#b43647]"
        >
          {mediaError}
        </div>
      ) : null}
    </section>
  );
}