import { describe, expect, it } from "vitest";
import { accountNameProblem, fittingAccountName, MAX_ACCOUNT_NAME_LENGTH } from "./account-name";

const LONGEST = "a".repeat(MAX_ACCOUNT_NAME_LENGTH);

describe("accountNameProblem", () => {
  it("takes names of any script on one line", () => {
    for (const name of ["Ada Lovelace", " Ada\n", "Анна-Мария", "山田 太郎", LONGEST]) {
      expect(accountNameProblem(name)).toBeUndefined();
    }
  });

  it("refuses empty and long names, and any kind of line break", () => {
    expect(accountNameProblem(" \n")).toBe("Write a name.");
    expect(accountNameProblem(`${LONGEST}a`)).toMatch(/200 characters/);
    for (const name of ["Ada\nHi", "Ada\r\nHi", "Ada\u2028Hi", "Ada\u2029Hi", "Ada\u0085Hi"]) {
      expect(accountNameProblem(name)).toMatch(/one line/);
    }
  });
});

describe("fittingAccountName", () => {
  it("puts a name on one line and cuts it", () => {
    expect(fittingAccountName(" Ada\r\n\r\nLovelace ")).toBe("Ada Lovelace");
    expect(fittingAccountName(`${LONGEST}a`)).toBe(LONGEST);
  });
});
