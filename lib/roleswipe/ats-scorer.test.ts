import { describe, expect, it } from "vitest";
import { scoreResumeAts } from "./ats-scorer";

const STRONG_RESUME = `
Nitish Gupta
Email: dev@example.com | Phone: +91 9876543210 | github.com/dev

Summary
Final-year BCA student building full-stack web apps with React, TypeScript, and PostgreSQL.

Education
BCA (IT), IES University Bhopal (2027)

Experience
Software Developer Intern
- Built REST APIs with Node.js and PostgreSQL serving 500+ users.
- Optimized database queries, reducing response latency by 40% to 120ms.

Projects
RoleSwipe Job Discovery
- Developed Next.js and TypeScript dashboard and deployed CI checks.
- Implemented automated tests that improved release stability 3x.

Skills
React, TypeScript, Next.js, Node.js, PostgreSQL, SQL, Git, REST APIs

Certifications
Programming in Java - NPTEL
`;

describe("scoreResumeAts", () => {
  it("scores a structured resume strongly against a matching JD", () => {
    const result = scoreResumeAts({
      resumeText: STRONG_RESUME,
      jobDescription:
        "Hiring a Full Stack Engineer with React, TypeScript, PostgreSQL, Docker, and Git experience.",
      pageCount: 1,
    });

    expect(result.overallScore).toBeGreaterThanOrEqual(75);
    expect(result.matchedKeywords).toEqual(
      expect.arrayContaining(["React", "TypeScript", "PostgreSQL", "Git"]),
    );
    expect(result.missingKeywords).toContain("Docker");
    expect(result.detectedSections).toEqual(
      expect.arrayContaining([
        "contact",
        "education",
        "experience",
        "projects",
        "skills",
      ]),
    );
    expect(result.missingSections).toHaveLength(0);
    expect(result.engineVersion).toBe("ats-v1");
  });

  it("flags missing sections and low score for a weak resume", () => {
    const result = scoreResumeAts({
      resumeText: "I want a software job. I know HTML and CSS.",
      pageCount: 1,
    });

    expect(result.overallScore).toBeLessThan(50);
    expect(result.missingSections).toEqual(
      expect.arrayContaining(["education", "projects", "skills"]),
    );
    expect(result.suggestions.length).toBeGreaterThan(0);
  });

  it("uses targetRole skill presets when no JD is pasted", () => {
    const result = scoreResumeAts({
      resumeText: "Frontend dev with React, JavaScript, HTML, CSS. Contact: a@b.com",
      targetRole: "Frontend Developer",
    });

    expect(result.jdTextHash).toBe("");
    expect(result.matchedKeywords).toEqual(
      expect.arrayContaining(["React", "JavaScript"]),
    );
    expect(result.missingKeywords).toContain("TypeScript");
  });

  it("normalizes whitespace and case when hashing JD text", () => {
    const first = scoreResumeAts({
      resumeText: STRONG_RESUME,
      jobDescription: "React   TypeScript\nPostgreSQL",
    });
    const second = scoreResumeAts({
      resumeText: STRONG_RESUME,
      jobDescription: "react typescript postgresql",
    });

    expect(first.jdTextHash).toBe(second.jdTextHash);
    expect(first.resumeHash).toBe(second.resumeHash);
  });
});