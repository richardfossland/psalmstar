import { expect, it } from "vitest";
import { PROTOCOL_VERSION } from "@psalmstar/protocol";

it("vert kan importere protokollen", () => {
  expect(PROTOCOL_VERSION).toBeGreaterThan(0);
});
