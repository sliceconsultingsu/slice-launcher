import { describe, expect, it } from "vitest";
import { linkedinAddress } from "./contracts";
import type { MemberDetails } from "./contracts";
import {
  BLANK_DETAILS,
  detailsAfter,
  inProfileOrder,
  jobDates,
  listedDetails,
  monthName,
  profileParts,
  sharedDetails,
  studiesLine,
} from "./profile-facts";
import { shortAddress } from "../people/about-cards";

const job = {
  title: "Summer analyst",
  employer: "Northwind Bank",
  kind: "Internship" as const,
  startMonth: "2025-06",
  endMonth: "2025-08",
  city: "",
  summary: "",
};
const details: MemberDetails = {
  ...BLANK_DETAILS,
  phone: "+1 (315) 555-0100",
  university: "Syracuse University",
  school: "Whitman School",
  major: "Finance",
  skills: ["Excel"],
  about: "I like messy data.",
  linkedin: "https://www.linkedin.com/in/person-example",
  experience: [{ ...job, fromAi: true }],
};

describe("a LinkedIn address", () => {
  it("is kept as LinkedIn's own address, however it was typed", () => {
    for (const typed of [
      "linkedin.com/in/person-example",
      "www.linkedin.com/in/person-example/",
      "http://linkedin.com/in/person-example",
      " https://uk.linkedin.com/in/person-example?trk=share#top ",
    ])
      expect(linkedinAddress(typed), typed).toBe("https://www.linkedin.com/in/person-example");
  });

  it("is refused when it leads anywhere else, or nowhere", () => {
    for (const typed of [
      "",
      "person-example",
      "https://example.test/in/person-example",
      "https://linkedin.com.example.test/in/person",
      "https://notlinkedin.com/in/person",
      "https://user@linkedin.com/in/person",
      "https://linkedin.com:8443/in/person",
      "ftp://linkedin.com/in/person",
      "https://linkedin.com/",
      "https://",
    ])
      expect(linkedinAddress(typed), typed).toBeNull();
  });

  it("is shown without what every address starts with", () => {
    expect(shortAddress("https://www.linkedin.com/in/person-example")).toBe(
      "linkedin.com/in/person-example",
    );
  });
});

describe("what is kept of a profile", () => {
  it("lists a current job before a past one that started the same month, and newer before older", () => {
    const order = inProfileOrder([
      { startMonth: "2024-01", endMonth: "2024-05" },
      { startMonth: "2025-06", endMonth: "2025-08" },
      { startMonth: "2025-06", endMonth: "" },
    ]);
    expect(order).toEqual([
      { startMonth: "2025-06", endMonth: "" },
      { startMonth: "2025-06", endMonth: "2025-08" },
      { startMonth: "2024-01", endMonth: "2024-05" },
    ]);
  });

  it("keeps the long parts a save leaves out, and nothing at all once everything is blank", () => {
    expect(detailsAfter(details, { ...BLANK_DETAILS, major: "Marketing" })).toEqual({
      ...BLANK_DETAILS,
      major: "Marketing",
      about: details.about,
      linkedin: details.linkedin,
      experience: details.experience,
    });
    expect(detailsAfter(undefined, BLANK_DETAILS)).toBeUndefined();
    expect(
      detailsAfter(details, { ...BLANK_DETAILS, about: "", linkedin: "", experience: [] }),
    ).toBeUndefined();
    // Any one part is enough to keep the record.
    expect(detailsAfter(undefined, { ...BLANK_DETAILS, linkedin: details.linkedin })).toEqual({
      ...BLANK_DETAILS,
      linkedin: details.linkedin,
    });
    expect(detailsAfter(undefined, { ...BLANK_DETAILS, about: "Hello." })).toMatchObject({
      about: "Hello.",
    });
  });

  it("is shared without the phone number and the AI marks, and listed without the long parts", () => {
    const shared = sharedDetails(details);
    expect(shared).not.toHaveProperty("phone");
    expect(shared.experience).toEqual([job]);
    expect(shared.about).toBe(details.about);
    expect(sharedDetails(BLANK_DETAILS)).not.toHaveProperty("experience");
    const listed = listedDetails(details);
    expect(listed).not.toHaveProperty("about");
    expect(listed).not.toHaveProperty("experience");
    expect(listed.phone).toBe(details.phone);
    // Neither changes what it was given.
    expect(details.experience![0].fromAi).toBe(true);
    expect(details.phone).toBe("+1 (315) 555-0100");
  });
});

describe("a profile in words", () => {
  it("says when a job ran", () => {
    expect(monthName("2026-06")).toBe("Jun 2026");
    expect(jobDates(job)).toBe("Jun 2025 to Aug 2025");
    expect(jobDates({ startMonth: "2026-01", endMonth: "" })).toBe("Jan 2026 to now");
  });

  it("puts studies on one line, leaving out what was not said", () => {
    expect(studiesLine(details)).toBe("Finance, Whitman School, Syracuse University");
    expect(studiesLine({ ...details, school: "" })).toBe("Finance, Syracuse University");
    expect(studiesLine(BLANK_DETAILS)).toBe("");
  });

  it("says which parts are filled in", () => {
    expect(profileParts(details).every((part) => part.filled)).toBe(true);
    expect(profileParts(undefined).map((part) => part.filled)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(
      profileParts({ ...BLANK_DETAILS, school: "Whitman School" })
        .filter((part) => part.filled)
        .map((part) => part.name),
    ).toEqual(["Studies"]);
  });
});
