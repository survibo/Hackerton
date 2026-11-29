// Claude Messages API 호출. 도구 호출을 강제해서 스키마에 맞는 JSON만 돌려받는다.

const config = () => ({
  baseUrl: process.env.LLM_BASE_URL || 'https://api.anthropic.com',
  apiKey: process.env.LLM_API_KEY || process.env.BAZE_API_KEY || process.env.ANTHROPIC_API_KEY,
  model: process.env.LLM_MODEL || 'claude-haiku-5-5',
});

// 호출 수와 토큰 사용량 누계. 수집 스크립트가 끝날 때 비용을 확인하려고 센다.
const usage = { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
export const llmUsage = () => ({ ...usage });

interface StructuredRequest {
  system: string;
  user: string;
  toolName: string;
  inputSchema: object;
  timeoutMs?: number;
  maxTokens?: number;
}

/** @returns 스키마에 맞춘 도구 입력값 */
export async function extractStructured({ system, user, toolName, inputSchema, timeoutMs = 30_000, maxTokens = 1024 }: StructuredRequest): Promise<Record<string, any>> {
  const { baseUrl, apiKey, model } = config();
  if (!apiKey) throw new Error('LLM API 키가 없습니다 (LLM_API_KEY)');

  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      // 도구 정의와 지시문은 호출마다 같다. 캐시해 두면 그 부분의 입력 비용이 1/10이 된다.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      tools: [{ name: toolName, description: '추출 결과를 기록한다.', input_schema: inputSchema }],
      tool_choice: { type: 'tool', name: toolName },
    }),
  });
  if (!response.ok) throw new Error(`LLM 호출 실패 ${response.status}: ${(await response.text()).slice(0, 200)}`);

  const body = await response.json();
  usage.calls += 1;
  usage.inputTokens += (body.usage?.input_tokens ?? 0) + (body.usage?.cache_creation_input_tokens ?? 0);
  usage.cachedInputTokens += body.usage?.cache_read_input_tokens ?? 0;
  usage.outputTokens += body.usage?.output_tokens ?? 0;

  const toolUse = body.content?.find((block: { type: string }) => block.type === 'tool_use');
  if (!toolUse) throw new Error('LLM 응답에 추출 결과가 없습니다');
  return toolUse.input;
}
