// @vitest-environment jsdom

import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { BrandMark } from "./brand-mark";

afterEach(cleanup);

describe("BrandMark", () => {
  it("renders the selected K trace icon instead of a text block", () => {
    const { container } = render(<BrandMark />);
    const mark = container.querySelector(".brand-mark");
    const svg = mark?.querySelector("svg");

    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.textContent).toBe("");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 512 512");
    expect(svg?.querySelector('circle[cx="442"][cy="96"]')).not.toBeNull();
  });
});
