import { z } from "zod";

import { harnessInspectionSchema } from "./harness-models.js";
import { harnessIdSchema } from "./ids.js";

export const REMOTE_HOST_PROTOCOL_MAJOR = 1 as const;

export const REMOTE_HOST_INSPECT_METHOD = "codexhost/host/inspect" as const;

const nonBlankTextSchema = z.string().refine((value) => value.trim().length > 0, {
  message: "Value must not be empty or whitespace",
});

export const remoteHostInspectParamsSchema = z
  .object({
    protocolMajor: z.literal(REMOTE_HOST_PROTOCOL_MAJOR),
    hostId: nonBlankTextSchema.max(1_024),
    cwd: nonBlankTextSchema.max(16_384).optional(),
  })
  .strict();

export type RemoteHostInspectParams = z.infer<typeof remoteHostInspectParamsSchema>;

export const remoteHostInspectionSchema = z.object({
  protocolMajor: z.literal(REMOTE_HOST_PROTOCOL_MAJOR),
  hostId: nonBlankTextSchema.max(1_024),
  harnesses: z.record(harnessIdSchema, harnessInspectionSchema),
});

export type RemoteHostInspection = z.infer<typeof remoteHostInspectionSchema>;
