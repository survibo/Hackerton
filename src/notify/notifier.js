// 알림 채널. 채널은 { name, canSend(recipient), send(alert, recipient) } 형태이며, 여기에 추가하면 함께 발송된다.
// alert: { title, message, url }   recipient: 구독자 ({ ntfyTopic, ... })

const ntfyChannel = {
  name: 'ntfy',
  canSend: (recipient) => Boolean(recipient.ntfyTopic),
  async send({ title, message, url }, recipient) {
    const response = await fetch(process.env.NTFY_SERVER ?? 'https://ntfy.sh', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: recipient.ntfyTopic, title, message, click: url, priority: 4, tags: ['moneybag'] }),
    });
    if (!response.ok) throw new Error(`ntfy 발송 실패 ${response.status}`);
  },
};

export function createNotifier(channels = [ntfyChannel]) {
  return {
    channelNames: channels.map((channel) => channel.name),
    /** 받는 사람이 쓸 수 있는 모든 채널로 발송하고, 채널별 성공 여부를 돌려준다. 한 채널의 실패가 다른 채널을 막지 않는다. */
    async send(alert, recipient) {
      const usable = channels.filter((channel) => channel.canSend(recipient));
      const results = await Promise.allSettled(usable.map((channel) => channel.send(alert, recipient)));
      return results.map((result, index) => ({
        channel: usable[index].name,
        ok: result.status === 'fulfilled',
        error: result.reason?.message,
      }));
    },
  };
}
