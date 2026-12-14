import { randomBytes } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

export type SharedReportPayload = {
  versao: number;
  geradoEm: number;
  inicio: number;
  fim: number;
  periodo: string;
  comandas: Array<{ numero: string; data: number; valor: number; quantidade: number }>;
  dias: Array<{ data: string; taxas: number; entregas: number; comandas: number }>;
  arrancadas: Array<{ data: string; valor: number }>;
};

function validatePayload(value: unknown): SharedReportPayload {
  if (!value || typeof value !== "object") throw new Error("Relatório inválido.");
  const p = value as SharedReportPayload;
  if (p.versao !== 1 || !Array.isArray(p.comandas) || !Array.isArray(p.dias) || !Array.isArray(p.arrancadas)) {
    throw new Error("Formato de relatório inválido.");
  }
  if (!Number.isFinite(p.inicio) || !Number.isFinite(p.fim) || p.fim <= p.inicio) {
    throw new Error("Período do relatório inválido.");
  }
  if (p.comandas.length > 5000 || p.dias.length > 370 || p.arrancadas.length > 370) {
    throw new Error("O relatório excede o limite permitido.");
  }
  for (const item of p.comandas) {
    if (typeof item.numero !== "string" || item.numero.length > 80 ||
      !Number.isFinite(item.data) || !Number.isFinite(item.valor) ||
      !Number.isFinite(item.quantidade) || item.valor < 0 || item.quantidade < 0) {
      throw new Error("Há uma comanda inválida no relatório.");
    }
  }
  return p;
}

export const createSharedReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((data: { payload: unknown }) => data)
  .handler(async ({ data, context }) => {
    const payload = validatePayload(data.payload);
    const token = randomBytes(12).toString("hex");
    const sql = await getSql();
    await sql`INSERT INTO shared_reports (token, user_id, payload, expires_at)
      VALUES (${token}, ${context.userId}, ${JSON.stringify(payload)}::jsonb, NOW() + INTERVAL '180 days')`;
    return { token };
  });

export const getSharedReport = createServerFn({ method: "GET" })
  .inputValidator((data: { token: string }) => data)
  .handler(async ({ data }) => {
    if (!/^[a-f0-9]{24}$/.test(data.token)) return null;
    const sql = await getSql();
    const rows = await sql<{ payload: SharedReportPayload }>`SELECT payload
      FROM shared_reports
      WHERE token = ${data.token} AND expires_at > NOW()
      LIMIT 1`;
    return rows[0]?.payload ?? null;
  });
