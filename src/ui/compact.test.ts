import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COMPACT } from "./compact";

describe("compact layout", () => {
  it("styles.css changes at the same sizes as the components", () => {
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    expect(css).toContain(`@media ${COMPACT} {`);
  });
});
