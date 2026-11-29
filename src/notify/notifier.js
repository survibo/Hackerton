// 알림 채널. 채널은 { name, send(alert) } 형태이며, 여기에 추가하면 함께 발송된다.
// alert: { title, message, url }

const ntfyChannel = (topic) => ({
  name: 'ntfy',
  async send({ title, message, url }) {
    const response = await fetch(process.env.NTFY_SERVER ?? 'https://ntfy.sh', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic, title, message, click: url, priority: 4, tags: ['moneybag'] }),
    });
    if (!response.ok) throw new Error(`ntfy 발송 실패 ${response.status}`);
  },
});

export function createNotifier() {
  const channels = [];
  if (process.env.NTFY_TOPIC) channels.push(ntfyChannel(process.env.NTFY_TOPIC));

  return {
    channelNames: channels.map((channel) => channel.name),
    /** 모든 채널로 발송하고, 채널별 성공 여부를 돌려준다. 한 채널의 실패가 다른 채널을 막지 않는다. */
    async send(alert) {
      const results = await Promise.allSettled(channels.map((channel) => channel.send(alert)));
      return results.map((result, index) => ({
        channel: channels[index].name,
        ok: result.status === 'fulfilled',
        error: result.reason?.message,
      }));
    },
  };
}
