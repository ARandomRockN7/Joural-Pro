import { describe, expect, it } from "vitest";
import { deleteDraft, getDraft, saveDraft } from "../lib/drafts";

describe("cloud drafts", () => {
  it("isolates owners and loses access after delete", async () => {
    const id = `cloud:test:${Date.now()}`;
    await saveDraft("user:a", id, { body: "private" });
    expect(await getDraft("user:b", id)).toBeNull();
    expect((await getDraft("user:a", id))?.payload).toEqual({ body: "private" });
    expect(await deleteDraft("user:a", id)).toBe(true);
    expect(await getDraft("user:a", id)).toBeNull();
  });
});
