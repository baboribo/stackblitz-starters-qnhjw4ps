'use client';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { useEffect, useMemo, useRef, useState } from 'react';

type ShieldMode = 'Off' | 'Medium' | 'High' | 'Under Attack';

type AttackVector = {
  id: string;
  label: string;
  rps: number;
  pattern: 'burst' | 'pulse' | 'drip';
  color: string;
  enabled: boolean;
};

type ServerSpec = {
  cpuCores: number;
  ramGb: number;
  networkGbps: number;
  baseCapacity: number;
};

type LogEntry = {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  message: string;
  code?: number;
  source: string;
};

type SimulationResponse = {
  latencyMs: number;
  acceptedRps: number;
  blockedRps: number;
  queueDepth: number;
  cpuLoad: number;
  ramLoad: number;
  networkLoad: number;
  errors: { code: number; rate: number }[];
  shieldPassRate: number;
  userShare: number;
};

type Projectile = {
  x: number;
  y: number;
  speed: number;
  blocked: boolean;
  hue: number;
};

const shieldProfiles: Record<ShieldMode, { pass: number; color: string }> = {
  Off: { pass: 1, color: '#94a3b8' },
  Medium: { pass: 0.7, color: '#38bdf8' },
  High: { pass: 0.45, color: '#f59e0b' },
  'Under Attack': { pass: 0.2, color: '#ef4444' },
};

const defaultAttackers: AttackVector[] = [
  {
    id: 'zombie',
    label: 'Zombie PCs',
    rps: 320,
    pattern: 'pulse',
    color: '#22d3ee',
    enabled: true,
  },
  {
    id: 'bot',
    label: 'Bot Servers',
    rps: 220,
    pattern: 'burst',
    color: '#fb7185',
    enabled: true,
  },
  {
    id: 'iot',
    label: 'IoT Swarm',
    rps: 140,
    pattern: 'drip',
    color: '#a3e635',
    enabled: false,
  },
];

const levelColors: Record<LogEntry['level'], string> = {
  info: 'text-emerald-500',
  warn: 'text-amber-500',
  error: 'text-rose-500',
};

const hueFromString = (input: string) => {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 360;
};

export default function DashboardPage() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [shieldMode, setShieldMode] = useState<ShieldMode>('Medium');
  const [attackers, setAttackers] = useState<AttackVector[]>(defaultAttackers);
  const [userTraffic, setUserTraffic] = useState(180);
  const [serverSpec, setServerSpec] = useState<ServerSpec>({
    cpuCores: 12,
    ramGb: 32,
    networkGbps: 8,
    baseCapacity: 800,
  });
  const [metrics, setMetrics] = useState<SimulationResponse | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<'all' | LogEntry['level']>('all');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectiles = useRef<Projectile[]>([]);
  const animationRef = useRef<number>();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    root.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    const payload = {
      attackers,
      users: userTraffic,
      shieldMode,
      server: serverSpec,
    };

    const run = async () => {
      try {
        const response = await fetch('/api/simulate', {
          method: 'POST',
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.ok) return;
        const body = (await response.json()) as SimulationResponse;
        setMetrics(body);
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    };

    run();
    const handle = setInterval(run, 2000);
    return () => {
      controller.abort();
      clearInterval(handle);
    };
  }, [attackers, userTraffic, shieldMode, serverSpec]);

  useEffect(() => {
    const source = new EventSource('/api/stream');

    source.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data) as LogEntry;
        setLogs((prev) => {
          const next = [...prev, payload].filter(
            (log) => Date.now() - log.timestamp <= 60_000
          );
          return next;
        });
      } catch (error) {
        console.warn('Stream parse error', error);
      }
    };

    source.onerror = () => source.close();
    return () => source.close();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
    };

    resize();
    window.addEventListener('resize', resize);

    const drawNodes = () => {
      ctx.fillStyle = theme === 'dark' ? '#0f172a' : '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const baseY = canvas.height / 2;
      const attackerX = 90;
      const shieldX = canvas.width / 2;
      const serverX = canvas.width - 120;

      ctx.strokeStyle = theme === 'dark' ? '#1f2937' : '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(attackerX + 28, baseY);
      ctx.lineTo(shieldX - 28, baseY);
      ctx.lineTo(serverX - 28, baseY);
      ctx.stroke();

      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(shieldX, baseY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '12px Inter, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Shield', shieldX, baseY + 4);

      ctx.fillStyle = theme === 'dark' ? '#111827' : '#e2e8f0';
      ctx.strokeStyle = shieldProfiles[shieldMode].color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(serverX - 28, baseY - 22, 56, 44, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme === 'dark' ? '#e5e7eb' : '#0f172a';
      ctx.fillText('App', serverX, baseY + 4);

      const attackerSpacing = 44;
      attackers.forEach((attacker, index) => {
        const y = baseY + (index - 1) * attackerSpacing;
        ctx.fillStyle = attacker.enabled ? attacker.color : '#94a3b8';
        ctx.beginPath();
        ctx.roundRect(attackerX - 28, y - 16, 56, 32, 6);
        ctx.fill();
        ctx.fillStyle = theme === 'dark' ? '#0b1224' : '#0f172a';
        ctx.font = '11px Inter, system-ui';
        ctx.fillText(attacker.label, attackerX, y + 4);
      });
    };

    const step = () => {
      drawNodes();
      projectiles.current.forEach((p) => {
        p.x += p.speed;
        if (p.x < canvas.width / 2 && p.x + p.speed >= canvas.width / 2) {
          if (p.blocked) {
            p.speed *= -0.5;
          } else {
            p.speed *= 1.05;
          }
        }
      });
      projectiles.current = projectiles.current
        .filter((p) => p.x > 0 && p.x < canvas.width)
        .slice(-120);

      projectiles.current.forEach((p) => {
        const gradient = ctx.createLinearGradient(p.x, p.y - 6, p.x + 12, p.y + 6);
        gradient.addColorStop(0, `hsla(${p.hue},85%,65%,0.9)`);
        gradient.addColorStop(1, p.blocked ? 'rgba(239,68,68,0.8)' : 'rgba(34,197,94,0.9)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(p.x - 6, p.y - 6, 14, 12, 3);
        ctx.fill();
      });

      animationRef.current = requestAnimationFrame(step);
    };

    step();
    return () => {
      window.removeEventListener('resize', resize);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [attackers, shieldMode, theme]);

  useEffect(() => {
    const spawn = setInterval(() => {
      const canvas = canvasRef.current;
      if (!canvas || !metrics) return;
      const baseY = canvas.height / 2;
      const shieldX = canvas.width / 2;
      const serverX = canvas.width - 120;

      const spawnFrom: Projectile[] = attackers
        .filter((a) => a.enabled)
        .map((attacker, index) => {
          const jitter = (Math.random() - 0.5) * 24;
          const blockedChance = 1 - shieldProfiles[shieldMode].pass;
          return {
            x: 62,
            y: baseY + (index - 1) * 44 + jitter,
            speed: 2.4 + Math.random() * 1.2,
            blocked: Math.random() < blockedChance,
            hue: hueFromString(attacker.color),
          } as Projectile;
        });

      const passRatio = metrics.shieldPassRate;
      const extra = Math.max(1, Math.round((metrics.acceptedRps + metrics.blockedRps) / 400));
      for (let i = 0; i < extra; i++) {
        spawnFrom.push({
          x: shieldX,
          y: baseY + (Math.random() - 0.5) * 60,
          speed: (serverX - shieldX) / 120,
          blocked: Math.random() > passRatio,
          hue: 210,
        });
      }

      projectiles.current = [...projectiles.current, ...spawnFrom];
    }, 520);

    return () => clearInterval(spawn);
  }, [attackers, metrics, shieldMode]);

  const filteredLogs = useMemo(() => {
    return logs
      .filter((log) => (filter === 'all' ? true : log.level === filter))
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [logs, filter]);

  const exportLogs = (format: 'json' | 'csv') => {
    if (!logs.length) return;
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(logs, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'traffic-logs.json';
      link.click();
      URL.revokeObjectURL(url);
      return;
    }

    const header = 'timestamp,level,source,code,message\n';
    const rows = logs
      .map((log) => {
        const date = new Date(log.timestamp).toISOString();
        return `${date},${log.level},${log.source},${log.code ?? ''},"${log.message.replace(/"/g, '""')}"`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'traffic-logs.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const replayEvents = useMemo(
    () =>
      logs
        .filter((log) => Date.now() - log.timestamp <= 60_000)
        .sort((a, b) => a.timestamp - b.timestamp),
    [logs]
  );

  const utilization = useMemo(() => {
    if (!metrics) return 0;
    const { cpuLoad, ramLoad, networkLoad } = metrics;
    return Math.round((cpuLoad + ramLoad + networkLoad) / 3);
  }, [metrics]);

  const shieldIcon = (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path
        d="M12 3 5 6v5c0 4.05 2.58 7.87 7 9 4.42-1.13 7-4.95 7-9V6l-7-3Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  return (
    <main
      className={`min-h-screen pb-12 ${
        theme === 'dark' ? 'bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-500">Live Defense Lab</p>
            <h1 className="text-3xl font-semibold text-slate-900 dark:text-slate-100">
              Traffic Simulation Dashboard
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Configure attackers, shield modes, and server posture to observe adaptive resilience.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setTheme((mode) => (mode === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm transition hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3v2.5m0 13V21m7-9h-2.5m-13 0H3m14.364-5.364-1.768 1.768M7.404 16.596l-1.768 1.768m0-11.536 1.768 1.768m9.192 9.192 1.768 1.768"
                />
              </svg>
              {theme === 'dark' ? 'Light theme' : 'Dark theme'}
            </button>
            <a
              href="/"
              className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              Home
            </a>
          </div>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Avg latency"
            value={metrics ? `${metrics.latencyMs.toFixed(0)} ms` : '—'}
            helper="Simulated end-to-end path"
          />
          <MetricCard
            label="Pass vs block"
            value={metrics ? `${metrics.acceptedRps.toFixed(0)} / ${metrics.blockedRps.toFixed(0)} rps` : '—'}
            helper={`Shield mode ${shieldMode}`}
          />
          <MetricCard
            label="Queue depth"
            value={metrics ? metrics.queueDepth.toFixed(0) : '—'}
            helper="Server back-pressure"
          />
          <MetricCard
            label="Utilization"
            value={metrics ? `${utilization}%` : '—'}
            helper="CPU • RAM • Network"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <section className="lg:col-span-2 rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                {shieldIcon}
                <div>
                  <p className="text-sm font-semibold">Attackers → Shield → Service</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Animated projectile map with shield interactions</p>
                </div>
              </div>
              <Badge label={shieldMode} tone={shieldProfiles[shieldMode].color} />
            </div>
            <div className="relative h-72 w-full">
              <canvas ref={canvasRef} className="h-full w-full rounded-b-lg" />
            </div>
            <div className="grid gap-3 border-t border-slate-200 p-4 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-200 sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Incoming</p>
                <p className="font-semibold">{metrics ? (metrics.acceptedRps + metrics.blockedRps).toFixed(0) : '—'} rps</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Attack vectors + users</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Blocked</p>
                <p className="font-semibold text-rose-500">{metrics ? metrics.blockedRps.toFixed(0) : '—'} rps</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Shield & rate limits</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Accepted</p>
                <p className="font-semibold text-emerald-500">{metrics ? metrics.acceptedRps.toFixed(0) : '—'} rps</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Flows to origin</p>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <ControlCard title="Shield mode" subtitle="Pass vs block ratios with mitigation latency">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(shieldProfiles) as ShieldMode[]).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setShieldMode(mode)}
                    className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm font-medium transition ${
                      shieldMode === mode
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-900/30 dark:text-indigo-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span>{mode}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-300">{Math.round(shieldProfiles[mode].pass * 100)}% pass</span>
                  </button>
                ))}
              </div>
            </ControlCard>

            <ControlCard title="Server specs" subtitle="State machine with feedback loops">
              <div className="space-y-3">
                <LabeledSlider
                  label="CPU cores"
                  value={serverSpec.cpuCores}
                  min={4}
                  max={32}
                  step={2}
                  onChange={(cpuCores) => setServerSpec({ ...serverSpec, cpuCores })}
                />
                <LabeledSlider
                  label="RAM (GB)"
                  value={serverSpec.ramGb}
                  min={8}
                  max={128}
                  step={4}
                  onChange={(ramGb) => setServerSpec({ ...serverSpec, ramGb })}
                />
                <LabeledSlider
                  label="Network (Gbps)"
                  value={serverSpec.networkGbps}
                  min={2}
                  max={20}
                  step={1}
                  onChange={(networkGbps) => setServerSpec({ ...serverSpec, networkGbps })}
                />
                <LabeledSlider
                  label="Base capacity (rps)"
                  value={serverSpec.baseCapacity}
                  min={200}
                  max={2000}
                  step={50}
                  onChange={(baseCapacity) => setServerSpec({ ...serverSpec, baseCapacity })}
                />
              </div>
            </ControlCard>

            <ControlCard title="Traffic mix" subtitle="Attackers & real users">
              <div className="space-y-3">
                <LabeledSlider
                  label="Normal users (rps)"
                  value={userTraffic}
                  min={50}
                  max={800}
                  onChange={setUserTraffic}
                />
                <div className="space-y-2">
                  {attackers.map((attacker) => (
                    <div
                      key={attacker.id}
                      className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: attacker.color }}
                          aria-hidden
                        />
                        <div>
                          <p className="font-medium text-slate-800 dark:text-slate-100">{attacker.label}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{attacker.pattern} pattern</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          className="w-20 rounded border border-slate-200 bg-white px-2 py-1 text-right text-sm dark:border-slate-700 dark:bg-slate-900"
                          value={attacker.rps}
                          onChange={(e) =>
                            setAttackers((prev) =>
                              prev.map((item) =>
                                item.id === attacker.id
                                  ? { ...item, rps: Number(e.target.value) }
                                  : item
                              )
                            )
                          }
                        />
                        <select
                          value={attacker.pattern}
                          onChange={(e) =>
                            setAttackers((prev) =>
                              prev.map((item) =>
                                item.id === attacker.id
                                  ? { ...item, pattern: e.target.value as AttackVector['pattern'] }
                                  : item
                              )
                            )
                          }
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-sm capitalize dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="burst">burst</option>
                          <option value="pulse">pulse</option>
                          <option value="drip">drip</option>
                        </select>
                        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={attacker.enabled}
                            onChange={(e) =>
                              setAttackers((prev) =>
                                prev.map((item) =>
                                  item.id === attacker.id
                                    ? { ...item, enabled: e.target.checked }
                                    : item
                                )
                              )
                            }
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          Enabled
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </ControlCard>
          </section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <section className="lg:col-span-2 rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 dark:border-slate-800 dark:text-slate-100">
              <span>Log console (SSE)</span>
              <div className="flex items-center gap-2">
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as typeof filter)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="all">all levels</option>
                  <option value="info">info</option>
                  <option value="warn">warn</option>
                  <option value="error">error</option>
                </select>
                <button
                  onClick={() => exportLogs('json')}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Export JSON
                </button>
                <button
                  onClick={() => exportLogs('csv')}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Export CSV
                </button>
              </div>
            </div>
            <div className="h-64 overflow-auto p-4">
              <ul className="space-y-2 text-sm">
                {filteredLogs.map((log) => (
                  <li
                    key={log.id}
                    className="flex items-start justify-between rounded-md border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div className="space-y-1">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{log.message}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-300">
                        {new Date(log.timestamp).toLocaleTimeString()} · {log.source} · {log.code ?? '200'}
                      </p>
                    </div>
                    <span className={`text-xs font-semibold ${levelColors[log.level]}`}>{log.level}</span>
                  </li>
                ))}
                {!filteredLogs.length && (
                  <li className="text-xs text-slate-500">Waiting for stream…</li>
                )}
              </ul>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Replay: last 60 seconds</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Timeline of recent shield + server events</p>
            </div>
            <div className="h-64 overflow-auto p-4">
              <ol className="space-y-3 text-sm">
                {replayEvents.map((log) => (
                  <li key={`replay-${log.id}`} className="relative pl-4">
                    <span className="absolute left-0 top-1 h-2 w-2 rounded-full bg-indigo-500" aria-hidden />
                    <div className="flex items-center justify-between">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{log.message}</p>
                      <span className={`text-xs ${levelColors[log.level]}`}>{log.level}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString()} · code {log.code ?? '200'}
                    </p>
                  </li>
                ))}
                {!replayEvents.length && <p className="text-xs text-slate-500">No traffic in the last minute.</p>}
              </ol>
            </div>
          </section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Origin health (fake browser)</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Simulated navigation with service-level view</p>
            </div>
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M4 5h16M4 12h16M4 19h16" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  https://origin.internal/health
                </span>
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-500">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {metrics ? 'Healthy' : 'Booting'}
                </span>
              </div>
              <div className="rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-700 shadow-inner dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <p className="font-semibold text-slate-800 dark:text-slate-100">Service status</p>
                <ul className="mt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <li>
                    Latency: <span className="font-semibold">{metrics ? `${metrics.latencyMs.toFixed(1)} ms` : '—'}</span>
                  </li>
                  <li>
                    Errors: {metrics ? metrics.errors.map((e) => `${e.code} (${Math.round(e.rate)}rps)`).join(', ') : '—'}
                  </li>
                  <li>
                    Queue: <span className="font-semibold">{metrics ? metrics.queueDepth.toFixed(0) : '—'} requests</span>
                  </li>
                  <li>
                    Shield: <span className="font-semibold">{shieldMode}</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Server feedback loops</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">CPU, RAM, network pressure</p>
            </div>
            <div className="space-y-4 p-4 text-sm">
              <ProgressRow label="CPU" value={metrics?.cpuLoad ?? 0} color="bg-indigo-500" />
              <ProgressRow label="RAM" value={metrics?.ramLoad ?? 0} color="bg-emerald-500" />
              <ProgressRow label="Network" value={metrics?.networkLoad ?? 0} color="bg-orange-500" />
              <ProgressRow label="Queue" value={Math.min(100, ((metrics?.queueDepth ?? 0) / serverSpec.baseCapacity) * 100)} color="bg-rose-500" />
              <div className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                Adaptive state: {metrics ? (metrics.queueDepth > serverSpec.baseCapacity * 0.6 ? 'Throttling / shedding' : 'Stable') : 'Calibrating'}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Error mix</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">429/503/504/408 distribution</p>
            </div>
            <div className="space-y-3 p-4 text-sm">
              {(metrics?.errors || []).map((error) => (
                <div key={error.code} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">HTTP {error.code}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-300">{error.rate.toFixed(0)} rps</span>
                </div>
              ))}
              {!metrics && <p className="text-xs text-slate-500">Waiting for simulation…</p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function LabeledSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <div className="flex items-center justify-between text-slate-600 dark:text-slate-200">
        <span>{label}</span>
        <span className="font-semibold text-slate-800 dark:text-slate-100">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-indigo-500"
      />
    </label>
  );
}

function MetricCard({ label, value, helper }: { label: string; value: string; helper: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">{value}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{helper}</p>
    </div>
  );
}

function ProgressRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-300">
        <span>{label}</span>
        <span className="font-semibold text-slate-700 dark:text-slate-100">{Math.round(value)}%</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-2 rounded-full ${color}`}
          style={{ width: `${Math.min(100, Math.round(value))}%` }}
        />
      </div>
    </div>
  );
}

function ControlCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <div className="mb-3 space-y-1">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

function Badge({ label, tone }: { label: string; tone: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-900"
      style={{ backgroundColor: `${tone}22`, color: tone }}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
        <circle cx="12" cy="12" r="10" />
      </svg>
      {label}
    </span>
  );
}
