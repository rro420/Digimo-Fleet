import React from 'react';
import { Check } from 'lucide-react';
import { FIVE_STEPS, getStepIndex, type RequestStatus } from '../types/fleet';

interface StepRailProps {
  status: RequestStatus;
}

export const StepRail: React.FC<StepRailProps> = ({ status }) => {
  const activeIdx = getStepIndex(status);

  if (status === 'REJECTED' || status === 'CANCELLED') {
    return (
      <div className="text-xs font-medium text-red-700 py-1">
        Workflow closed · {status === 'REJECTED' ? 'Declined during manager review' : 'Cancelled by requester'}
      </div>
    );
  }

  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Five-step request progress">
      {FIVE_STEPS.map((step, idx) => {
        const completed = idx < activeIdx || status === 'COMPLETED';
        const current = idx === activeIdx && status !== 'COMPLETED';
        return (
          <li key={step.key} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-5 h-5 rounded-md text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 ${
                  completed
                    ? 'bg-emerald-600 text-white'
                    : current
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}
              >
                {completed ? <Check className="w-3 h-3" /> : step.number}
              </span>
              <div
                className={`h-0.5 flex-1 rounded-full ${
                  idx === FIVE_STEPS.length - 1
                    ? 'invisible'
                    : completed
                    ? 'bg-emerald-600'
                    : 'bg-slate-200'
                }`}
              />
            </div>
            <span
              className={`text-[11px] truncate ${
                current
                  ? 'font-semibold text-blue-700'
                  : completed
                  ? 'font-medium text-slate-800'
                  : 'text-slate-500'
              }`}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
