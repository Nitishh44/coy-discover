import { describe, expect, it } from "vitest";
import {
  analyzeJobMatch,
  computeResumeHash,
  dedupeSkills,
  extractSkillsFromText,
  normalizeSkill,
  type CandidateMatchInput,
  type JobMatchInput,
} from "./ai-matcher";

const baseCandidate: CandidateMatchInput = {
  fullName: "Demo Fresher",
  degree: "BCA (IT)",
  graduationYear: 2027,
  targetRoles: ["Full Stack Developer", "Frontend Developer"],
  skills: ["React", "TypeScript", "Node.js", "PostgreSQL"],
  preferredCities: ["Pune", "Bengaluru"],
  openToRemote: true,
  resumeText: "Built full-stack web apps with Next.js and REST APIs.",
};

const baseJob: JobMatchInput = {
  title: "Junior Full Stack Developer",
  company: "Northstar Ledger",
  location: "Pune, Maharashtra",
  workMode: "HYBRID",
  eligibleBatches: [2026, 2027],
  eligibleDegrees: ["BCA", "B.Tech"],
  requiredSkills: ["React", "TypeScript", "Node.js", "PostgreSQL"],
  experienceLabel: "Fresher (0-1 yr)",
  isFresherFriendly: true,
  hiddenExpFlag: false,
  description: "Open to 2027 batch freshers with 0-1 year experience in React and Node.js.",
};

describe("RoleSwipe ai-matcher", () => {
  it("normalizes aliases and removes duplicate skills", () => {
    expect(normalizeSkill("reactjs")).toBe("React");
    expect(normalizeSkill("postgres")).toBe("PostgreSQL");
    expect(normalizeSkill("Docker")).toBe("Docker");
    expect(
      dedupeSkills(["JS", "javascript", "NextJS", "next.js", "CustomSkill"]),
    ).toEqual(["JavaScript", "Next.js", "CustomSkill"]);
  });

  it("extracts canonical skills from JD text", () => {
    const found = extractSkillsFromText(
      "Built APIs with Python, FastAPI, PostgreSQL, and C++.",
    );
    expect(found).toContain("Python");
    expect(found).toContain("FastAPI");
    expect(found).toContain("PostgreSQL");
    expect(found).toContain("C++");
    expect(found).not.toContain("Java");
  });

  it("scores a strong fresher match higher than a hidden-experience job", () => {
    const strong = analyzeJobMatch(baseCandidate, baseJob);
    expect(strong.matchScore).toBe(100);
    expect(strong.missingSkills).toEqual([]);
    expect(strong.fresherVerdict).toBe("FRESHER_FRIENDLY");
    expect(strong.outreachPitch).toContain("Northstar Ledger");
    expect(strong.outreachPitch).toContain("Demo Fresher");

    const trap = analyzeJobMatch(baseCandidate, {
      ...baseJob,
      title: "Junior Java Backend Developer",
      location: "Bengaluru, Karnataka",
      workMode: "ONSITE",
      eligibleBatches: [2024],
      requiredSkills: ["Java", "Spring Boot", "Kubernetes"],
      experienceLabel: "Entry Level",
      description: "Candidates must have minimum 2 years of production experience.",
    });
    expect(trap.fresherVerdict).toBe("HIDDEN_EXPERIENCE");
    expect(trap.matchScore).toBeLessThan(strong.matchScore);
    expect(trap.missingSkills).toEqual(["Java", "Spring Boot", "Kubernetes"]);
  });

  it("flags 1-3 year roles as CHECK_CAREFULLY", () => {
    const insight = analyzeJobMatch(baseCandidate, {
      ...baseJob,
      experienceLabel: "Early Career",
      description: "1-3 years of hands-on experience in React preferred.",
    });
    expect(insight.fresherVerdict).toBe("CHECK_CAREFULLY");
  });

  it("produces deterministic resume hashes independent of skill casing/order", () => {
    const h1 = computeResumeHash({
      ...baseCandidate,
      skills: ["react", "JS"],
    });
    const h2 = computeResumeHash({
      ...baseCandidate,
      skills: ["JavaScript", "React"],
    });
    const h3 = computeResumeHash({
      ...baseCandidate,
      graduationYear: 2026,
    });
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});