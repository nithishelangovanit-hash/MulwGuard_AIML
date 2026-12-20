export function formatCurrency(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '0.00';
  if (compact) {
    if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  }
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('en-US');
}

export function formatPct(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function riskColorHex(level: 'LOW' | 'MEDIUM' | 'HIGH'): string {
  if (level === 'HIGH') return '#EF4444';
  if (level === 'MEDIUM') return '#F59E0B';
  return '#10B981';
}

export function riskTextClass(level: 'LOW' | 'MEDIUM' | 'HIGH'): string {
  if (level === 'HIGH') return 'text-[#F87171]';
  if (level === 'MEDIUM') return 'text-[#FBBF24]';
  return 'text-[#34D399]';
}

export function riskBgClass(level: 'LOW' | 'MEDIUM' | 'HIGH'): string {
  if (level === 'HIGH') return 'bg-[#EF4444]/12 text-[#FCA5A5] border-[#EF4444]/35';
  if (level === 'MEDIUM') return 'bg-[#F59E0B]/12 text-[#FCD34D] border-[#F59E0B]/35';
  return 'bg-[#10B981]/12 text-[#6EE7B7] border-[#10B981]/35';
}
