import { describe, expect, it } from "vitest";

import {
  harnessIdSchema,
  REMOTE_HOST_INSPECT_METHOD,
  REMOTE_HOST_PROTOCOL_MAJOR,
  remoteHostInspectionSchema,
  remoteHostInspectParamsSchema,
} from "@codexhost/shared-contracts";

const piHarnessId = harnessIdSchema.parse("pi");

const validInspection = remoteHostInspectionSchema.parse({
  protocolMajor: REMOTE_HOST_PROTOCOL_MAJOR,
  hostId: "host-123",
  harnesses: {
    pi: {
      status: "ready",
      catalog: {
        models: [{ ref: { id: "pi-model-v1.primary" }, label: "Primary" }],
        thinkingOptions: [{ id: "off", label: "Off" }],
      },
      capabilities: {
        configuration: {
          selectModel: true,
          selectThinkingOption: true,
          selectPermissionMode: false,
        },
        history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
      },
    },
  },
});

describe("remote-host contract", () => {
  it("exports protocol constants", () => {
    expect(REMOTE_HOST_PROTOCOL_MAJOR).toBe(1);
    expect(REMOTE_HOST_INSPECT_METHOD).toBe("codexhost/host/inspect");
  });

  it("accepts a valid protocol-1 request with optional cwd", () => {
    expect(
      remoteHostInspectParamsSchema.parse({
        protocolMajor: 1,
        hostId: "host-123",
      }),
    ).toEqual({ protocolMajor: 1, hostId: "host-123" });

    expect(
      remoteHostInspectParamsSchema.parse({
        protocolMajor: 1,
        hostId: "host-123",
        cwd: "/remote/project",
      }),
    ).toEqual({ protocolMajor: 1, hostId: "host-123", cwd: "/remote/project" });
  });

  it("rejects an empty host ID", () => {
    expect(remoteHostInspectParamsSchema.safeParse({ protocolMajor: 1, hostId: "" }).success).toBe(
      false,
    );
    expect(
      remoteHostInspectParamsSchema.safeParse({ protocolMajor: 1, hostId: "   " }).success,
    ).toBe(false);
  });

  it("rejects a missing or wrong protocol major", () => {
    expect(remoteHostInspectParamsSchema.safeParse({ hostId: "host-123" }).success).toBe(false);
    expect(
      remoteHostInspectParamsSchema.safeParse({ protocolMajor: 2, hostId: "host-123" }).success,
    ).toBe(false);
    expect(
      remoteHostInspectParamsSchema.safeParse({ protocolMajor: "1", hostId: "host-123" }).success,
    ).toBe(false);
  });

  it("accepts a valid protocol-1 response", () => {
    const parsed = remoteHostInspectionSchema.parse(validInspection);
    expect(parsed.protocolMajor).toBe(1);
    expect(parsed.hostId).toBe("host-123");
    expect(parsed.harnesses[piHarnessId]?.status).toBe("ready");
  });

  it("rejects a malformed harness result", () => {
    const malformed = {
      ...validInspection,
      harnesses: {
        [harnessIdSchema.parse("pi")]: {
          status: "ready",
          catalog: {
            models: [{ ref: { id: "" }, label: "" }],
            thinkingOptions: [],
          },
          capabilities: {
            configuration: {
              selectModel: true,
              selectThinkingOption: true,
              selectPermissionMode: false,
            },
            history: { fork: true, forkAcrossCwd: true, rollbackLastTurn: false },
          },
        },
      },
    };
    expect(remoteHostInspectionSchema.safeParse(malformed).success).toBe(false);
  });

  it("accepts unknown response fields for forward compatibility", () => {
    const extended = { ...validInspection, futureField: { keep: true } };
    const parsed = remoteHostInspectionSchema.parse(extended);
    expect(parsed.protocolMajor).toBe(1);
    expect(parsed.hostId).toBe("host-123");
    expect(parsed.harnesses[piHarnessId]?.status).toBe("ready");
  });
});
