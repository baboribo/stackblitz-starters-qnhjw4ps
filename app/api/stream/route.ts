export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const levels = ['info', 'warn', 'error'] as const;

const sources = ['shield', 'edge', 'origin', 'waf'];

export async function GET() {
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval>;
  let heartbeat: ReturnType<typeof setInterval>;
  const stream = new ReadableStream({
    start(controller) {
      const push = () => {
        const now = Date.now();
        const level = levels[Math.floor(Math.random() * levels.length)];
        const codePool = level === 'error' ? [429, 503, 504, 408] : [200, 202, 204];
        const code = codePool[Math.floor(Math.random() * codePool.length)];
        const payload = {
          id: `${now}-${Math.random().toString(16).slice(2, 6)}`,
          timestamp: now,
          level,
          source: sources[Math.floor(Math.random() * sources.length)],
          message:
            level === 'error'
              ? 'Adaptive defense throttled a burst request sequence.'
              : level === 'warn'
              ? 'Shield observed elevated SYN retries; enabling stricter posture.'
              : 'User traffic served from cache with shield insights.',
          code,
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      interval = setInterval(push, 900);
      push();

      heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
      }, 10_000);

      controller.enqueue(encoder.encode('event: open\ndata: stream-started\n\n'));
    },
    cancel() {
      clearInterval(interval);
      clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      Connection: 'keep-alive',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
