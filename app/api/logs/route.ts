export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

type LogEntry = {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  message: string;
  code: number;
  source: string;
};

const buildLogs = (): LogEntry[] => {
  const now = Date.now();
  return Array.from({ length: 12 }).map((_, idx) => {
    const level = idx % 5 === 0 ? 'error' : idx % 3 === 0 ? 'warn' : 'info';
    const codes = level === 'error' ? [429, 503, 504, 408] : [200, 204, 202];
    const code = codes[idx % codes.length];
    return {
      id: `${now - idx * 2000}-${idx}`,
      timestamp: now - idx * 5000,
      level,
      message:
        level === 'error'
          ? 'Origin returned defensive response under pressure.'
          : level === 'warn'
          ? 'Shield latency elevated while absorbing pulses.'
          : 'User request served with cached object.',
      code,
      source: level === 'error' ? 'origin' : 'shield',
    };
  });
};

export async function GET() {
  return NextResponse.json({ logs: buildLogs() }, { status: 200 });
}
