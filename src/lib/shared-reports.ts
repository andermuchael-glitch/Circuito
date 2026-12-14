const SUPABASE_URL = "https://buvvxwzhqfkberreqbrk.supabase.co";
const SUPABASE_KEY = "sb_publishable_tYL4tG01KbADZievXeOGpg_ExD1fP9c";
const SESSION_KEY = "circuito-supabase-session-v1";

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

function accessToken(): string {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) throw new Error("Entre na sua conta para compartilhar o relatório.");
  try {
    const session = JSON.parse(raw) as { access_token?: string; user?: { id?: string } };
    if (!session.access_token || !session.user?.id) {
      throw new Error("Sua sessão expirou. Entre novamente.");
    }
    return session.access_token;
  } catch {
    throw new Error("Sua sessão expirou. Entre novamente.");
  }
}

async function rpc<T>(name: string, body: Record<string, unknown>, authenticated: boolean): Promise<T> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${authenticated ? accessToken() : SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.message || result?.hint || "Não foi possível acessar o relatório compartilhado.");
  }
  return result as T;
}

export async function createSharedReport(payload: SharedReportPayload): Promise<{ token: string }> {
  const token = await rpc<string>("create_shared_report", { p_payload: payload }, true);
  if (!token || !/^[a-f0-9]{24}$/.test(token)) {
    throw new Error("O banco não retornou um código válido para o relatório.");
  }
  return { token };
}

export async function getSharedReport(token: string): Promise<SharedReportPayload | null> {
  if (!/^[a-f0-9]{24}$/.test(token)) return null;
  const rows = await rpc<Array<{ payload: SharedReportPayload }>>(
    "get_shared_report",
    { p_token: token },
    false,
  );
  return rows?.[0]?.payload ?? null;
}
