import { describe, expect, it } from "vitest";
import { knownUseCases, MOST_USE_CASES, USE_CASES, USE_CASE_IDS, useCaseName } from "./use-cases";

describe("the use cases an app can be tagged with", () => {
  it("are a short list the firm keeps, each with an ID that never shows", () => {
    expect(USE_CASES.map((item) => item.name)).toEqual([
      "Recruiting",
      "Client work",
      "Operations",
      "Alumni",
      "Marketing",
      "Training",
    ]);
    expect(USE_CASE_IDS).toEqual(USE_CASES.map((item) => item.id));
    expect(new Set(USE_CASE_IDS).size).toBe(USE_CASES.length);
    for (const id of USE_CASE_IDS) expect(id).toMatch(/^[a-z][a-z-]*$/);
    expect(MOST_USE_CASES).toBe(3);
  });

  it("are named by ID, and an ID that is not on the list has no name", () => {
    expect(useCaseName("client-work")).toBe("Client work");
    expect(useCaseName("sales")).toBeNull();
  });

  it("are kept once each, in the list's order, without the ones that are not on it", () => {
    expect(knownUseCases(["training", "sales", "recruiting", "training"])).toEqual([
      "recruiting",
      "training",
    ]);
    expect(knownUseCases()).toEqual([]);
  });
});
