import { z } from "zod";

export const deploymentNoticeSchema = z.object({
  phase: z.enum(["scheduled", "switching"]),
  expiresAt: z.number().int().positive(),
}).strict();
export type DeploymentNotice = z.infer<typeof deploymentNoticeSchema>;
