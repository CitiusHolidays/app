/**
 * Contract check against the website backend, read-only. Set CITIUS_WEBSITE_DIR to a checkout of
 * CitiusHolidays/website to run it; without it the suite is skipped.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { staffFunctionManifest } from "./functions";
import {
  EXPENSE_CURRENCIES,
  MAX_PART_UPLOAD_BYTES,
  PART_UPLOAD_ERRORS,
  UPLOAD_ID_HEADER,
  UPLOAD_PART_HEADER,
  UPLOAD_PART_PATH,
} from "./types";

const websiteDir = process.env.CITIUS_WEBSITE_DIR;
const describeWithWebsite = websiteDir ? describe : describe.skip;

describeWithWebsite("staff API contract with the website backend", () => {
  const convexDir = join(websiteDir ?? "", "convex");
  const generatedApi = websiteDir ? readFileSync(join(convexDir, "_generated/api.d.ts"), "utf8") : "";

  it.each(staffFunctionManifest.map((fn) => [`${fn.module}:${fn.name}`, fn] as const))(
    "%s is a public %s in the generated API",
    (_path, fn) => {
      expect(generatedApi).toContain(`"${fn.module}": typeof`);
      const source = readFileSync(join(convexDir, `${fn.module}.ts`), "utf8");
      const declaration = new RegExp(`export const ${fn.name}\\s*=\\s*${fn.kind}\\(`);
      expect(source).toMatch(declaration);
    }
  );

  it("gets each traveller's scan file type from the field passport list", () => {
    // The roster offers Passport only for types the app can show, so the type must be there.
    const source = readFileSync(join(convexDir, "crm/fieldPassports.ts"), "utf8");
    const list = source.slice(source.indexOf("export const listFieldPassports"));
    const returns = list.slice(list.indexOf("returns:"), list.indexOf("});"));
    expect(returns).toMatch(/mimeType: v\.union\(v\.string\(\), v\.null\(\)\)/);
  });

  it("takes a receipt in parts where and how the app sends it, and answers in the words the app knows", () => {
    const routes = readFileSync(join(convexDir, "http.ts"), "utf8");
    expect(routes).toMatch(new RegExp(`handler: uploadPart, method: "POST", path: "${UPLOAD_PART_PATH}"`));
    const handler = readFileSync(join(convexDir, "partUploadHttp.ts"), "utf8");
    for (const header of [UPLOAD_ID_HEADER, UPLOAD_PART_HEADER]) {
      expect(handler).toContain(`request.headers.get("${header.toLowerCase()}")`);
    }
    expect(handler).toContain("{ stored: true }");
    const limits = readFileSync(join(convexDir, "lib/partUploads.ts"), "utf8");
    const largest = limits.match(/MAX_PART_UPLOAD_BYTES = (\d+) \* (\d+) \* (\d+);/)?.slice(1).map(Number);
    expect(largest?.reduce((product, factor) => product * factor, 1)).toBe(MAX_PART_UPLOAD_BYTES);
    const words = limits.match(
      /PART_UPLOAD_ERRORS = \{([\s\S]*?)\} as const/
    );
    const serverWords = Object.fromEntries(
      [...(words?.[1] ?? "").matchAll(/(\w+): "([A-Z_]+)"/g)].map((match) => [match[1], match[2]])
    );
    expect(serverWords).toEqual(PART_UPLOAD_ERRORS);

    const answers = readFileSync(join(convexDir, "lib/partUploadValidators.ts"), "utf8");
    const states = (from: string) =>
      [...answers.slice(answers.indexOf(from)).split(";")[0]!.matchAll(/state: v\.literal\("(\w+)"\)/g)].map((match) => match[1]);
    expect(states("hasReceiptValidator =")).toEqual(["hasReceipt"]);
    expect(states("startedPartUploadValidator =")).toEqual(["open", "finished"]);
    expect(states("finishedPartUploadValidator =")).toEqual(["incomplete", "damaged", "finished"]);
  });

  it("offers the same expense currencies as the server validator", () => {
    const validators = readFileSync(join(convexDir, "crm/financeValidators.ts"), "utf8");
    const block = validators.match(/expenseCurrencyValidator = v\.union\(([\s\S]*?)\);/);
    const serverCurrencies = [...(block?.[1] ?? "").matchAll(/v\.literal\("([A-Z]{3})"\)/g)].map(
      (match) => match[1]
    );
    expect(serverCurrencies).toEqual([...EXPENSE_CURRENCIES]);
  });
});

describe("staff API manifest", () => {
  it("names each function once", () => {
    const paths = staffFunctionManifest.map((fn) => `${fn.module}:${fn.name}`);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("covers the field API and lists trips through the tour manager's own assignments", () => {
    const paths = staffFunctionManifest.map((fn) => `${fn.kind} ${fn.module}:${fn.name}`);
    expect(paths).toEqual(
      expect.arrayContaining([
        "query crm/jobCards:listMyAssignedPage",
        "mutation crm/fieldSync:pushHeadcountStop",
        "mutation crm/fieldSync:recordAnnouncement",
        "query crm/fieldPassports:listFieldPassports",
        "action crm/fieldPassportActions:getFieldPassportFile",
        "mutation crm/activity:markNotificationRead",
      ])
    );
    // The general Job Card list would show a tour manager every trip they can see, not theirs.
    expect(paths).not.toContain("query crm/jobCards:listPage");
  });

  it("records a server permission check for every function", () => {
    for (const fn of staffFunctionManifest) {
      expect(fn.serverCheck.length).toBeGreaterThan(10);
    }
  });
});
