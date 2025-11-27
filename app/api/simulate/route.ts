import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ShieldMode = 'Off' | 'Medium' | 'High' | 'Under Attack';

type AttackVector = {
  id: string;
  rps: number;
  pattern?: 'burst' | 'pulse' | 'drip';
  enabled?: boolean;
};

type ServerSpec = {
  cpuCores: number;
  ramGb: number;
  networkGbps: number;
  baseCapacity: number;
};

const shieldProfiles: Record<ShieldMode, { pass: number; latency: number }> = {
  Off: { pass: 1, latency: 0.8 },
  Medium: { pass: 0.7, latency: 1 },
  High: { pass: 0.45, latency: 1.2 },
  'Under Attack': { pass: 0.2, latency: 1.35 },
};

const normalizeNumber = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
  return fallback;
};

const patternMultiplier: Record<NonNullable<AttackVector['pattern']>, number> = {
  burst: 1.25,
  pulse: 1,
  drip: 0.65,
};

export async function POST(request: NextRequest) {
  const body = await request.json();
  const shieldMode = (body.shieldMode as ShieldMode) || 'Off';
  const attackers = (Array.isArray(body.attackers) ? body.attackers : []) as AttackVector[];
  const server = (body.server || {}) as Partial<ServerSpec>;
  const users = normalizeNumber(body.users, 0);

  const profile = shieldProfiles[shieldMode] || shieldProfiles.Off;

  const incoming = attackers
    .filter((attacker) => attacker.enabled !== false)
    .reduce((sum, attacker) => {
      const multiplier = patternMultiplier[attacker.pattern || 'pulse'] || 1;
      return sum + normalizeNumber(attacker.rps, 0) * multiplier;
    }, 0) + users;

  const serverSpec: ServerSpec = {
    cpuCores: normalizeNumber(server.cpuCores, 8),
    ramGb: normalizeNumber(server.ramGb, 16),
    networkGbps: normalizeNumber(server.networkGbps, 5),
    baseCapacity: normalizeNumber(server.baseCapacity, 600),
  };

  const shielded = incoming * profile.pass;
  const blockedRps = Math.max(0, incoming - shielded);

  const capacityFromHardware =
    serverSpec.baseCapacity + serverSpec.cpuCores * 28 + serverSpec.networkGbps * 16;
  const adjustedCapacity = capacityFromHardware * (1 - Math.min(serverSpec.ramGb / 512, 0.12));
  const acceptedRps = Math.max(0, Math.min(shielded, adjustedCapacity * 1.15));
  const queueDepth = Math.max(0, shielded - acceptedRps);

  const cpuLoad = Math.min(100, (acceptedRps / adjustedCapacity) * 90 + (queueDepth > 0 ? 10 : 0));
  const ramLoad = Math.min(100, (acceptedRps / (serverSpec.ramGb * 20)) * 100 + queueDepth * 0.01);
  const networkLoad = Math.min(100, (acceptedRps / (serverSpec.networkGbps * 120)) * 100);

  const overload = Math.max(0, shielded - adjustedCapacity);
  const errorPressure = overload + queueDepth * 0.4;
  const errors = [
    { code: 429, rate: errorPressure * 0.35 },
    { code: 503, rate: errorPressure * 0.25 },
    { code: 504, rate: errorPressure * 0.2 },
    { code: 408, rate: errorPressure * 0.2 },
  ].map((item) => ({ ...item, rate: Number(item.rate.toFixed(2)) }));

  const latencyMs =
    60 + profile.latency * 25 + (queueDepth / Math.max(adjustedCapacity, 1)) * 320 + overload * 0.05;

  const payload = {
    latencyMs: Number(latencyMs.toFixed(1)),
    acceptedRps: Number(acceptedRps.toFixed(1)),
    blockedRps: Number(blockedRps.toFixed(1)),
    queueDepth: Number(queueDepth.toFixed(1)),
    cpuLoad: Number(cpuLoad.toFixed(1)),
    ramLoad: Number(ramLoad.toFixed(1)),
    networkLoad: Number(networkLoad.toFixed(1)),
    errors,
    shieldPassRate: profile.pass,
    userShare: users / Math.max(acceptedRps, 1),
  };

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
