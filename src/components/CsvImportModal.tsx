import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DEPENDENCY_TYPE_META,
  PRIORITY_META,
  REQUIREMENT_ITEM_TYPE_META,
  STORY_STATUS_META,
} from '../types/requirements';
import {
  downloadDependenciesCsvTemplate,
  downloadStoriesCsvTemplate,
  parseDependenciesCsvPreview,
  parseStoriesCsvPreview,
} from '../utils/csvTransfer';

export type CsvImportTarget = 'stories' | 'dependencies';

interface CsvImportModalProps {
  open: boolean;
  initialTarget: CsvImportTarget;
  store: WorkspaceStore;
  onClose: () => void;
  onImported?: (summary: string) => void;
}

export function CsvImportModal({
  open,
  initialTarget,
  store,
  onClose,
  onImported,
}: CsvImportModalProps) {
  const [target, setTarget] = useState<CsvImportTarget>(initialTarget);
  const [mode, setMode] = useState<'upsert' | 'append'>('upsert');
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTarget(initialTarget);
      setMode('upsert');
      setCsvText('');
      setFileName(null);
    }
  }, [open, initialTarget]);

  const storyPreview = useMemo(() => {
    if (target !== 'stories' || !csvText.trim()) {
      return { rows: [], headerError: null as string | null };
    }
    return parseStoriesCsvPreview(
      csvText,
      store.projectStories,
      store.projectReleases,
      store.db.teamMembers
    );
  }, [target, csvText, store.projectStories, store.projectReleases, store.db.teamMembers]);

  const depPreview = useMemo(() => {
    if (target !== 'dependencies' || !csvText.trim()) {
      return { rows: [], headerError: null as string | null };
    }
    return parseDependenciesCsvPreview(
      csvText,
      store.projectDependencies,
      store.projectReleases,
      store.db.teamMembers,
      store.projectStories
    );
  }, [
    target,
    csvText,
    store.projectDependencies,
    store.projectReleases,
    store.db.teamMembers,
    store.projectStories,
  ]);

  const summary = useMemo(() => {
    if (target === 'stories') {
      const rows = storyPreview.rows;
      const valid = rows.filter((r) => !r.error);
      const updates =
        mode === 'upsert' ? valid.filter((r) => Boolean(r.matchedStoryId)).length : 0;
      const creates = valid.length - updates;
      const errors = rows.length - valid.length;
      const warnings = valid.reduce((acc, r) => acc + r.warnings.length, 0);
      return {
        total: rows.length,
        validCount: valid.length,
        creates,
        updates,
        errors,
        warnings,
        headerError: storyPreview.headerError,
      };
    }

    const rows = depPreview.rows;
    const valid = rows.filter((r) => !r.error);
    const updates =
      mode === 'upsert' ? valid.filter((r) => Boolean(r.matchedDependencyId)).length : 0;
    const creates = valid.length - updates;
    const errors = rows.length - valid.length;
    const warnings = valid.reduce((acc, r) => acc + r.warnings.length, 0);
    return {
      total: rows.length,
      validCount: valid.length,
      creates,
      updates,
      errors,
      warnings,
      headerError: depPreview.headerError,
    };
  }, [target, mode, storyPreview, depPreview]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setFileName(file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCommit = () => {
    if (!store.activeProject || summary.validCount === 0 || summary.headerError) return;
    if (target === 'stories') {
      const res = store.importStoriesBatch(store.activeProject.id, storyPreview.rows, mode);
      const parts: string[] = [];
      if (res.created > 0) parts.push(`${res.created} created`);
      if (res.updated > 0) parts.push(`${res.updated} updated`);
      onImported?.(`Imported stories CSV (${parts.join(', ')}).`);
    } else {
      const res = store.importDependenciesBatch(store.activeProject.id, depPreview.rows, mode);
      const parts: string[] = [];
      if (res.created > 0) parts.push(`${res.created} created`);
      if (res.updated > 0) parts.push(`${res.updated} updated`);
      onImported?.(`Imported dependencies CSV (${parts.join(', ')}).`);
    }
    onClose();
  };

  if (!store.activeProject) return null;
  const activeProject = store.activeProject;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import CSV"
        className="relative z-10 w-full max-w-4xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-brand-600 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Import CSV into {activeProject.key} — {activeProject.name}
              </h2>
              <p className="text-xs text-slate-500">
                Upload a CSV file or paste rows below to preview changes before importing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 rounded-md"
            aria-label="Close CSV import dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Controls Row: Target Switcher + Mode + Template */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setTarget('stories')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  target === 'stories'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                User Stories CSV
              </button>
              <button
                type="button"
                onClick={() => setTarget('dependencies')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  target === 'dependencies'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dependencies CSV
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  target === 'stories'
                    ? downloadStoriesCsvTemplate(activeProject, store.projectReleases)
                    : downloadDependenciesCsvTemplate(activeProject, store.projectReleases)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Download Template
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Choose .csv File
              </button>
            </div>
          </div>

          {/* Import Strategy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                mode === 'upsert'
                  ? 'bg-brand-50/50 border-brand-300'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="csv-import-mode"
                checked={mode === 'upsert'}
                onChange={() => setMode('upsert')}
                className="mt-0.5 text-brand-600 focus:ring-brand-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Update matching codes &amp; append new
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Rows whose Code matches an existing item update it in place; all other rows create new items.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                mode === 'append'
                  ? 'bg-brand-50/50 border-brand-300'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="csv-import-mode"
                checked={mode === 'append'}
                onChange={() => setMode('append')}
                className="mt-0.5 text-brand-600 focus:ring-brand-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Always append as new items
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Every valid row creates a new {target === 'stories' ? 'story' : 'dependency'} with a fresh sequential code.
                </div>
              </div>
            </label>
          </div>

          {/* Paste / Source Box */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="csv-source-textarea" className="text-xs font-medium text-slate-700">
                CSV Data {fileName ? `(${fileName})` : '(upload a file or paste CSV text)'}
              </label>
              {csvText && (
                <button
                  type="button"
                  onClick={() => {
                    setCsvText('');
                    setFileName(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              id="csv-source-textarea"
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={
                target === 'stories'
                  ? 'Code,Title,Status,Priority,Points,Release,Assignee,Domain\n,Add SSO audit log export,Ready,High,5,v2.4,Maya Chen,Security'
                  : 'Code,Title,Category,Status,Priority,Provider Team,Due Date,Release,Linked Stories\n,Firewall allowlist approval,Infrastructure,Open,High,Cloud Ops,2026-06-15,v2.4,ATL-101'
              }
              className="w-full px-3 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
            />
          </div>

          {/* Validation & Preview */}
          {csvText.trim() !== '' && (
            <div className="space-y-3">
              {summary.headerError ? (
                <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{summary.headerError}</span>
                </div>
              ) : (
                <>
                  {/* Summary Strip */}
                  <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                      <span className="text-slate-700 font-semibold">
                        {summary.total} rows parsed
                      </span>
                      <span className="text-emerald-700 font-medium">
                        +{summary.creates} new
                      </span>
                      {summary.updates > 0 && (
                        <span className="text-brand-700 font-medium">
                          ↻ {summary.updates} updates
                        </span>
                      )}
                      {summary.errors > 0 && (
                        <span className="text-red-700 font-medium">
                          ✕ {summary.errors} invalid
                        </span>
                      )}
                      {summary.warnings > 0 && (
                        <span className="text-amber-700">
                          {summary.warnings} warnings
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Undoable via Ctrl/Cmd+Z after import
                    </span>
                  </div>

                  {/* Preview Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="max-h-64 overflow-auto">
                      {target === 'stories' ? (
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                            <tr>
                              <th className="py-2 px-3">Row</th>
                              <th className="py-2 px-3">Action</th>
                              <th className="py-2 px-3">Type</th>
                              <th className="py-2 px-3">Title</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3">Priority</th>
                              <th className="py-2 px-3">Release</th>
                              <th className="py-2 px-3 text-right">Pts</th>
                              <th className="py-2 px-3">Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {storyPreview.rows.map((row) => {
                              const willUpdate = mode === 'upsert' && Boolean(row.matchedStoryId);
                              const typeMeta = REQUIREMENT_ITEM_TYPE_META[row.itemType];
                              return (
                                <tr
                                  key={row.rowNumber}
                                  className={row.error ? 'bg-red-50/50' : 'bg-white'}
                                >
                                  <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                                    {row.rowNumber}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-medium">
                                    {row.error ? (
                                      <span className="text-red-700">Skip</span>
                                    ) : willUpdate ? (
                                      <span className="text-brand-700 font-mono">
                                        Update {row.matchedStoryCode}
                                      </span>
                                    ) : (
                                      <span className="text-emerald-700">Create New</span>
                                    )}
                                  </td>
                                  <td
                                    className={`py-2 px-3 whitespace-nowrap ${
                                      row.itemType === 'requirement' ? 'font-semibold' : 'font-medium'
                                    } ${typeMeta.textClass}`}
                                  >
                                    {typeMeta.label}
                                  </td>
                                  <td className="py-2 px-3 font-medium text-slate-900 max-w-[220px] truncate">
                                    {row.title || <span className="text-red-600 italic">Missing</span>}
                                  </td>
                                  <td className={`py-2 px-3 whitespace-nowrap ${STORY_STATUS_META[row.status].textClass}`}>
                                    {STORY_STATUS_META[row.status].label}
                                  </td>
                                  <td className={`py-2 px-3 whitespace-nowrap ${PRIORITY_META[row.priority].textClass}`}>
                                    {PRIORITY_META[row.priority].shortLabel}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                                    {row.releaseLabel}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                    {row.points}
                                  </td>
                                  <td className="py-2 px-3 text-[11px] max-w-[200px]">
                                    {row.error ? (
                                      <span className="text-red-700">{row.error}</span>
                                    ) : row.warnings.length > 0 ? (
                                      <span className="text-amber-700">
                                        {row.warnings.join('; ')}
                                      </span>
                                    ) : (
                                      <span className="text-emerald-700 inline-flex items-center gap-1">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Ready
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      ) : (
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                            <tr>
                              <th className="py-2 px-3">Row</th>
                              <th className="py-2 px-3">Action</th>
                              <th className="py-2 px-3">Title</th>
                              <th className="py-2 px-3">Category</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3">Due Date</th>
                              <th className="py-2 px-3">Release</th>
                              <th className="py-2 px-3">Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {depPreview.rows.map((row) => {
                              const willUpdate =
                                mode === 'upsert' && Boolean(row.matchedDependencyId);
                              return (
                                <tr
                                  key={row.rowNumber}
                                  className={row.error ? 'bg-red-50/50' : 'bg-white'}
                                >
                                  <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                                    {row.rowNumber}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-medium">
                                    {row.error ? (
                                      <span className="text-red-700">Skip</span>
                                    ) : willUpdate ? (
                                      <span className="text-brand-700 font-mono">
                                        Update {row.matchedDependencyCode}
                                      </span>
                                    ) : (
                                      <span className="text-emerald-700">Create New</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-medium text-slate-900 max-w-[200px] truncate">
                                    {row.title || <span className="text-red-600 italic">Missing</span>}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                                    {DEPENDENCY_TYPE_META[row.type].label}
                                  </td>
                                  <td
                                    className={`py-2 px-3 whitespace-nowrap ${DEPENDENCY_STATUS_META[row.status].textClass}`}
                                  >
                                    {DEPENDENCY_STATUS_META[row.status].label}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-mono text-slate-600 tabular-nums">
                                    {row.dueDate || '—'}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                                    {row.releaseLabel}
                                  </td>
                                  <td className="py-2 px-3 text-[11px] max-w-[200px]">
                                    {row.error ? (
                                      <span className="text-red-700">{row.error}</span>
                                    ) : row.warnings.length > 0 ? (
                                      <span className="text-amber-700">
                                        {row.warnings.join('; ')}
                                      </span>
                                    ) : (
                                      <span className="text-emerald-700 inline-flex items-center gap-1">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Ready
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">
            {summary.validCount > 0 && !summary.headerError
              ? `Ready to apply ${summary.creates} new and ${summary.updates} updated ${
                  target === 'stories' ? 'stories' : 'dependencies'
                }.`
              : 'Paste or upload a valid CSV to preview rows before importing.'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={summary.validCount === 0 || Boolean(summary.headerError)}
              onClick={handleCommit}
              className="px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap"
            >
              Import {summary.validCount > 0 ? `${summary.validCount} Rows` : 'CSV'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
