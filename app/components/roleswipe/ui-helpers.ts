import type {
  FresherVerdict,
  SavedJobStatus,
  WorkMode,
} from "@/lib/roleswipe/types";

export type RoleSwipeTab = "home" | "discover" | "saved" | "ats" | "profile";

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  REMOTE: "Remote",
  HYBRID: "Hybrid",
  ONSITE: "On-site",
};

export const SAVED_STATUS_ORDER: SavedJobStatus[] = [
  "SAVED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
];

export const SAVED_STATUS_META: Record<
  SavedJobStatus,
  { label: string; badgeClass: string }
> = {
  SAVED: {
    label: "Saved",
    badgeClass: "bg-[#fff0ed] text-[#c84e5d] border-[#f4d7d2]",
  },
  APPLIED: {
    label: "Applied",
    badgeClass: "bg-[#eef5fc] text-[#2f6497] border-[#d3e3f4]",
  },
  INTERVIEW: {
    label: "Interview",
    badgeClass: "bg-[#fff6e5] text-[#9c6314] border-[#f0ddb5]",
  },
  OFFER: {
    label: "Offer",
    badgeClass: "bg-[#eaf7f0] text-[#267050] border-[#c8e7d6]",
  },
  REJECTED: {
    label: "Rejected",
    badgeClass: "bg-[#f3f1ee] text-[#6d665f] border-[#e2dcd5]",
  },
};

export const FRESHER_VERDICT_META: Record<
  FresherVerdict,
  { label: string; badgeClass: string; panelClass: string }
> = {
  FRESHER_FRIENDLY: {
    label: "Fresher-friendly",
    badgeClass: "bg-[#eaf7f0] text-[#267050] border-[#c8e7d6]",
    panelClass: "bg-[#f3fbf6] text-[#267050] border-[#d2eadc]",
  },
  CHECK_CAREFULLY: {
    label: "Check experience",
    badgeClass: "bg-[#fff6e5] text-[#9c6314] border-[#f0ddb5]",
    panelClass: "bg-[#fffaf0] text-[#9c6314] border-[#f0ddb5]",
  },
  HIDDEN_EXPERIENCE: {
    label: "Hidden 2+ yrs exp",
    badgeClass: "bg-[#fdecef] text-[#b43647] border-[#f4cbd2]",
    panelClass: "bg-[#fff4f6] text-[#b43647] border-[#f4cbd2]",
  },
};

export function getScoreTone(score: number): {
  pillClass: string;
  barClass: string;
  label: string;
} {
  if (score >= 75) {
    return {
      pillClass: "bg-[#eaf7f0] text-[#267050] border-[#c8e7d6]",
      barClass: "bg-[#4f9d79]",
      label: "Strong fit",
    };
  }
  if (score >= 50) {
    return {
      pillClass: "bg-[#fff6e5] text-[#9c6314] border-[#f0ddb5]",
      barClass: "bg-[#d5963a]",
      label: "Partial fit",
    };
  }
  return {
    pillClass: "bg-[#fdecef] text-[#b43647] border-[#f4cbd2]",
    barClass: "bg-[#df6573]",
    label: "Skill gap",
  };
}

export function formatBatchLabel(batches: number[]): string {
  if (batches.length === 0) {
    return "Any batch";
  }
  const sorted = [...batches].sort((a, b) => a - b);
  return `${sorted.join(", ")} batch`;
}

export function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export async function readApiError(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "string" &&
      data.error.trim().length > 0
    ) {
      return data.error;
    }
  } catch {
    // Ignore invalid JSON error bodies and return fallback.
  }
  return fallback;
}