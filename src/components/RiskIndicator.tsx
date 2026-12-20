import type { RiskLevel } from '../lib/types';

export function RiskIndicator({
  level,
  score,
  compact = false,
}: {
  level: RiskLevel;
  score?: number;
  compact?: boolean;
}) {
  const colorMap: Record<RiskLevel, { dot: string; text: string }> = {
    HIGH: { dot: 'bg-[#EF4444]', text: 'text-[#F87171]' },
    MEDIUM: { dot: 'bg-[#F59E0B]', text: 'text-[#FBBF24]' },
    LOW: { dot: 'bg-[#10B981]', text: 'text-[#34D399]' },
  };
  const style = colorMap[level];

  return (
    <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${compact ? 'text-xs' : 'text-[13px]'} ${style.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
      <span>{level}</span>
      {score !== undefined && (
        <span className="font-mono tabular-nums text-[#9BB0C9] text-xs">{score}</span>
      )}
    </span>
  );
}

export function StatusText({ status }: { status: string }) {
  const color =
    status === 'Escalated'
      ? 'text-[#F87171]'
      : status === 'Under Investigation' || status === 'Under Review' || status === 'Open'
        ? 'text-[#22D3EE]'
        : status === 'Requires Review'
          ? 'text-[#FBBF24]'
          : status === 'Cleared' || status === 'False Positive'
            ? 'text-[#34D399]'
            : 'text-[#6E85A1]';

  return <span className={`text-xs font-medium whitespace-nowrap ${color}`}>{status}</span>;
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1F334D]">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-[#E6EEF8] tracking-tight">{title}</h1>
        <p className="text-sm text-[#9BB0C9] mt-1 max-w-3xl">{subtitle}</p>
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}
