"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Icon } from "@/app/components/Icon";
import type {
  CandidateProfileDTO,
  JobCardDTO,
  ResumeScanDTO,
  SavedJobDTO,
} from "@/lib/roleswipe/types";
import { getScoreTone, readApiError } from "./ui-helpers";

type AtsScanStats = {
  wordCount: number;
  pageCount: number;
  bulletCount: number;
  quantifiedBulletCount: number;
  actionVerbCount: number;
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
};

type AtsCheckerViewProps = {
  candidate: CandidateProfileDTO;
  jobs: JobCardDTO[];
  savedJobs: SavedJobDTO[];
  onGoToProfile: () => void;
  onToast: (message: string, tone?: "success" | "error" | "info") => void;
};

function formatSectionLabel(section: string): string {
  if (!section) return "";
  return section[0].toUpperCase() + section.slice(1);
}

function formatScanTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SubScoreBar({
  label,
  weight,
  score,
}: {
  label: string;
  weight: string;
  score: number;
}) {
  const tone = getScoreTone(score);
  return (
    <div className="rounded-2xl border border-[#eee5df] bg-[#fbf9f6] p-3.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#3f3935]">
          {label}{" "}
          <span className="font-normal text-[#8e867e]">({weight})</span>
        </span>
        <span className="font-bold text-[#292725]">{score}/100</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#eae1d9]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${tone.barClass}`}
          style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
        />
      </div>
    </div>
  );
}

export function AtsCheckerView({
  candidate,
  jobs,
  savedJobs,
  onGoToProfile,
  onToast,
}: AtsCheckerViewProps) {
  const [selectedJobId, setSelectedJobId] = useState("");
  const [targetRole, setTargetRole] = useState(
    candidate.targetRoles[0] ?? "Full Stack Developer",
  );
  const [jobDescription, setJobDescription] = useState("");
  const [pageCount, setPageCount] = useState(1);
  const [useCustomText, setUseCustomText] = useState(false);
  const [customResumeText, setCustomResumeText] = useState(
    candidate.resumeText,
  );

  const [scanning, setScanning] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [scans, setScans] = useState<ResumeScanDTO[]>([]);
  const [activeScan, setActiveScan] = useState<ResumeScanDTO | null>(null);
  const [activeStats, setActiveStats] = useState<AtsScanStats | null>(null);

  const jobOptions = useMemo(() => {
    const byId = new Map<string, { id: string; label: string }>();
    for (const saved of savedJobs) {
      byId.set(saved.job.id, {
        id: saved.job.id,
        label: `[Saved] ${saved.job.title} — ${saved.job.company}`,
      });
    }
    for (const job of jobs) {
      if (!byId.has(job.id)) {
        byId.set(job.id, {
          id: job.id,
          label: `${job.title} — ${job.company}`,
        });
      }
    }
    return Array.from(byId.values());
  }, [jobs, savedJobs]);

  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      try {
        const response = await fetch("/api/roleswipe/ats?limit=10", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(
            await readApiError(response, "Could not load ATS scan history."),
          );
        }
        const data = (await response.json()) as { scans: ResumeScanDTO[] };
        if (cancelled) return;
        setScans(data.scans);
        if (data.scans.length > 0) {
          setActiveScan((prev) => prev ?? data.scans[0]);
        }
      } catch (error) {
        if (!cancelled) {
          onToast(
            error instanceof Error
              ? error.message
              : "Could not load scan history.",
            "error",
          );
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [onToast]);

  const effectiveResumeLength = useCustomText
    ? customResumeText.trim().length
    : candidate.resumeText.trim().length;

  async function handleRunScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (effectiveResumeLength < 20) {
      setFormError(
        "Upload a resume PDF in Profile or paste at least 20 characters of resume text below.",
      );
      return;
    }

    setScanning(true);
    try {
      const payload: {
        jobId?: string;
        targetRole?: string;
        jobDescription?: string;
        resumeText?: string;
        pageCount: number;
      } = {
        pageCount,
      };

      if (selectedJobId) {
        payload.jobId = selectedJobId;
      } else {
        if (targetRole.trim()) payload.targetRole = targetRole.trim();
        if (jobDescription.trim()) payload.jobDescription = jobDescription.trim();
      }

      if (useCustomText) {
        payload.resumeText = customResumeText.trim();
      }

      const response = await fetch("/api/roleswipe/ats", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const message = await readApiError(
          response,
          "Could not run ATS scan.",
        );
        setFormError(message);
        onToast(message, "error");
        return;
      }

      const data = (await response.json()) as {
        scan: ResumeScanDTO;
        stats: AtsScanStats;
      };
      setActiveScan(data.scan);
      setActiveStats(data.stats);
      setScans((prev) => [
        data.scan,
        ...prev.filter((item) => item.id !== data.scan.id),
      ]);
      onToast(
        `ATS Score: ${data.scan.overallScore}/100 — scan saved.`,
        data.scan.overallScore >= 75 ? "success" : "info",
      );
    } catch {
      setFormError("Network error while running ATS scan. Please try again.");
      onToast("ATS scan failed.", "error");
    } finally {
      setScanning(false);
    }
  }

  const scoreTone = activeScan ? getScoreTone(activeScan.overallScore) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#a59b93] uppercase">
            Resume Intelligence
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725]">
            ATS Score Checker
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#726a63]">
            Score your resume against any saved RoleSwipe job, a pasted job
            description, or role skill presets. Every scan is saved so you can
            track improvements.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToProfile}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#e3d7ce] bg-white px-4 py-2 text-xs font-semibold text-[#3f3935] transition hover:bg-[#f6f1ec]"
        >
          <Icon name="file" className="h-4 w-4 text-[#df6573]" />
          <span>
            {candidate.resumeFileName ? "Manage Resume PDF" : "Upload Resume PDF"}
          </span>
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Scan Form */}
        <form
          onSubmit={(event) => void handleRunScan(event)}
          className="space-y-4 rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_12px_32px_rgb(91_72_61_/_5%)] lg:col-span-5"
        >
          <div className="rounded-2xl border border-[#efe5df] bg-[#fbf9f6] p-3.5 text-xs">
            <p className="font-semibold text-[#3f3935]">Active Resume Source</p>
            {candidate.resumeFileName ? (
              <p className="mt-1 text-[#267050]">
                Using PDF: <strong>{candidate.resumeFileName}</strong> (
                {candidate.resumeText.trim().length} chars extracted)
              </p>
            ) : candidate.resumeText.trim().length >= 20 ? (
              <p className="mt-1 text-[#6f665f]">
                Using profile resume text ({candidate.resumeText.trim().length}{" "}
                chars).
              </p>
            ) : (
              <p className="mt-1 text-[#b43647]">
                No resume text found yet — upload a PDF in Profile or toggle
                custom text below.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="ats-job-select"
              className="block text-xs font-semibold text-[#3f3935]"
            >
              Scan against a saved or feed job (optional)
            </label>
            <select
              id="ats-job-select"
              value={selectedJobId}
              onChange={(event) => setSelectedJobId(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-2.5 text-xs text-[#292725] outline-none focus:border-[#df6573]"
            >
              <option value="">Custom job description / role preset</option>
              {jobOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {!selectedJobId ? (
            <>
              <div>
                <label
                  htmlFor="ats-target-role"
                  className="block text-xs font-semibold text-[#3f3935]"
                >
                  Target Role
                </label>
                <input
                  id="ats-target-role"
                  type="text"
                  value={targetRole}
                  maxLength={80}
                  onChange={(event) => setTargetRole(event.target.value)}
                  placeholder="e.g., Full Stack Developer"
                  className="mt-1.5 w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-2.5 text-xs text-[#292725] outline-none focus:border-[#df6573]"
                />
              </div>

              <div>
                <label
                  htmlFor="ats-jd-text"
                  className="block text-xs font-semibold text-[#3f3935]"
                >
                  Paste Job Description (optional)
                </label>
                <textarea
                  id="ats-jd-text"
                  rows={5}
                  value={jobDescription}
                  maxLength={12000}
                  onChange={(event) => setJobDescription(event.target.value)}
                  placeholder="Paste the JD here for exact keyword matching. Leave blank to score against standard role skills."
                  className="mt-1.5 w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-2.5 text-xs leading-relaxed text-[#292725] outline-none focus:border-[#df6573]"
                />
              </div>
            </>
          ) : (
            <p className="rounded-xl border border-[#d3e3f4] bg-[#eef5fc] px-3 py-2 text-[11px] text-[#2f6497]">
              Uses the selected job&apos;s full description and required skills
              automatically.
            </p>
          )}

          <div className="flex items-center justify-between gap-4">
            <label
              htmlFor="ats-page-count"
              className="text-xs font-semibold text-[#3f3935]"
            >
              Resume page count
            </label>
            <input
              id="ats-page-count"
              type="number"
              min={1}
              max={20}
              value={pageCount}
              onChange={(event) =>
                setPageCount(
                  Math.max(1, Math.min(20, Number(event.target.value) || 1)),
                )
              }
              className="w-20 rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-1.5 text-center text-xs font-semibold text-[#292725] outline-none focus:border-[#df6573]"
            />
          </div>

          <div className="border-t border-[#f1ebe5] pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#6f665f]">
              <input
                type="checkbox"
                checked={useCustomText}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setUseCustomText(checked);
                  if (checked && !customResumeText.trim()) {
                    setCustomResumeText(candidate.resumeText);
                  }
                }}
                className="accent-[#df6573]"
              />
              <span>Test edited resume text (without overwriting profile)</span>
            </label>

            {useCustomText ? (
              <textarea
                rows={5}
                value={customResumeText}
                maxLength={12000}
                onChange={(event) => setCustomResumeText(event.target.value)}
                placeholder="Paste a draft resume text to compare scores..."
                className="mt-2.5 w-full rounded-xl border border-[#e3d7ce] bg-[#fbf9f6] px-3 py-2.5 text-xs leading-relaxed text-[#292725] outline-none focus:border-[#df6573]"
              />
            ) : null}
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#f4cbd2] bg-[#fff4f6] px-3 py-2 text-xs font-semibold text-[#b43647]"
            >
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={scanning}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#df6573] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name="sparkles" className="h-4 w-4" />
            <span>{scanning ? "Scoring resume..." : "Run ATS Scan"}</span>
          </button>
        </form>

        {/* Right: Results */}
        <div className="space-y-5 lg:col-span-7">
          {activeScan && scoreTone ? (
            <div className="space-y-5 rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_12px_32px_rgb(91_72_61_/_5%)] sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${scoreTone.pillClass}`}
                  >
                    {scoreTone.label}
                  </span>
                  <h2 className="mt-2 font-serif text-2xl text-[#292725]">
                    {activeScan.jobTitle
                      ? `${activeScan.jobTitle} · ${activeScan.jobCompany ?? ""}`
                      : activeScan.targetRole || "General Resume Scan"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#7f7872]">
                    {formatScanTime(activeScan.createdAt)} · Engine{" "}
                    {activeScan.engineVersion}
                  </p>
                </div>

                <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border-4 border-[#f5dbd6] bg-[#fff0ed]">
                  <span className="font-serif text-3xl leading-none font-bold text-[#c84e5d]">
                    {activeScan.overallScore}
                  </span>
                  <span className="mt-0.5 text-[10px] font-semibold tracking-wider text-[#8e867e] uppercase">
                    / 100
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <SubScoreBar
                  label="Keywords"
                  weight="40%"
                  score={activeScan.keywordScore}
                />
                <SubScoreBar
                  label="Structure"
                  weight="25%"
                  score={activeScan.structureScore}
                />
                <SubScoreBar
                  label="Impact"
                  weight="20%"
                  score={activeScan.impactScore}
                />
                <SubScoreBar
                  label="Readability"
                  weight="15%"
                  score={activeScan.readabilityScore}
                />
              </div>

              {activeStats ? (
                <div className="flex flex-wrap gap-2 text-[11px] text-[#6f665f]">
                  <span className="rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2.5 py-1">
                    {activeStats.wordCount} words
                  </span>
                  <span className="rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2.5 py-1">
                    {activeStats.pageCount}{" "}
                    {activeStats.pageCount === 1 ? "page" : "pages"}
                  </span>
                  <span className="rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2.5 py-1">
                    {activeStats.quantifiedBulletCount} quantified bullets
                  </span>
                  <span className="rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2.5 py-1">
                    {activeStats.actionVerbCount} action verbs
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-1 ${
                      activeStats.hasEmail && activeStats.hasPhone
                        ? "border-[#c8e7d6] bg-[#f3fbf6] text-[#267050]"
                        : "border-[#f0ddb5] bg-[#fffaf0] text-[#9c6314]"
                    }`}
                  >
                    {activeStats.hasEmail && activeStats.hasPhone
                      ? "Email + Phone found"
                      : "Missing email or phone"}
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-1 ${
                      activeStats.hasProfileLink
                        ? "border-[#c8e7d6] bg-[#f3fbf6] text-[#267050]"
                        : "border-[#f0ddb5] bg-[#fffaf0] text-[#9c6314]"
                    }`}
                  >
                    {activeStats.hasProfileLink
                      ? "Profile link found"
                      : "No GitHub/LinkedIn link"}
                  </span>
                </div>
              ) : null}

              {/* Keywords */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#267050]">
                    Matched Keywords ({activeScan.matchedKeywords.length})
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeScan.matchedKeywords.length > 0 ? (
                      activeScan.matchedKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#c8e7d6] bg-[#eaf7f0] px-2.5 py-1 text-[11px] font-medium text-[#267050]"
                        >
                          {kw}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#8e867e]">
                        None matched yet.
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#b43647]">
                    Missing Keywords ({activeScan.missingKeywords.length})
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeScan.missingKeywords.length > 0 ? (
                      activeScan.missingKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#f4cbd2] bg-[#fff4f6] px-2.5 py-1 text-[11px] font-medium text-[#b43647]"
                        >
                          {kw}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#267050]">
                        No major keyword gaps found.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Sections */}
              <div className="grid gap-4 border-t border-[#f1ebe5] pt-4 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#3f3935]">
                    Detected Sections
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeScan.detectedSections.length > 0 ? (
                      activeScan.detectedSections.map((sec) => (
                        <span
                          key={sec}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2 py-1 text-[11px] text-[#3f3935]"
                        >
                          <Icon
                            name="check"
                            className="h-3 w-3 text-[#267050]"
                          />
                          {formatSectionLabel(sec)}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#8e867e]">None found</span>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#3f3935]">
                    Missing Core Sections
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeScan.missingSections.length > 0 ? (
                      activeScan.missingSections.map((sec) => (
                        <span
                          key={sec}
                          className="rounded-lg border border-[#f0ddb5] bg-[#fffaf0] px-2 py-1 text-[11px] text-[#9c6314]"
                        >
                          {formatSectionLabel(sec)}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs font-medium text-[#267050]">
                        All 5 core sections detected.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Suggestions */}
              {activeScan.suggestions.length > 0 ? (
                <div className="rounded-2xl border border-[#f1ebe5] bg-[#fbf9f6] p-4">
                  <h3 className="text-xs font-semibold text-[#292725]">
                    Actionable Suggestions
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#5c554f]">
                    {activeScan.suggestions.map((tip, index) => (
                      <li key={index} className="flex gap-2">
                        <span className="mt-0.5 font-bold text-[#df6573]">
                          •
                        </span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#dfd3c8] bg-white/70 p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f1d5d1] bg-[#fff0ed] text-[#df6573]">
                <Icon name="file" className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-serif text-xl text-[#292725]">
                Run your first ATS scan
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[#7f7872]">
                Choose a job on the left or paste a job description to see
                keyword gaps, structure checks, and practical bullet-point fixes.
              </p>
            </div>
          )}

          {/* Recent Scans */}
          <div className="rounded-3xl border border-[#eee5df] bg-white p-5 shadow-[0_12px_32px_rgb(91_72_61_/_4%)]">
            <h3 className="font-serif text-lg text-[#292725]">Recent Scans</h3>
            {historyLoading ? (
              <p className="mt-2 text-xs text-[#8e867e]">
                Loading scan history...
              </p>
            ) : scans.length === 0 ? (
              <p className="mt-2 text-xs text-[#8e867e]">
                No scans saved yet. Your completed scans will appear here.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {scans.map((scan) => {
                  const selected = activeScan?.id === scan.id;
                  const tone = getScoreTone(scan.overallScore);
                  return (
                    <button
                      key={scan.id}
                      type="button"
                      onClick={() => {
                        setActiveScan(scan);
                        setActiveStats(null);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                        selected
                          ? "border-[#f1d5d1] bg-[#fff0ed]"
                          : "border-[#eee5df] bg-[#fbf9f6] hover:bg-[#f4eee8]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#292725]">
                          {scan.jobTitle
                            ? `${scan.jobTitle} — ${scan.jobCompany ?? ""}`
                            : scan.targetRole || "General Resume Scan"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7f7872]">
                          {formatScanTime(scan.createdAt)} ·{" "}
                          {scan.matchedKeywords.length} matched,{" "}
                          {scan.missingKeywords.length} missing
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold ${tone.pillClass}`}
                      >
                        {scan.overallScore}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}