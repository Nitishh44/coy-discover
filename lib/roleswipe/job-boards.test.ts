import { describe, expect, it } from "vitest";
import {
  classifyExperience,
  detectWorkMode,
  htmlToPlainText,
  isIndiaLocation,
  parseAshbyJobs,
  parseGreenhouseJobs,
  parseLeverJobs,
  type LiveJobBoardConfig,
} from "./job-boards";

const GREENHOUSE_BOARD: LiveJobBoardConfig = {
  provider: "greenhouse",
  slug: "acme",
  company: "Acme",
  tagline: "Developer tools",
};

const ASHBY_BOARD: LiveJobBoardConfig = {
  provider: "ashby",
  slug: "nova",
  company: "Nova AI",
  tagline: "AI infrastructure",
};

const LEVER_BOARD: LiveJobBoardConfig = {
  provider: "lever",
  slug: "pulse",
  company: "Pulse",
  tagline: "Cloud SaaS",
};

describe("job-boards helpers", () => {
  it("decodes Greenhouse HTML-encoded markup into clean plain text", () => {
    const raw =
      "&lt;p&gt;Build &amp;amp; ship APIs.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;React &amp; TypeScript&lt;/li&gt;&lt;/ul&gt;";
    const result = htmlToPlainText(raw);
    expect(result).toContain("Build & ship APIs.");
    expect(result).toContain("- React & TypeScript");
    expect(result).not.toContain("<p>");
    expect(result).not.toContain("&lt;");
  });

  it("matches India locations without false positives like Indiana", () => {
    expect(isIndiaLocation(["Bengaluru, India"])).toBe(true);
    expect(isIndiaLocation(["Remote - India"])).toBe(true);
    expect(isIndiaLocation(["Pune, Maharashtra"])).toBe(true);
    expect(isIndiaLocation(["Indiana, USA"])).toBe(false);
    expect(isIndiaLocation(["Indianapolis, IN"])).toBe(false);
    expect(isIndiaLocation(["San Francisco, CA"])).toBe(false);
  });

  it("detects work mode from workplaceType and location fallback", () => {
    expect(detectWorkMode("Hybrid", "Bengaluru, India", "SWE")).toBe("HYBRID");
    expect(detectWorkMode(null, "Remote - India", "Backend Dev")).toBe("REMOTE");
    expect(detectWorkMode("OnSite", "Pune, India", "QA Engineer")).toBe(
      "ONSITE",
    );
  });

  it("flags hidden experience and skips senior titles", () => {
    const senior = classifyExperience("Senior Software Engineer", "5+ yrs");
    expect(senior.skip).toBe(true);

    const hidden = classifyExperience(
      "Associate Software Engineer",
      "Requirements: 3+ years of experience building web apps.",
    );
    expect(hidden.skip).toBe(false);
    expect(hidden.isFresherFriendly).toBe(false);
    expect(hidden.hiddenExpFlag).toBe(true);

    const fresher = classifyExperience(
      "Software Engineer Intern",
      "0-1 years experience in JavaScript and SQL.",
    );
    expect(fresher.skip).toBe(false);
    expect(fresher.isFresherFriendly).toBe(true);
    expect(fresher.experienceLabel).toBe("Internship");
  });
});

describe("job-board parsers", () => {
  it("parses Greenhouse India early-career roles and extracts skills", () => {
    const parsed = parseGreenhouseJobs(
      {
        jobs: [
          {
            id: 101,
            title: "Software Engineer I - Frontend",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/101",
            location: { name: "Bengaluru, India" },
            first_published: "2026-12-20T10:00:00Z",
            content:
              "&lt;p&gt;0-2 years of experience with React, TypeScript, and Next.js.&lt;/p&gt;",
          },
          {
            id: 102,
            title: "Senior Staff Engineer",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/102",
            location: { name: "Bengaluru, India" },
            content: "&lt;p&gt;10+ years experience.&lt;/p&gt;",
          },
          {
            id: 103,
            title: "Software Engineer I",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/103",
            location: { name: "Indianapolis, IN" },
            content: "&lt;p&gt;React and Node.js&lt;/p&gt;",
          },
        ],
      },
      GREENHOUSE_BOARD,
    );

    expect(parsed.rawCount).toBe(3);
    expect(parsed.jobs).toHaveLength(1);
    expect(parsed.jobs[0].externalId).toBe("greenhouse:acme:101");
    expect(parsed.jobs[0].source).toBe("ATS_SYNC");
    expect(parsed.jobs[0].requiredSkills.length).toBeGreaterThan(0);
  });

  it("skips unlisted Ashby jobs and reads secondary India locations", () => {
    const parsed = parseAshbyJobs(
      {
        jobs: [
          {
            id: "ash-1",
            title: "Frontend Developer",
            location: "San Francisco, CA",
            secondaryLocations: [{ location: "Bengaluru, India" }],
            workplaceType: "Hybrid",
            applyUrl: "https://jobs.ashbyhq.com/nova/ash-1/application",
            isListed: true,
            publishedAt: "2026-12-21T09:00:00Z",
            descriptionPlain:
              "0-2 years experience in TypeScript, React, and Tailwind CSS.",
          },
          {
            id: "ash-2",
            title: "Backend Developer",
            location: "Bengaluru, India",
            applyUrl: "https://jobs.ashbyhq.com/nova/ash-2/application",
            isListed: false,
            descriptionPlain: "Node.js and PostgreSQL.",
          },
        ],
      },
      ASHBY_BOARD,
    );

    expect(parsed.rawCount).toBe(2);
    expect(parsed.jobs).toHaveLength(1);
    expect(parsed.jobs[0].location).toBe("Bengaluru, India");
    expect(parsed.jobs[0].workMode).toBe("HYBRID");
  });

  it("parses Lever postings and combines list sections", () => {
    const parsed = parseLeverJobs(
      [
        {
          id: "lev-1",
          text: "Associate QA Engineer",
          hostedUrl: "https://jobs.lever.co/pulse/lev-1",
          createdAt: 1766000000000,
          workplaceType: "remote",
          categories: { location: "Pune, India" },
          descriptionPlain: "Test web applications with SQL and JavaScript.",
          lists: [
            {
              text: "Requirements",
              content: "<li>0-1 years of experience</li><li>Git and REST APIs</li>",
            },
          ],
        },
      ],
      LEVER_BOARD,
    );

    expect(parsed.rawCount).toBe(1);
    expect(parsed.jobs).toHaveLength(1);
    expect(parsed.jobs[0].workMode).toBe("REMOTE");
    expect(parsed.jobs[0].description).toContain("Requirements");
    expect(parsed.jobs[0].postedAt).toBeInstanceOf(Date);
  });
});