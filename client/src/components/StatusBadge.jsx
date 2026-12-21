import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';

const STATUS_META = {
  idle: {
    label: 'Not indexed',
    className: 'bg-[#E9E7D7] text-[#46536C] ring-[#D1CEB5]',
    Icon: Clock,
  },
  queued: {
    label: 'Queued',
    className: 'bg-[#FEF6E0] text-[#8A5B0B] ring-[#E8CF8A]',
    Icon: Loader2,
    spin: true,
  },
  processing: {
    label: 'Indexing',
    className: 'bg-[#DCF4F9] text-[#1D5D73] ring-[#83D7EA]',
    Icon: Loader2,
    spin: true,
  },
  ready: {
    label: 'Ready',
    className: 'bg-[#E3F4EE] text-[#165C43] ring-[#A6D8C6]',
    Icon: CheckCircle2,
  },
  failed: {
    label: 'Failed',
    className: 'bg-[#FCECEB] text-[#8E2A24] ring-[#E9B7B4]',
    Icon: AlertCircle,
  },
};

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.idle;
  const Icon = meta.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${meta.className}`}
    >
      <Icon className={`h-3 w-3 ${meta.spin ? 'animate-spin' : ''}`} />
      {meta.label}
    </span>
  );
}
