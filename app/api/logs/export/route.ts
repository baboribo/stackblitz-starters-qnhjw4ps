export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';

const sampleLogs = () => {
  const now = Date.now();
  return Array.from({ length: 10 }).map((_, index) => ({
    id: `${now - index * 1000}-${index}`,
    timestamp: now - index * 1000,
    level: index % 4 === 0 ? 'error' : index % 3 === 0 ? 'warn' : 'info',
    source: index % 2 === 0 ? 'shield' : 'origin',
    code: index % 4 === 0 ? 503 : 200,
    message:
      index % 4 === 0
        ? 'Queued requests exceeded capacity; shedding connections.'
        : 'Request handled with current shield posture.',
  }));
};

const toCsv = (entries: ReturnType<typeof sampleLogs>) => {
  const header = 'timestamp,level,source,code,message\n';
  const rows = entries
    .map((log) => `${new Date(log.timestamp).toISOString()},${log.level},${log.source},${log.code},"${log.message}"`)
    .join('\n');
  return header + rows;
};

export async function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get('format');
  const logs = sampleLogs();

  if (format === 'csv') {
    const csv = toCsv(logs);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="shield-logs.csv"',
      },
    });
  }

  return NextResponse.json({ logs }, { status: 200 });
}
