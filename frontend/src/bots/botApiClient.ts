import type {
  BinanceCredentialsStatus,
  BotBinanceMarketType,
  BotExecutionLog,
  BotStrategyConfig,
} from '@candletracker/shared';

export interface BinanceTestResponse {
  ok: boolean;
  endpoint: string;
  marketType: BotBinanceMarketType;
  testnet: boolean;
  message: string;
  balances?: Array<{ asset: string; free: string }>;
}

export async function fetchBots(): Promise<BotStrategyConfig[]> {
  const res = await fetch('/api/bots');
  if (!res.ok) throw new Error(`Failed loading bots (${res.status})`);
  return (await res.json()) as BotStrategyConfig[];
}

export async function createBot(
  input: Partial<BotStrategyConfig>
): Promise<BotStrategyConfig> {
  const res = await fetch('/api/bots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`Failed creating bot (${res.status})`);
  return (await res.json()) as BotStrategyConfig;
}

export async function saveBot(bot: BotStrategyConfig): Promise<BotStrategyConfig> {
  const res = await fetch(`/api/bots/${encodeURIComponent(bot.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bot),
  });
  if (!res.ok) throw new Error(`Failed saving bot (${res.status})`);
  return (await res.json()) as BotStrategyConfig;
}

export async function deleteBot(id: string): Promise<void> {
  const res = await fetch(`/api/bots/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Failed deleting bot (${res.status})`);
  }
}

export async function fetchBotExecutions(
  botId?: string,
  limit = 150
): Promise<BotExecutionLog[]> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (botId) qs.set('botId', botId);
  const res = await fetch(`/api/bots/executions?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed loading executions (${res.status})`);
  return (await res.json()) as BotExecutionLog[];
}

export async function testBotWebhook(
  bot: BotStrategyConfig
): Promise<BotExecutionLog> {
  const res = await fetch(`/api/bots/${encodeURIComponent(bot.id)}/test-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bot),
  });
  if (!res.ok) throw new Error(`Webhook test request failed (${res.status})`);
  return (await res.json()) as BotExecutionLog;
}

export async function fetchBinanceCredentialsStatus(): Promise<BinanceCredentialsStatus> {
  const res = await fetch('/api/bots/credentials/binance');
  if (!res.ok) throw new Error(`Failed reading credentials status (${res.status})`);
  return (await res.json()) as BinanceCredentialsStatus;
}

export async function saveBinanceCredentialsApi(input: {
  apiKey: string;
  apiSecret: string;
  testnet: boolean;
}): Promise<BinanceCredentialsStatus> {
  const res = await fetch('/api/bots/credentials/binance', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Failed saving Binance keys (${res.status})`);
  }
  return (await res.json()) as BinanceCredentialsStatus;
}

export async function deleteBinanceCredentialsApi(): Promise<void> {
  const res = await fetch('/api/bots/credentials/binance', {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed deleting Binance keys (${res.status})`);
}

export async function testBinanceConnectionApi(
  marketType: BotBinanceMarketType,
  testnet: boolean
): Promise<BinanceTestResponse> {
  const res = await fetch('/api/bots/credentials/binance/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ marketType, testnet }),
  });
  if (!res.ok) throw new Error(`Connection test failed (${res.status})`);
  return (await res.json()) as BinanceTestResponse;
}
