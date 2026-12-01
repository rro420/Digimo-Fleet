import React, { useState } from 'react';
import { Check, Copy, FileText } from 'lucide-react';
import archMd from '../../docs/ARCHITECTURE_MONOREPO.md?raw';
import supabaseMd from '../../docs/SUPABASE_DATABASE_SPEC.md?raw';
import rnAndroidMd from '../../docs/REACT_NATIVE_ANDROID_GUIDE.md?raw';
import workflowMd from '../../docs/MULTI_AI_WORKFLOW.md?raw';

const BLUEPRINT_DOCS = [
  {
    id: 'arch',
    title: 'Monorepo & System Architecture',
    filename: 'docs/ARCHITECTURE_MONOREPO.md',
    summary: 'pnpm + Turborepo layout for React Web, React Native Android, Node.js API, and shared Zod contracts.',
    content: archMd,
  },
  {
    id: 'supabase',
    title: 'Supabase PostgreSQL & RLS Spec',
    filename: 'docs/SUPABASE_DATABASE_SPEC.md',
    summary: 'Production SQL DDL, Row-Level Security matrix, On-Trip Privacy trigger, and Realtime channels.',
    content: supabaseMd,
  },
  {
    id: 'android',
    title: 'React Native Android Guide',
    filename: 'docs/REACT_NATIVE_ANDROID_GUIDE.md',
    summary: 'Expo Router role navigation, Maps SDK for Android, QR scanner, on-trip GPS foreground service, and POD.',
    content: rnAndroidMd,
  },
  {
    id: 'workflow',
    title: 'Multi-AI GitHub Playbook',
    filename: 'docs/MULTI_AI_WORKFLOW.md',
    summary: 'Ownership boundaries, branch rules, and handoff prompts for Google AI Studio, Antigravity, and Claude.',
    content: workflowMd,
  },
] as const;

export const BlueprintView: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>(BLUEPRINT_DOCS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeDoc = BLUEPRINT_DOCS.find((d) => d.id === selectedId) ?? BLUEPRINT_DOCS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopiedId(activeDoc.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe contexts
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-blue-700">GitHub Repository Blueprints</p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
          Shared engineering docs for GitHub
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          These Markdown files are saved directly in your workspace under <code className="font-mono text-xs">/docs</code> so Google AI Studio, Antigravity, and Claude stay aligned once connected to GitHub.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {BLUEPRINT_DOCS.map((docItem) => {
            const active = docItem.id === activeDoc.id;
            return (
              <button
                key={docItem.id}
                type="button"
                onClick={() => setSelectedId(docItem.id)}
                className={`w-full text-left p-4 transition-colors ${
                  active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileText className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span className={`text-sm font-semibold ${active ? 'text-blue-700' : 'text-slate-900'}`}>
                    {docItem.title}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-500 mt-1">{docItem.filename}</p>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{docItem.summary}</p>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs font-mono text-slate-600 truncate">{activeDoc.filename}</span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
            >
              {copiedId === activeDoc.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Markdown
                </>
              )}
            </button>
          </div>
          <pre className="p-5 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto max-h-[640px] overflow-y-auto bg-slate-50/40">
            {activeDoc.content}
          </pre>
        </section>
      </div>
    </div>
  );
};
