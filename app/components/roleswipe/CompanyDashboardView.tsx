"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { SAVED_STATUS_META, WORK_MODE_LABELS, getScoreTone } from "./ui-helpers";
import type { SavedJobStatus, WorkMode } from "@/lib/roleswipe/types";

type ApplicantDTO = {
  savedJobId: string;
  candidateId: string;
  fullName: string;
  degree: string;
  graduationYear: number | null;
  skills: string[];
  resumeFileName: string;
  resumeFileUrl: string;
  status: SavedJobStatus;
  appliedAt: string | null;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
};

type CompanyJobDTO = {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: WorkMode;
  salaryText: string;
  isActive: boolean;
  source: string;
  createdAt: string;
  applicantCount: number;
  applicants: ApplicantDTO[];
};

type CompanyDashboardViewProps = {
  onOpenPasteJd?: () => void;
};

export function CompanyDashboardView({ onOpenPasteJd }: CompanyDashboardViewProps) {
  const [jobs, setJobs] = useState<CompanyJobDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);

  async function loadJobs() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/roleswipe/company/jobs", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load posted jobs.");
      }
      setJobs(data.jobs ?? []);
      if (data.jobs?.length && !expandedJobId) {
        setExpandedJobId(data.jobs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleToggleActive(job: CompanyJobDTO) {
    setBusyJobId(job.id);
    setError(null);
    try {
      const res = await fetch("/api/roleswipe/company/jobs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id, isActive: !job.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update job.");
      setJobs((prev) =>
        prev.map((item) =>
          item.id === job.id ? { ...item, isActive: !item.isActive } : item,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update job.");
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleDelete(jobId: string) {
    setBusyJobId(jobId);
    setError(null);
    try {
      const res = await fetch(
        `/api/roleswipe/company/jobs?jobId=${encodeURIComponent(jobId)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete job.");
      setJobs((prev) => prev.filter((item) => item.id !== jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete job.");
    } finally {
      setBusyJobId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
            Company Workspace
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725] sm:text-4xl">
            Posted jobs &amp; applicants
          </h1>
          <p className="mt-1 text-sm text-[#7f7872]">
            Manage job status and review saved/applied candidates sorted by ATS match score.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void loadJobs()}
            className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-white px-3.5 py-2 text-xs font-semibold text-[#5e554f] hover:border-[#df6573] hover:text-[#c84e5d]"
          >
            Refresh
          </button>
          {onOpenPasteJd ? (
            <button
              type="button"
              onClick={onOpenPasteJd}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#292725] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#3f3a36]"
            >
              <Icon name="sparkles" className="h-3.5 w-3.5" />
              <span>Post new JD</span>
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-[#f0cfd3] bg-[#fdf3f4] px-4 py-3 text-xs font-medium text-[#b43c4a]">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          <div className="h-36 animate-pulse rounded-2xl border border-[#eee5df] bg-white" />
          <div className="h-36 animate-pulse rounded-2xl border border-[#eee5df] bg-white" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#dfd4cc] bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff0ed] text-[#c84e5d]">
            <Icon name="sparkles" className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-2xl text-[#292725]">
            No posted jobs yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#7f7872]">
            Use Paste JD to publish your first role and start tracking candidate matches.
          </p>
          {onOpenPasteJd ? (
            <button
              type="button"
              onClick={onOpenPasteJd}
              className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#df6573] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c84e5d]"
            >
              <span>Paste a JD</span>
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => {
            const isExpanded = expandedJobId === job.id;
            const isBusy = busyJobId === job.id;

            return (
              <section
                key={job.id}
                className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-[0_10px_28px_rgb(91_72_61_/_4%)]"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          job.isActive
                            ? "border-[#c8e7d6] bg-[#eaf7f0] text-[#267050]"
                            : "border-[#e7ddd6] bg-[#f7f3ef] text-[#7f7872]"
                        }`}
                      >
                        {job.isActive ? "Active" : "Paused"}
                      </span>
                      <span className="rounded-full border border-[#eee5df] bg-[#fbf9f6] px-2.5 py-0.5 text-[11px] font-semibold text-[#645b54]">
                        {job.applicantCount}{" "}
                        {job.applicantCount === 1 ? "applicant" : "applicants"}
                      </span>
                    </div>
                    <h2 className="mt-2 font-serif text-xl text-[#292725] sm:text-2xl">
                      {job.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#7f7872]">
                      {job.company} · {job.location} · {WORK_MODE_LABELS[job.workMode]} ·{" "}
                      {job.salaryText}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedJobId((prev) => (prev === job.id ? null : job.id))
                      }
                      className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-3 py-2 text-xs font-semibold text-[#3f3935] hover:border-[#df6573] hover:text-[#c84e5d]"
                    >
                      {isExpanded ? "Hide applicants" : "View applicants"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(job)}
                      className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-white px-3 py-2 text-xs font-semibold text-[#5e554f] hover:border-[#267050] hover:text-[#267050] disabled:opacity-50"
                    >
                      {job.isActive ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(job.id)}
                      className="cursor-pointer rounded-xl border border-[#f0cfd3] bg-[#fdf3f4] px-3 py-2 text-xs font-semibold text-[#b43c4a] hover:bg-[#fae4e7] disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {isExpanded ? (
                  <div className="mt-4 border-t border-[#f2eae4] pt-4">
                    {job.applicants.length === 0 ? (
                      <p className="text-xs text-[#8a827b]">
                        No candidates have saved or applied to this role yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {job.applicants.map((applicant) => {
                          const tone = getScoreTone(applicant.matchScore);
                          const statusMeta = SAVED_STATUS_META[applicant.status];
                          return (
                            <div
                              key={applicant.savedJobId}
                              className="flex flex-col gap-3 rounded-xl border border-[#f0e9e3] bg-[#fbf9f6] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-[#292725]">
                                    {applicant.fullName}
                                  </p>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${tone.pillClass}`}
                                  >
                                    {applicant.matchScore}% match
                                  </span>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-[#7f7872]">
                                  {applicant.degree || "Degree not set"}
                                  {applicant.graduationYear
                                    ? ` · Batch ${applicant.graduationYear}`
                                    : ""}
                                </p>
                                {applicant.skills.length > 0 ? (
                                  <p className="mt-1 truncate text-[11px] text-[#645b54]">
                                    Skills: {applicant.skills.slice(0, 6).join(", ")}
                                  </p>
                                ) : null}
                              </div>

                              {applicant.resumeFileUrl ? (
                                <a
                                  href={applicant.resumeFileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2f6497] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#244e77]"
                                >
                                  <span>View Resume</span>
                                  <Icon name="arrow" className="h-3.5 w-3.5" />
                                </a>
                              ) : (
                                <span className="shrink-0 text-[11px] text-[#9c948d]">
                                  No resume uploaded
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}