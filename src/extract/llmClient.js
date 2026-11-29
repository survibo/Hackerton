// Claude Messages API 호출. 도구 호출을 강제해서 스키마에 맞는 JSON만 돌려받는다.

const config = () => ({
  baseUrl: process.env.LLM_BASE_URL ?? 'https://api.anthropic.com',
  apiKey: process.env.BAZE_API_KEY ?? process.env.ANTHROPIC_API_KEY,
  model: process.env.LLM_MODEL ?? 'claude-haiku-5-5',
});

export const isLlmConfigured = () => Boolean(config().apiKey);

/**
 * @param {{system: string, user: string, toolName: string, inputSchema: object, timeoutMs?: number}} request
 * @returns {Promise<object>} 스키마에 맞춘 도구 입력값
 */
export async function extractStructured({ system, user, toolName, inputSchema, timeoutMs = 30_000 }) {
  const { baseUrl, apiKey, model } = config();
  if (!apiKey) throw new Error('LLM API 키가 없습니다 (BAZE_API_KEY)');

  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system,
      messages: [{ role: 'user', content: user }],
      tools: [{ name: toolName, description: '추출 결과를 기록한다.', input_schema: inputSchema }],
      tool_choice: { type: 'tool', name: toolName },
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM 호출 실패 ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  const body = await response.json();
  const toolUse = body.content?.find((block) => block.type === 'tool_use');
  if (!toolUse) throw new Error('LLM 응답에 추출 결과가 없습니다');
  return toolUse.input;
}
