"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "@/app/components/Icon";
import type {
  JobCardDTO,
  JobSwipeAction,
  WorkMode,
} from "@/lib/roleswipe/types";
import {
  FRESHER_VERDICT_META,
  WORK_MODE_LABELS,
  formatBatchLabel,
  getScoreTone,
} from "./ui-helpers";

export type WorkModeFilter = "ALL" | WorkMode;

type DiscoverViewProps = {
  jobs: JobCardDTO[];
  loading: boolean;
  busy: boolean;
  canUndo: boolean;
  shortcutsEnabled?: boolean;
  workMode: WorkModeFilter;
  fresherOnly: boolean;
  search: string;
  onWorkModeChange: (value: WorkModeFilter) => void;
  onFresherOnlyChange: (value: boolean) => void;
  onSearchChange: (value: string) => void;
  onSwipe: (jobId: string, action: JobSwipeAction, skipReason?: string) => void;
  onUndo: () => void;
  onReset: () => void;
  onOpenPasteJd?: () => void;
};

const WORK_MODE_OPTIONS: Array<{ value: WorkModeFilter; label: string }> = [
  { value: "ALL", label: "All modes" },
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "ONSITE", label: "On-site" },
];

const SKIP_REASONS = ["2+ yrs exp", "Low pay", "Skill gap", "Location"];
const SWIPE_THRESHOLD_PX = 96;

function safeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

export function DiscoverView({
  jobs,
  loading,
  busy,
  canUndo,
  shortcutsEnabled = true,
  workMode,
  fresherOnly,
  search,
  onWorkModeChange,
  onFresherOnlyChange,
  onSearchChange,
  onSwipe,
  onUndo,
  onReset,
  onOpenPasteJd,
}: DiscoverViewProps) {
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  const activePointerId = useRef<number | null>(null);
  const dragStartX = useRef(0);

  const currentJob = jobs[0] ?? null;
  const nextJob = jobs[1] ?? null;
  const hasFilters = workMode !== "ALL" || fresherOnly || search.trim().length > 0;
  const showFullJd = currentJob !== null && expandedJobId === currentJob.id;
  const copiedPitch = currentJob !== null && copiedJobId === currentJob.id;

  useEffect(() => {
    if (!shortcutsEnabled || loading) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      // Undo: Z or Ctrl+Z / Cmd+Z
      if (key === "z" && !event.altKey) {
        if (canUndo && !busy) {
          event.preventDefault();
          onUndo();
        }
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey || !currentJob || busy) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onSwipe(currentJob.id, "SKIP");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onSwipe(currentJob.id, "SAVE");
      } else if (event.code === "Space") {
        event.preventDefault();
        setExpandedJobId((prev) =>
          prev === currentJob.id ? null : currentJob.id,
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, canUndo, currentJob, loading, onSwipe, onUndo, shortcutsEnabled]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!currentJob || busy) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select")) {
      return;
    }

    activePointerId.current = event.pointerId;
    dragStartX.current = event.clientX;
    setIsDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback if pointer capture is unavailable.
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (activePointerId.current !== event.pointerId) return;
    setDragX(event.clientX - dragStartX.current);
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    if (activePointerId.current !== event.pointerId) return;
    const delta = event.clientX - dragStartX.current;

    activePointerId.current = null;
    setIsDragging(false);
    setDragX(0);

    if (cancelled || !currentJob || busy) return;

    if (delta >= SWIPE_THRESHOLD_PX) {
      onSwipe(currentJob.id, "SAVE");
    } else if (delta <= -SWIPE_THRESHOLD_PX) {
      onSwipe(currentJob.id, "SKIP");
    }
  }

  async function handleCopyPitch(job: JobCardDTO) {
    try {
      await navigator.clipboard.writeText(job.insight.outreachPitch);
      setCopiedJobId(job.id);
      window.setTimeout(() => {
        setCopiedJobId((prev) => (prev === job.id ? null : prev));
      }, 1800);
    } catch {
      setCopiedJobId(null);
    }
  }

  function handleClearFilters() {
    onWorkModeChange("ALL");
    onFresherOnlyChange(false);
    onSearchChange("");
  }

  const cardRotation = Math.max(-10, Math.min(10, dragX / 22));
  const dragSaveVisible = dragX > 42;
  const dragSkipVisible = dragX < -42;

  return (
    <div className="min-w-0 space-y-5 overflow-x-clip">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#b47b76] uppercase">
            Discover Roles
          </p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#292725] sm:text-4xl">
            Swipe fresher-ready openings
          </h1>
          <p className="mt-1 text-sm text-[#7f7872]">
            Drag cards or use arrow keys. Left skips, right saves to your tracker.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <div className="rounded-xl border border-[#eee5df] bg-white px-3.5 py-2 text-right shadow-[0_6px_18px_rgb(91_72_61_/_4%)]">
            <p className="font-serif text-xl leading-none text-[#292725]">
              {loading ? "…" : jobs.length}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-[#8d857e] uppercase">
              in queue
            </p>
          </div>
          {onOpenPasteJd ? (
            <button
              type="button"
              onClick={onOpenPasteJd}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#292725] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#3f3a36]"
            >
              <Icon name="sparkles" className="h-3.5 w-3.5" />
              <span>Paste JD</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#eee5df] bg-white p-3.5 shadow-[0_6px_20px_rgb(91_72_61_/_3%)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {WORK_MODE_OPTIONS.map((option) => {
            const active = workMode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onWorkModeChange(option.value)}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-[#df6573] bg-[#fff0ed] text-[#c84e5d]"
                    : "border-[#e9e0d9] bg-[#fbf9f6] text-[#6a625c] hover:border-[#dccbc4]"
                }`}
              >
                {option.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onFresherOnlyChange(!fresherOnly)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              fresherOnly
                ? "border-[#4f9d79] bg-[#eaf7f0] text-[#267050]"
                : "border-[#e9e0d9] bg-[#fbf9f6] text-[#6a625c] hover:border-[#c8e7d6]"
            }`}
          >
            {fresherOnly ? <Icon name="check" className="h-3.5 w-3.5" /> : null}
            <span>Fresher-only</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 lg:w-64">
            <input
              type="text"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search title, company, city..."
              aria-label="Search roles"
              className="w-full rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] py-2 pr-8 pl-3 text-xs text-[#292725] placeholder:text-[#9c948d] focus:border-[#df6573] focus:bg-white focus:outline-none"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-[#8d857e] hover:bg-[#eee7e1] hover:text-[#292725]"
              >
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          {hasFilters ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="cursor-pointer whitespace-nowrap rounded-xl border border-[#e7ddd6] bg-white px-3 py-2 text-xs font-semibold text-[#706760] hover:border-[#df6573] hover:text-[#c84e5d]"
            >
              Reset
            </button>
          ) : null}
        </div>
      </div>

      {/* Main content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-[460px] animate-pulse rounded-3xl border border-[#eee5df] bg-white lg:col-span-7" />
          <div className="h-[460px] animate-pulse rounded-3xl border border-[#eee5df] bg-white lg:col-span-5" />
        </div>
      ) : !currentJob ? (
        <div className="rounded-3xl border border-dashed border-[#dfd4cc] bg-white p-10 text-center shadow-[0_12px_30px_rgb(91_72_61_/_4%)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff0ed] text-[#c84e5d]">
            <Icon name="sparkles" className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-2xl text-[#292725]">
            {hasFilters ? "No roles match these filters" : "You have reviewed every role"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#7f7872]">
            {hasFilters
              ? "Try relaxing your work mode, Fresher-only toggle, or search text."
              : "Paste a live job description to score it instantly, or reset your swipe history to browse again."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {hasFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="cursor-pointer rounded-xl bg-[#df6573] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c84e5d]"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onReset}
                className="cursor-pointer rounded-xl bg-[#df6573] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c84e5d] disabled:opacity-60"
              >
                Reset demo swipes
              </button>
            )}
            {onOpenPasteJd ? (
              <button
                type="button"
                onClick={onOpenPasteJd}
                className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-white px-4 py-2.5 text-sm font-semibold text-[#3f3935] hover:border-[#df6573] hover:text-[#c84e5d]"
              >
                Paste a JD
              </button>
            ) : null}
            {canUndo ? (
              <button
                type="button"
                disabled={busy}
                onClick={onUndo}
                className="cursor-pointer rounded-xl border border-[#e7ddd6] bg-[#fbf9f6] px-4 py-2.5 text-sm font-semibold text-[#5b534d] hover:bg-[#f2ece7] disabled:opacity-60"
              >
                Undo last swipe
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Card Deck + Controls */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="relative min-w-0 pb-2">
              {nextJob ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 top-3 bottom-[-10px] rounded-3xl border border-[#ebe2dc] bg-[#f7f3ef] opacity-85"
                />
              ) : null}

              {(() => {
                const scoreTone = getScoreTone(currentJob.insight.matchScore);
                const verdictMeta =
                  FRESHER_VERDICT_META[currentJob.insight.fresherVerdict];
                const applyHref = safeExternalUrl(currentJob.applyUrl);

                return (
                  <div
                    role="region"
                    aria-label={`${currentJob.title} at ${currentJob.company}`}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={(event) => finishDrag(event, false)}
                    onPointerCancel={(event) => finishDrag(event, true)}
                    style={{
                      transform: `translate3d(${dragX}px, 0, 0) rotate(${cardRotation}deg)`,
                      transition: isDragging
                        ? "none"
                        : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                      touchAction: "pan-y",
                    }}
                    className="relative select-none rounded-3xl border border-[#ece2db] bg-white p-5 shadow-[0_20px_50px_rgb(79_58_46_/_10%)] sm:p-6"
                  >
                    {/* Drag overlays */}
                    {dragSaveVisible ? (
                      <div className="pointer-events-none absolute top-5 right-5 z-10 rounded-xl border-2 border-[#267050] bg-[#eaf7f0]/95 px-3 py-1 text-xs font-bold tracking-widest text-[#267050] uppercase">
                        SAVE
                      </div>
                    ) : null}
                    {dragSkipVisible ? (
                      <div className="pointer-events-none absolute top-5 left-5 z-10 rounded-xl border-2 border-[#b43647] bg-[#fdecef]/95 px-3 py-1 text-xs font-bold tracking-widest text-[#b43647] uppercase">
                        SKIP
                      </div>
                    ) : null}

                    {/* Top badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${scoreTone.pillClass}`}
                        >
                          {currentJob.insight.matchScore}% match
                        </span>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${verdictMeta.badgeClass}`}
                        >
                          {verdictMeta.label}
                        </span>
                        {currentJob.source === "USER_PASTED" ? (
                          <span className="rounded-full border border-[#dfd8f3] bg-[#f4f1fc] px-2.5 py-1 text-[11px] font-semibold text-[#5a469b]">
                            Pasted JD
                          </span>
                        ) : currentJob.source === "ATS_SYNC" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#cfe7db] bg-[#eef8f3] px-2.5 py-1 text-[11px] font-semibold text-[#267050]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#267050]" />
                            Live
                          </span>
                        ) : null}
                      </div>

                      <span className="text-[11px] font-semibold text-[#9a9189]">
                        {WORK_MODE_LABELS[currentJob.workMode]}
                      </span>
                    </div>

                    {/* Title & company */}
                    <div className="mt-4">
                      <h2 className="font-serif text-2xl leading-tight tracking-tight text-[#292725] sm:text-3xl">
                        {currentJob.title}
                      </h2>
                      <p className="mt-1 text-sm font-semibold text-[#59504a]">
                        {currentJob.company}
                      </p>
                      {currentJob.companyTagline ? (
                        <p className="mt-0.5 text-xs text-[#8b837c]">
                          {currentJob.companyTagline}
                        </p>
                      ) : null}
                    </div>

                    {/* Key metadata */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-[#f2eae4] bg-[#fbf9f6] p-3 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] font-semibold tracking-wider text-[#9a9189] uppercase">
                          Location
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 font-medium text-[#3b3531]">
                          <Icon name="map" className="h-3.5 w-3.5 shrink-0 text-[#b47b76]" />
                          <span className="truncate">{currentJob.location}</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold tracking-wider text-[#9a9189] uppercase">
                          Compensation
                        </p>
                        <p className="mt-0.5 font-semibold text-[#292725]">
                          {currentJob.salaryText}
                        </p>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <p className="text-[10px] font-semibold tracking-wider text-[#9a9189] uppercase">
                          Experience
                        </p>
                        <p className="mt-0.5 font-medium text-[#3b3531]">
                          {currentJob.experienceLabel}
                        </p>
                      </div>
                    </div>

                    {/* Skills */}
                    <div className="mt-4">
                      <p className="text-[11px] font-semibold tracking-wider text-[#928981] uppercase">
                        Required skills
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {currentJob.requiredSkills.length === 0 ? (
                          <span className="text-xs text-[#8b837c]">
                            No specific skills extracted from this listing.
                          </span>
                        ) : (
                          currentJob.requiredSkills.map((skill) => {
                            const matched = currentJob.insight.matchedSkills.some(
                              (item) => item.toLowerCase() === skill.toLowerCase(),
                            );
                            return (
                              <span
                                key={skill}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                                  matched
                                    ? "border-[#c8e7d6] bg-[#eaf7f0] text-[#267050]"
                                    : "border-[#f0dcd7] bg-[#fff5f3] text-[#9b4a43]"
                                }`}
                              >
                                {matched ? (
                                  <Icon name="check" className="h-3 w-3" />
                                ) : null}
                                <span>{skill}</span>
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Description */}
                    <div className="mt-4 border-t border-[#f2eae4] pt-4">
                      <p
                        className={`text-sm leading-relaxed text-[#5c544e] ${
                          showFullJd ? "" : "line-clamp-3"
                        }`}
                      >
                        {currentJob.description}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedJobId((prev) =>
                              prev === currentJob.id ? null : currentJob.id,
                            )
                          }
                          className="cursor-pointer text-xs font-semibold text-[#c84e5d] hover:underline"
                        >
                          {showFullJd ? "Show less" : "Read full description"}
                        </button>

                        {applyHref ? (
                          <a
                            href={applyHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onPointerDown={(event) => event.stopPropagation()}
                            onPointerUp={(event) => event.stopPropagation()}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2f6497] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#244e77] active:scale-[0.98] sm:w-auto"
                          >
                            <span>Apply on Company Site</span>
                            <Icon name="arrow" className="h-4 w-4" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-center gap-3.5 pt-2 sm:gap-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => onSwipe(currentJob.id, "SKIP")}
                aria-label="Skip role"
                className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border border-[#eadfd8] bg-white text-[#b43647] shadow-[0_10px_24px_rgb(79_58_46_/_8%)] transition hover:-translate-y-0.5 hover:border-[#e6b9c1] hover:bg-[#fff4f6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="close" className="h-6 w-6" />
              </button>

              <button
                type="button"
                disabled={busy || !canUndo}
                onClick={onUndo}
                aria-label="Undo last swipe"
                className="cursor-pointer rounded-full border border-[#e7ddd6] bg-white px-4 py-2 text-xs font-semibold text-[#6f665f] shadow-sm transition hover:border-[#c8b9af] hover:text-[#292725] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Undo
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onSwipe(currentJob.id, "SAVE")}
                aria-label="Save role"
                className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#df6573] text-white shadow-[0_12px_26px_rgb(223_101_115_/_34%)] transition hover:-translate-y-0.5 hover:bg-[#c84e5d] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="heart" className="h-6 w-6" />
              </button>
            </div>

            {/* Skip reasons */}
            <div className="flex flex-wrap items-center justify-center gap-2 px-1">
              <span className="text-[11px] font-medium text-[#968d85]">
                Quick skip:
              </span>
              {SKIP_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={busy}
                  onClick={() => onSwipe(currentJob.id, "SKIP", reason)}
                  className="cursor-pointer rounded-full border border-[#e9e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#6f665f] transition hover:border-[#e6b9c1] hover:bg-[#fff4f6] hover:text-[#b43647] disabled:opacity-50"
                >
                  {reason}
                </button>
              ))}
            </div>

            <p className="hidden text-center text-[11px] text-[#9b938c] sm:block">
          Keyboard: ← skip · → save · Space expand JD · Z / Ctrl+Z undo
        </p>
          </div>

          {/* Right Panel: AI Match Insights */}
          <aside className="min-w-0 space-y-4 lg:col-span-5">
            {(() => {
              const scoreTone = getScoreTone(currentJob.insight.matchScore);
              const verdictMeta =
                FRESHER_VERDICT_META[currentJob.insight.fresherVerdict];
              return (
                <>
                  <section className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-[0_10px_28px_rgb(91_72_61_/_4%)]">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-xl text-[#292725]">
                        Match breakdown
                      </h3>
                      <span className="text-xs font-semibold text-[#8a827b]">
                        {scoreTone.label}
                      </span>
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-serif text-4xl text-[#292725]">
                        {currentJob.insight.matchScore}%
                      </span>
                      <span className="text-xs text-[#8a827b]">
                        ({currentJob.insight.engineVersion})
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#f4efeb]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${scoreTone.barClass}`}
                        style={{ width: `${currentJob.insight.matchScore}%` }}
                      />
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#6b635c]">
                      {currentJob.insight.summary}
                    </p>

                    <div
                      className={`mt-4 rounded-xl border p-3 text-xs ${verdictMeta.panelClass}`}
                    >
                      <p className="font-bold">
                        Fresher Reality Check: {verdictMeta.label}
                      </p>
                      <p className="mt-1 opacity-90">
                        Eligibility: {formatBatchLabel(currentJob.eligibleBatches)}
                        {currentJob.eligibleDegrees.length > 0
                          ? ` · ${currentJob.eligibleDegrees.join(", ")}`
                          : ""}
                      </p>
                    </div>

                    {currentJob.insight.missingSkills.length > 0 ? (
                      <div className="mt-4 border-t border-[#f2eae4] pt-3">
                        <p className="text-[11px] font-semibold tracking-wider text-[#928981] uppercase">
                          Missing skills to close
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {currentJob.insight.missingSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-full border border-[#f0dcd7] bg-[#fff5f3] px-2.5 py-1 text-[11px] font-medium text-[#9b4a43]"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </section>

                  <section className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-[0_10px_28px_rgb(91_72_61_/_4%)]">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-xl text-[#292725]">
                        Outreach draft
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleCopyPitch(currentJob)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#e7ddd6] bg-[#fbf9f6] px-2.5 py-1.5 text-[11px] font-semibold text-[#4e4640] transition hover:border-[#df6573] hover:text-[#c84e5d]"
                      >
                        <Icon
                          name={copiedPitch ? "check" : "sparkles"}
                          className="h-3.5 w-3.5"
                        />
                        <span>{copiedPitch ? "Copied" : "Copy pitch"}</span>
                      </button>
                    </div>
                    <p className="mt-3 rounded-xl border border-[#f2eae4] bg-[#fbf9f6] p-3 text-xs leading-relaxed text-[#544c46]">
                      {currentJob.insight.outreachPitch}
                    </p>
                  </section>
                </>
              );
            })()}
          </aside>
        </div>
      )}
    </div>
  );
}