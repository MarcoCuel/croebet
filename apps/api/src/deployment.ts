import { readFile } from "node:fs/promises";
import { deploymentNoticeSchema, type DeploymentNotice } from "@croebet/shared";

export async function deploymentNotice(file?: string): Promise<DeploymentNotice | null> {
  if (!file) return null;
  try {
    const notice = deploymentNoticeSchema.parse(JSON.parse(await readFile(file, "utf8")));
    return notice.expiresAt > Date.now() ? notice : null;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw new Error("Não foi possível consultar a atualização.");
  }
}
