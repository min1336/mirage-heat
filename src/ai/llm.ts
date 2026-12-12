/**
 * Optional bring-your-own-key dialogue. The game is fully playable with no key
 * and no network: this module is only used when the player switches it on in
 * Settings and pastes an OpenAI-compatible endpoint + key. The key stays in the
 * browser (localStorage) and is sent nowhere except the endpoint the player
 * typed. `llmLine` fails closed and the caller falls back to the local persona
 * engine.
 */

export interface LlmConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  apiKey: string;
  /** ms before we give up and use the local line */
  timeoutMs: number;
}

export const DEFAULT_LLM: LlmConfig = {
  enabled: false,
  endpoint: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: '',
  timeoutMs: 6000,
};

const SYSTEM = `You are the in-game radio and fixer of MIRAGE HEAT, a neon-noir driving game.
Write ONE short line of dialogue (max 22 words) for the given speaker pool and event.
Hard rules: stay in the fiction, never mention being an AI or a model, no slurs, no sexual content,
no real brands, no GTA or Rockstar references. Use at most one line, no quotes, no speaker prefix.`;

export async function llmLine(config: LlmConfig, brief: string): Promise<string | null> {
  if (!config.enabled || !config.apiKey || !config.endpoint || !config.model) return null;
  const base = config.endpoint.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1500, config.timeoutMs));
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.95,
        max_tokens: 60,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: brief },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return text.replace(/^["'`]|["'`]$/g, '').slice(0, 240);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
