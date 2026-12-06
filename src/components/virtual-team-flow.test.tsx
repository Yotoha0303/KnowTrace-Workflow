// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SensitiveAIRouteGate } from "./virtual-team-flow";

afterEach(() => cleanup());

describe("SensitiveAIRouteGate", () => {
  it("shows a risk acknowledgement checkbox for untrusted relays", () => {
    const onConfirmedChange = vi.fn();
    render(
      <SensitiveAIRouteGate
        confirmed={false}
        destinationLabel="自定义 API（BG bot Luna · bansos.gratis）"
        onConfirmedChange={onConfirmedChange}
        trust="untrusted_relay"
      />,
    );

    const checkbox = screen.getByLabelText(/我已知道风险，确认本次将内容发送到/);
    fireEvent.click(checkbox);
    expect(onConfirmedChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/到 AI 配置确认线路可信/)).toBeNull();
  });
});
