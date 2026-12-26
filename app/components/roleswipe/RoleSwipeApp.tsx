"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { LandingGate } from "./LandingGate";
import type {
  CandidateProfileDTO,
  JobCardDTO,
  JobSwipeAction,
  RoleSwipeDashboardStats,
  SavedJobDTO,
  SavedJobStatus,
} from "@/lib/roleswipe/types";
import { DashboardView } from "./DashboardView";
import { AtsCheckerView } from "./AtsCheckerView";
import { DiscoverView, type WorkModeFilter } from "./DiscoverView";
import { CompanyProfileView } from "./CompanyProfileView";
import { CompanyDashboardView } from "./CompanyDashboardView";
import { AuthModal, type AuthMode, type ClientAuthUser } from "./AuthModal";
import { PasteJdModal, type CreatePastedJobPayload } from "./PasteJdModal";
import { ProfileView, type UpdateProfilePayload } from "./ProfileView";
import { SavedJobsView } from "./SavedJobsView";
import { readApiError, type RoleSwipeTab } from "./ui-helpers";

type ToastState = {
  message: string;
  tone: "success" | "error" | "info";
};

type SavedJobPatch = {
  status?: SavedJobStatus;
  notes?: string;
  outreachDraft?: string;
};

type NavItem = {
  id: RoleSwipeTab;
  label: string;
  icon: "home" | "discover" | "heart" | "file" | "users";
};

const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", icon: "home" },
  { id: "discover", label: "Discover", icon: "discover" },
  { id: "saved", label: "Saved", icon: "heart" },
  { id: "ats", label: "ATS", icon: "file" },
  { id: "profile", label: "Profile", icon: "users" },
];
const COMPANY_NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Dashboard", icon: "home" },
  { id: "profile", label: "Company Profile", icon: "users" },
];

function buildJobsQuery(
  workMode: WorkModeFilter,
  fresherOnly: boolean,
  search: string,
): string {
  const params = new URLSearchParams();
  params.set("limit", "40");
  if (workMode !== "ALL") {
    params.set("workMode", workMode);
  }
  if (fresherOnly) {
    params.set("fresherOnly", "true");
  }
  const trimmed = search.trim();
  if (trimmed) {
    params.set("search", trimmed);
  }
  return `?${params.toString()}`;
}

export function RoleSwipeApp() {
  const [activeTab, setActiveTab] = useState<RoleSwipeTab>("home");
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);

  const [candidate, setCandidate] = useState<CandidateProfileDTO | null>(null);
  const [stats, setStats] = useState<RoleSwipeDashboardStats | null>(null);
  const [jobs, setJobs] = useState<JobCardDTO[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [savedJobs, setSavedJobs] = useState<SavedJobDTO[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [swipeBusy, setSwipeBusy] = useState(false);
  const jobsRef = useRef<JobCardDTO[]>([]);
const pendingSwipeChainRef = useRef<Promise<void>>(Promise.resolve());
const activeSwipesRef = useRef(0);
const needsSavedRefreshRef = useRef(false);

useEffect(() => {
  jobsRef.current = jobs;
}, [jobs]);

  const [workMode, setWorkMode] = useState<WorkModeFilter>("ALL");
  const [fresherOnly, setFresherOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [showCompanyView, setShowCompanyView] = useState(false);
  const [authUser, setAuthUser] = useState<ClientAuthUser | null>(null);
  const isCompany = authUser?.role === "COMPANY";
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const filtersInitialized = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: ToastState["tone"] = "info") => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3200);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const fetchDashboard = useCallback(async () => {
    const response = await fetch("/api/roleswipe/dashboard", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(
        await readApiError(response, "Could not load dashboard stats."),
      );
    }
    const data = (await response.json()) as {
      candidate: CandidateProfileDTO;
      stats: RoleSwipeDashboardStats;
    };
    setCandidate(data.candidate);
    setStats(data.stats);
  }, []);

  const fetchJobsList = useCallback(
    async (
      mode: WorkModeFilter,
      onlyFresher: boolean,
      query: string,
    ): Promise<JobCardDTO[]> => {
      const params = buildJobsQuery(mode, onlyFresher, query);
      const response = await fetch(`/api/roleswipe/jobs${params}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not load job openings."),
        );
      }
      const data = (await response.json()) as { jobs: JobCardDTO[] };
      return data.jobs;
    },
    [],
  );

  const fetchSavedList = useCallback(async (): Promise<SavedJobDTO[]> => {
    const response = await fetch("/api/roleswipe/saved", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(
        await readApiError(response, "Could not load saved jobs."),
      );
    }
    const data = (await response.json()) as { savedJobs: SavedJobDTO[] };
    return data.savedJobs;
  }, []);

  const refreshSaved = useCallback(async () => {
    setSavedLoading(true);
    try {
      const list = await fetchSavedList();
      setSavedJobs(list);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not refresh saved jobs.",
        "error",
      );
    } finally {
      setSavedLoading(false);
    }
  }, [fetchSavedList, showToast]);

  useEffect(() => {
    let cancelled = false;
    const attempt = bootAttempt;

    async function bootstrap() {
      try {
        const meResponse = await fetch("/api/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!meResponse.ok) {
          throw new Error(
            await readApiError(meResponse, "Unable to verify your session."),
          );
        }
        const meData = (await meResponse.json()) as {
          authenticated?: boolean;
          user?: ClientAuthUser | null;
        };
        const currentUser =
          meData.authenticated && meData.user ? meData.user : null;

        if (!currentUser) {
          const sessionResponse = await fetch("/api/demo-session", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
          });
          if (!sessionResponse.ok) {
            throw new Error(
              await readApiError(
                sessionResponse,
                "Unable to initialize a demo session.",
              ),
            );
          }
        }

        const [dashResponse, nextJobs, nextSaved] = await Promise.all([
          fetch("/api/roleswipe/dashboard", {
            credentials: "same-origin",
            cache: "no-store",
          }),
          fetchJobsList("ALL", false, ""),
          fetchSavedList(),
        ]);

        if (!dashResponse.ok) {
          throw new Error(
            await readApiError(
              dashResponse,
              "Could not load your RoleSwipe workspace.",
            ),
          );
        }

        const dashData = (await dashResponse.json()) as {
          candidate: CandidateProfileDTO;
          stats: RoleSwipeDashboardStats;
        };

        if (cancelled) return;
        setAuthUser(currentUser);
        setCandidate(dashData.candidate);
        setStats(dashData.stats);
        setJobs(nextJobs);
        setSavedJobs(nextSaved);
        setBootError(null);
        setReady(true);
      } catch (error) {
        if (cancelled) return;
        setReady(false);
        setBootError(
          error instanceof Error
            ? error.message
            : `Something went wrong while starting RoleSwipe (attempt ${attempt + 1}).`,
        );
      } finally {
        if (!cancelled) {
          setBooting(false);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [bootAttempt, fetchJobsList, fetchSavedList]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (!filtersInitialized.current) {
      filtersInitialized.current = true;
      return;
    }

    let cancelled = false;
    async function loadFiltered() {
      try {
        const filtered = await fetchJobsList(
          workMode,
          fresherOnly,
          debouncedSearch,
        );
        if (!cancelled) {
          setJobs(filtered);
        }
      } catch (error) {
        if (!cancelled) {
          showToast(
            error instanceof Error
              ? error.message
              : "Could not apply filters.",
            "error",
          );
        }
      } finally {
        if (!cancelled) {
          setJobsLoading(false);
        }
      }
    }

    void loadFiltered();
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, fetchJobsList, fresherOnly, ready, showToast, workMode]);

  function handleRetryBoot() {
    setBooting(true);
    setBootError(null);
    filtersInitialized.current = false;
    setBootAttempt((prev) => prev + 1);
  }

  function handleNavigate(tab: RoleSwipeTab) {
    setShowCompanyView(false);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleWorkModeChange(next: WorkModeFilter) {
    if (next === workMode) return;
    setJobsLoading(true);
    setWorkMode(next);
  }

  function handleFresherOnlyChange(next: boolean) {
    if (next === fresherOnly) return;
    setJobsLoading(true);
    setFresherOnly(next);
  }

 const handleSwipe = useCallback(
  (jobId: string, action: JobSwipeAction, skipReason?: string) => {
    const currentJobs = jobsRef.current;
    const targetIndex = currentJobs.findIndex((item) => item.id === jobId);
    if (targetIndex === -1) return;
    const targetJob = currentJobs[targetIndex];

    const nextJobs = currentJobs.filter((item) => item.id !== jobId);
    jobsRef.current = nextJobs;
    setJobs(nextJobs);

    showToast(
      action === "SAVE"
        ? `Saved ${targetJob.title}`
        : skipReason
          ? `Skipped (${skipReason})`
          : `Skipped ${targetJob.title}`,
      action === "SAVE" ? "success" : "info",
    );

    activeSwipesRef.current += 1;

    pendingSwipeChainRef.current = pendingSwipeChainRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const response = await fetch("/api/roleswipe/swipe", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId, action, skipReason }),
          });

          if (!response.ok) {
            throw new Error(
              await readApiError(response, "Could not save your swipe."),
            );
          }

          if (action === "SAVE") {
            needsSavedRefreshRef.current = true;
          }
        } catch (error) {
          setJobs((prev) => {
            if (prev.some((item) => item.id === targetJob.id)) return prev;
            const restored = [...prev];
            restored.splice(
              Math.min(targetIndex, restored.length),
              0,
              targetJob,
            );
            return restored;
          });
          showToast(
            error instanceof Error ? error.message : "Swipe failed. Try again.",
            "error",
          );
        } finally {
          activeSwipesRef.current -= 1;
          if (activeSwipesRef.current === 0) {
            const shouldRefreshSaved = needsSavedRefreshRef.current;
            needsSavedRefreshRef.current = false;
            void Promise.all([
              fetchDashboard().catch(() => undefined),
              shouldRefreshSaved
                ? Promise.resolve(refreshSaved()).catch(() => undefined)
                : Promise.resolve(),
            ]);
          }
        }
      });
  },
  [fetchDashboard, refreshSaved, showToast],
);

  const handleUndo = useCallback(() => {
    if (swipeBusy) return;
    setSwipeBusy(true);

    void (async () => {
      try {
        await pendingSwipeChainRef.current.catch(() => undefined);
        const response = await fetch("/api/roleswipe/swipe", {
          method: "DELETE",
          credentials: "same-origin",
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, "No swipe to undo."));
        }
        const data = (await response.json()) as { job: JobCardDTO };

        setJobs((prev) => [
          data.job,
          ...prev.filter((item) => item.id !== data.job.id),
        ]);
        showToast(`Restored ${data.job.title}`, "info");

        await Promise.all([
          fetchDashboard().catch(() => undefined),
          refreshSaved(),
        ]);
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : "Could not undo swipe.",
          "error",
        );
      } finally {
        setSwipeBusy(false);
      }
    })();
  }, [fetchDashboard, refreshSaved, showToast, swipeBusy]);

  const handleReset = useCallback(() => {
    if (swipeBusy) return;
    setSwipeBusy(true);
    setJobsLoading(true);

    void (async () => {
      try {
        await pendingSwipeChainRef.current.catch(() => undefined);
        const response = await fetch("/api/roleswipe/reset", {
          method: "POST",
          credentials: "same-origin",
        });
        if (!response.ok) {
          throw new Error(
            await readApiError(response, "Could not reset demo swipes."),
          );
        }

        const [nextJobs, nextSaved] = await Promise.all([
          fetchJobsList(workMode, fresherOnly, debouncedSearch),
          fetchSavedList(),
          fetchDashboard().then(() => undefined),
        ]);

        setJobs(nextJobs);
        setSavedJobs(nextSaved);
        showToast("Demo swipes reset — feed refreshed.", "success");
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : "Could not reset swipes.",
          "error",
        );
      } finally {
        setJobsLoading(false);
        setSwipeBusy(false);
      }
    })();
  }, [
    debouncedSearch,
    fetchDashboard,
    fetchJobsList,
    fetchSavedList,
    fresherOnly,
    showToast,
    swipeBusy,
    workMode,
  ]);

  async function handleUpdateSavedJob(
    jobId: string,
    patch: SavedJobPatch,
  ): Promise<boolean> {
    try {
      const response = await fetch(
        `/api/roleswipe/saved/${encodeURIComponent(jobId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update saved role."),
        );
      }

      const data = (await response.json()) as { savedJob: SavedJobDTO };
      setSavedJobs((prev) =>
        prev.map((item) => (item.jobId === jobId ? data.savedJob : item)),
      );
      void fetchDashboard().catch(() => undefined);
      return true;
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not save changes.",
        "error",
      );
      return false;
    }
  }
  async function handleRemoveSavedJob(jobId: string): Promise<boolean> {
    try {
      const response = await fetch(
        `/api/roleswipe/saved/${encodeURIComponent(jobId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        return false;
      }
      setSavedJobs((prev) => prev.filter((item) => item.jobId !== jobId));
      return true;
    } catch {
      return false;
    }
  }

  const handleCandidateUpdated = useCallback(
    async (nextCandidate: CandidateProfileDTO, refreshScores: boolean) => {
      setCandidate(nextCandidate);
      if (!refreshScores) {
        return;
      }

      try {
        const [nextJobs, nextSaved] = await Promise.all([
          fetchJobsList(workMode, fresherOnly, debouncedSearch),
          fetchSavedList(),
          fetchDashboard().then(() => undefined),
        ]);
        setJobs(nextJobs);
        setSavedJobs(nextSaved);
      } catch (error) {
        showToast(
          error instanceof Error
            ? error.message
            : "Resume updated, but could not refresh match scores.",
          "error",
        );
      }
    },
    [
      debouncedSearch,
      fetchDashboard,
      fetchJobsList,
      fetchSavedList,
      fresherOnly,
      showToast,
      workMode,
    ],
  );

  async function handleSaveProfile(
    payload: UpdateProfilePayload,
  ): Promise<boolean> {
    try {
      const response = await fetch("/api/roleswipe/profile", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not update profile."),
        );
      }

      const data = (await response.json()) as { candidate: CandidateProfileDTO };
      setCandidate(data.candidate);

      const [nextJobs, nextSaved] = await Promise.all([
        fetchJobsList(workMode, fresherOnly, debouncedSearch),
        fetchSavedList(),
        fetchDashboard().then(() => undefined),
      ]);
      setJobs(nextJobs);
      setSavedJobs(nextSaved);
      showToast("Profile updated — scores refreshed.", "success");
      return true;
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not save profile.",
        "error",
      );
      return false;
    }
  }

  async function handleCreatePastedJob(
    payload: CreatePastedJobPayload,
  ): Promise<string | null> {
    try {
      const response = await fetch("/api/roleswipe/jobs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        return await readApiError(
          response,
          "Could not analyze this job description.",
        );
      }

      const data = (await response.json()) as { job: JobCardDTO };
      setJobs((prev) => [
        data.job,
        ...prev.filter((item) => item.id !== data.job.id),
      ]);
      setPasteModalOpen(false);
      setActiveTab("discover");
      showToast(
        `Scored ${data.job.insight.matchScore}% — added to top of Discover`,
        "success",
      );
      void fetchDashboard().catch(() => undefined);
      return null;
    } catch {
      return "Network error while scoring job description. Please try again.";
    }
  }

  function openAuthModal(mode: AuthMode) {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }

  async function handleAuthSuccess(
    user: ClientAuthUser,
    mergedGuestData: boolean,
    mode: AuthMode,
  ) {
    setAuthUser(user);
    setAuthModalOpen(false);
    setJobsLoading(true);
    setSavedLoading(true);

    try {
      const [nextJobs, nextSaved] = await Promise.all([
        fetchJobsList(workMode, fresherOnly, debouncedSearch),
        fetchSavedList(),
        fetchDashboard().then(() => undefined),
      ]);
      setJobs(nextJobs);
      setSavedJobs(nextSaved);
      const verb = mode === "signup" ? "Account created" : "Signed in";
      showToast(
        mergedGuestData
          ? `${verb} — guest progress synced.`
          : `${verb} as ${user.email}`,
        "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : "Signed in, but could not refresh workspace.",
        "error",
      );
    } finally {
      setJobsLoading(false);
      setSavedLoading(false);
    }
  }

  async function handleLogout() {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not sign out."));
      }

      setAuthUser(null);
      setCandidate(null);
      setStats(null);
      setJobs([]);
      setSavedJobs([]);
      setWorkMode("ALL");
      setFresherOnly(false);
      setSearch("");
      setDebouncedSearch("");
      setActiveTab("home");
      filtersInitialized.current = false;
      setBootError(null);
      setReady(false);
      setBooting(true);
      setBootAttempt((prev) => prev + 1);
      showToast("Signed out successfully.", "info");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not sign out.",
        "error",
      );
    } finally {
      setAuthBusy(false);
    }
  }

  const canUndo = stats ? stats.savedCount + stats.skippedCount > 0 : false;
  const savedBadgeCount = stats ? stats.savedCount : savedJobs.length;

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fbf9f6] px-4">
        <div className="w-full max-w-md rounded-3xl border border-[#eee5df] bg-white p-8 text-center shadow-[0_16px_40px_rgb(91_72_61_/_6%)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f1d5d1] bg-[#fff0ed] text-[#df6573]">
            <Icon name="sparkles" className="h-6 w-6 animate-pulse" />
          </div>
          <h1 className="mt-4 font-serif text-2xl text-[#292725]">RoleSwipe</h1>
          <p className="mt-1.5 text-sm text-[#7f7872]">
            Preparing your fresher job workspace...
          </p>
        </div>
      </div>
    );
  }
  if (!authUser) {
    return (
      <>
        <LandingGate
          onOpenAuth={(mode) => {
            setAuthModalMode(mode);
            setAuthModalOpen(true);
          }}
        />
        {authModalOpen ? (
          <AuthModal
            initialMode={authModalMode}
            onClose={() => setAuthModalOpen(false)}
            onSuccess={handleAuthSuccess}
          />
        ) : null}
      </>
    );
  }

  if (bootError || !candidate || !stats) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fbf9f6] px-4">
        <div className="w-full max-w-lg rounded-3xl border border-[#eee5df] bg-white p-8 text-center shadow-[0_16px_40px_rgb(91_72_61_/_6%)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f4cbd2] bg-[#fff4f6] text-[#b43647]">
            <Icon name="close" className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl text-[#292725]">
            Workspace couldn&apos;t load
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#726a63]">
            {bootError ?? "Unexpected error while loading RoleSwipe."}
          </p>
          <p className="mt-3 rounded-xl border border-[#f1ebe5] bg-[#fbf9f6] px-3 py-2 text-xs text-[#7f7872]">
            Check that your Neon database migration has run and{" "}
            <code className="font-mono text-[#3b3531]">DATABASE_URL</code> / Upstash
            Redis env vars are configured.
          </p>
          <button
            type="button"
            onClick={handleRetryBoot}
            className="mt-5 cursor-pointer rounded-xl bg-[#df6573] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#c84e5d]"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#fbf9f6] text-[#292725]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-[#ece4dd] bg-[#fffefc] px-5 py-6 md:flex">
        <div>
          <button
            type="button"
            onClick={() => handleNavigate("home")}
            className="flex w-full cursor-pointer items-center gap-3 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#f1d5d1] bg-[#fff0ed] text-[#df6573] shadow-sm">
              <Icon name="sparkles" className="h-5 w-5" />
            </span>
            <div>
              <p className="font-serif text-2xl leading-none tracking-tight text-[#292725]">
                RoleSwipe
              </p>
              <p className="mt-0.5 text-[10px] font-semibold tracking-[0.14em] text-[#a59b93] uppercase">
                Fresher Jobs
              </p>
            </div>
          </button>

          <nav aria-label="Primary navigation" className="mt-8 space-y-1.5">
            {(isCompany ? COMPANY_NAV_ITEMS : NAV_ITEMS).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "border border-[#f5dbd6] bg-[#fff0ed] text-[#c84e5d] shadow-[0_6px_16px_rgb(223_101_115_/_8%)]"
                      : "border border-transparent text-[#6f665f] hover:bg-[#f6f1ec] hover:text-[#292725]"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon name={item.icon} className="h-4.5 w-4.5" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === "saved" && savedBadgeCount > 0 ? (
                    <span className="rounded-full bg-[#df6573] px-2 py-0.5 text-[11px] font-bold text-white">
                      {savedBadgeCount}
                    </span>
                  ) : null}
                  {item.id === "discover" && stats.remainingJobs > 0 ? (
                    <span className="rounded-full border border-[#e7ddd6] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6f665f]">
                      {stats.remainingJobs}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

        
         {isCompany ? (
          <button
            type="button"
            onClick={() => setPasteModalOpen(true)}
            className="mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#292725] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#3f3a36]"
          >
            <Icon name="sparkles" className="h-3.5 w-3.5" />
            <span>Paste a JD</span>
          </button>
         ) : null}
        </div>

        {authUser ? (
          <div className="rounded-2xl border border-[#c8e7d6] bg-[#eaf7f0]/60 p-3.5 text-xs text-[#267050]">
            <p className="font-semibold">Signed In</p>
            <p
              className="mt-1 truncate text-[11px] text-[#35634d]"
              title={authUser.email}
            >
              {authUser.email}
            </p>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleLogout()}
              className="mt-3 w-full cursor-pointer rounded-lg border border-[#b4dcc6] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#267050] transition hover:bg-[#f2fbf6] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {authBusy ? "Signing out..." : "Sign out"}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#efe5df] bg-[#fbf9f6] p-3.5 text-xs text-[#756d66]">
            <p className="font-semibold text-[#3f3935]">Demo Mode Active</p>
            <p className="mt-1 leading-relaxed">
              Sign in to save your swipes, notes, and resume across devices.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="flex-1 cursor-pointer rounded-lg bg-[#df6573] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#c84e5d]"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => openAuthModal("signup")}
                className="flex-1 cursor-pointer rounded-lg border border-[#e3d7ce] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#3f3935] transition hover:bg-[#f6f1ec]"
              >
                Sign up
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#ece4dd] bg-[#fbf9f6]/95 px-4 py-3 backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={() => handleNavigate("home")}
            className="flex cursor-pointer items-center gap-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#f1d5d1] bg-[#fff0ed] text-[#df6573]">
              <Icon name="sparkles" className="h-4 w-4" />
            </span>
            <span className="font-serif text-xl tracking-tight text-[#292725]">
              RoleSwipe
            </span>
          </button>

          <div className="flex items-center gap-2">
            {authUser ? (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleLogout()}
                className="cursor-pointer rounded-lg border border-[#e3d7ce] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#3f3935] disabled:opacity-60"
              >
                {authBusy ? "..." : "Sign out"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="cursor-pointer rounded-lg border border-[#f1d5d1] bg-[#fff0ed] px-2.5 py-1.5 text-[11px] font-semibold text-[#c84e5d]"
              >
                Sign in
              </button>
            )}

           {isCompany ? ( 
            <button
              type="button"
              onClick={() => setPasteModalOpen(true)}
              className="cursor-pointer rounded-lg bg-[#292725] px-2.5 py-1.5 text-[11px] font-semibold text-white"
            >
              Paste JD
            </button>
           ) : null}
          </div>
        </header>

       {/* Active View */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {isCompany ? (
            activeTab === "profile" ? (
              <CompanyProfileView
                email={authUser.email}
                onSignOut={() => void handleLogout()}
              />
            ) : (
              <CompanyDashboardView
                onOpenPasteJd={() => setPasteModalOpen(true)}
                
              />
            )
          ) : (
            <>
              {activeTab === "home" ? (
                <DashboardView
                  candidate={candidate}
                  stats={stats}
                  onNavigate={handleNavigate}
                  onOpenPasteJd={undefined}
                />
              ) : null}

              {activeTab === "discover" ? (
                <DiscoverView
                  jobs={jobs}
                  loading={jobsLoading}
                  busy={swipeBusy}
                  canUndo={canUndo}
                  onOpenPasteJd={undefined}
                  shortcutsEnabled={!pasteModalOpen && !authModalOpen}
                  workMode={workMode}
                  fresherOnly={fresherOnly}
                  search={search}
                  onWorkModeChange={handleWorkModeChange}
                  onFresherOnlyChange={handleFresherOnlyChange}
                  onSearchChange={setSearch}
                  onSwipe={handleSwipe}
                  onUndo={handleUndo}
                  onReset={handleReset}
                />
              ) : null}

              {activeTab === "saved" ? (
                <SavedJobsView
                  savedJobs={savedJobs}
                  loading={savedLoading}
                  onUpdateSavedJob={handleUpdateSavedJob}
                  onRemoveSavedJob={handleRemoveSavedJob}
                  onGoToDiscover={() => handleNavigate("discover")}
                />
              ) : null}

              {activeTab === "ats" ? (
                <AtsCheckerView
                  candidate={candidate}
                  jobs={jobs}
                  savedJobs={savedJobs}
                  onGoToProfile={() => handleNavigate("profile")}
                  onToast={showToast}
                />
              ) : null}

              {activeTab === "profile" ? (
                <ProfileView
                  key={candidate.id}
                  candidate={candidate}
                  onSave={handleSaveProfile}
                  onCandidateUpdated={handleCandidateUpdated}
                  onToast={showToast}
                  onGoToAts={() => handleNavigate("ats")}
                  authEmail={authUser?.email ?? null}
                  authBusy={authBusy}
                  onOpenAuth={openAuthModal}
                  onLogout={() => void handleLogout()}
                />
              ) : null}
            </>
          )}
          <footer className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-[#eee5df] pt-5 text-xs text-[#8e867e] sm:flex-row">
            <p>
              RoleSwipe · Built by{" "}
              <span className="font-semibold text-[#3f3935]">Nitish Gupta</span>
            </p>
            <div className="flex items-center gap-4">
              <a
                href="https://github.com/Nitishh44"
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-[#c84e5d]"
              >
                GitHub
              </a>
              <a
                href="https://www.linkedin.com/in/nitish-gupta-062333386"
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-[#c84e5d]"
              >
                LinkedIn
              </a>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[#ece4dd] bg-white/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`relative flex min-w-16 cursor-pointer flex-col items-center gap-1 rounded-xl px-2 py-1 text-[10px] font-semibold transition ${
                active ? "text-[#c84e5d]" : "text-[#8e867e]"
              }`}
            >
              <span
                className={`relative flex h-7 w-9 items-center justify-center rounded-lg ${
                  active ? "bg-[#fff0ed]" : ""
                }`}
              >
                <Icon name={item.icon} className="h-4.5 w-4.5" />
                {item.id === "saved" && savedBadgeCount > 0 ? (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#df6573] px-1 text-[9px] font-bold text-white">
                    {savedBadgeCount}
                  </span>
                ) : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Paste JD Modal */}
      {pasteModalOpen ? (
        <PasteJdModal
          onClose={() => setPasteModalOpen(false)}
          onSubmit={handleCreatePastedJob}
        />
      ) : null}

      {/* Auth Modal */}
      {authModalOpen ? (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(user, mergedGuestData, mode) =>
            void handleAuthSuccess(user, mergedGuestData, mode)
          }
        />
      ) : null}

      {/* Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-20 z-40 max-w-sm rounded-2xl border px-4 py-2.5 text-xs font-semibold shadow-lg md:bottom-6 md:right-6 ${
            toast.tone === "success"
              ? "border-[#c8e7d6] bg-[#eaf7f0] text-[#267050]"
              : toast.tone === "error"
                ? "border-[#f4cbd2] bg-[#fff4f6] text-[#b43647]"
                : "border-[#e7ddd6] bg-white text-[#3f3935]"
          }`}
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}