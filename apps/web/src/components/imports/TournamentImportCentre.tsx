'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, API_URL } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  RefreshCw,
  FileCheck,
  AlertTriangle,
  Users,
  UserCheck,
  History
} from 'lucide-react';

interface TournamentImportCentreProps {
  tournamentId: string;
  initialMode?: 'PLAYER' | 'FRANCHISE';
  onImportComplete?: () => void;
}

export function TournamentImportCentre({
  tournamentId,
  initialMode = 'PLAYER',
  onImportComplete
}: TournamentImportCentreProps) {
  const token = useAuthStore((s) => s.token);
  const [activeMode, setActiveMode] = useState<'PLAYER' | 'FRANCHISE' | 'HISTORY'>(initialMode);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [previewJob, setPreviewJob] = useState<any>(null);
  const [purseHandlingMode, setPurseHandlingMode] = useState<'USE_IMPORTED' | 'USE_UNIVERSAL' | ''>('');
  const [confirming, setConfirming] = useState(false);
  const [resultSummary, setResultSummary] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: historyData, refetch: refetchHistory } = useQuery({
    queryKey: ['import-history', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/imports/tournament/${tournamentId}/history`);
      return res.data || [];
    },
    enabled: !!tournamentId
  });

  const resetUpload = () => {
    setFile(null);
    setPreviewJob(null);
    setPurseHandlingMode('');
    setResultSummary(null);
    setErrorMsg(null);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || activeMode === 'HISTORY') return;
    setUploading(true);
    setErrorMsg(null);
    setResultSummary(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('tournamentId', tournamentId);

      const endpoint =
        activeMode === 'FRANCHISE' ? '/imports/franchises/upload' : '/imports/players/upload';
      const res: any = await api.post(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setPreviewJob(res.data);
      if (activeMode === 'FRANCHISE' && !res.data.hasPurseConflict) {
        setPurseHandlingMode('USE_UNIVERSAL');
      } else {
        setPurseHandlingMode('');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to inspect Excel workbook.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = async () => {
    if (!previewJob || activeMode === 'HISTORY') return;
    if (activeMode === 'FRANCHISE' && previewJob.hasPurseConflict && !purseHandlingMode) {
      setErrorMsg(
        'Please explicitly choose whether to use the imported individual purses or apply the tournament Universal Purse.'
      );
      return;
    }

    setConfirming(true);
    setErrorMsg(null);
    try {
      const endpoint =
        activeMode === 'FRANCHISE' ? '/imports/franchises/confirm' : '/imports/players/confirm';
      const payload: any = {
        importJobId: previewJob.importJobId,
        tournamentId
      };
      if (activeMode === 'FRANCHISE' && purseHandlingMode) {
        payload.purseHandlingMode = purseHandlingMode;
      }

      const res: any = await api.post(endpoint, payload);
      setResultSummary(res.data);
      refetchHistory();
      if (onImportComplete) onImportComplete();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to complete import.');
    } finally {
      setConfirming(false);
    }
  };

  const handleDownloadErrors = async () => {
    if (!previewJob?.importJobId) return;
    try {
      const res = await fetch(`${API_URL}/imports/jobs/${previewJob.importJobId}/errors`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Unable to download error report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AuctionOS_Import_Errors_${previewJob.importJobId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error downloading report.');
    }
  };

  const templateUrl =
    activeMode === 'FRANCHISE'
      ? `${API_URL}/imports/templates/franchise`
      : `${API_URL}/imports/templates/player?tournamentId=${encodeURIComponent(tournamentId)}`;

  return (
    <div className="space-y-6">
      {/* Top Mode Selector & Separate Deliverable Downloads */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveMode('PLAYER');
              resetUpload();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeMode === 'PLAYER'
                ? 'bg-[#0D234B] text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Player Roster Import</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('FRANCHISE');
              resetUpload();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeMode === 'FRANCHISE'
                ? 'bg-[#0D234B] text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Franchise Import</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('HISTORY')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeMode === 'HISTORY'
                ? 'bg-[#0D234B] text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Import History ({historyData?.length || 0})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${API_URL}/imports/templates/franchise`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-amber-600" />
            <span>AuctionOS_Franchise_Import_Template.xlsx</span>
          </a>
          <a
            href={`${API_URL}/imports/templates/player?tournamentId=${encodeURIComponent(tournamentId)}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            <span>AuctionOS_Player_Import_Template.xlsx</span>
          </a>
        </div>
      </div>

      {activeMode === 'HISTORY' ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs overflow-x-auto">
          <h3 className="text-sm font-black text-slate-900 mb-4">Audit History of Excel Uploads</h3>
          {historyData && historyData.length > 0 ? (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <th className="p-3">Type</th>
                  <th className="p-3">File Name</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Valid</th>
                  <th className="p-3">Duplicates</th>
                  <th className="p-3">Invalid</th>
                  <th className="p-3">Imported</th>
                  <th className="p-3">Skipped</th>
                  <th className="p-3">Uploaded At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyData.map((h: any) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="p-3 font-black">{h.importType || 'PLAYER'}</td>
                    <td className="p-3 font-medium text-slate-800">{h.fileName}</td>
                    <td className="p-3 font-bold">{h.totalRows}</td>
                    <td className="p-3 text-emerald-700 font-bold">{h.validRows}</td>
                    <td className="p-3 text-amber-700 font-bold">{h.duplicateRows || 0}</td>
                    <td className="p-3 text-rose-700 font-bold">{h.invalidRows}</td>
                    <td className="p-3 text-blue-700 font-black">{h.importedRows}</td>
                    <td className="p-3 text-slate-500">{h.skippedRows}</td>
                    <td className="p-3 text-slate-400">{new Date(h.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-500">No Excel imports recorded for this tournament yet.</p>
          )}
        </div>
      ) : resultSummary ? (
        <div className="bg-white rounded-3xl border border-emerald-200 p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">
                {activeMode === 'FRANCHISE' ? 'Franchise Import Complete' : 'Player Roster Import Complete'}
              </h3>
              <p className="text-xs text-slate-500">
                Authoritative transaction committed without duplicate entries.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Total Rows', val: resultSummary.totalRows },
              { label: 'Imported', val: resultSummary.importedRows, cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
              { label: 'Skipped', val: resultSummary.skippedRows, cls: 'text-slate-700 bg-slate-50 border-slate-200' },
              { label: 'Duplicates', val: resultSummary.duplicateRows || 0, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
              { label: 'Invalid', val: resultSummary.invalidRows || 0, cls: 'text-rose-700 bg-rose-50 border-rose-200' }
            ].map((s) => (
              <div key={s.label} className={`p-3 rounded-2xl border text-center ${s.cls || 'bg-slate-50 border-slate-200'}`}>
                <span className="text-[10px] font-bold uppercase block opacity-75">{s.label}</span>
                <span className="text-xl font-black tabular-nums">{s.val}</span>
              </div>
            ))}
          </div>

          {resultSummary.ownersPendingHostCreation?.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <strong className="block mb-1">Owner Accounts Requiring Host Provisioning (No Passwords Stored in Excel):</strong>
              <span>
                The following emails do not have AuctionOS accounts yet: {resultSummary.ownersPendingHostCreation.join(', ')}. Create their temporary credentials in the Host Owners panel.
              </span>
            </div>
          )}

          <div className="flex gap-3">
            <Button variant="primary" size="sm" onClick={resetUpload} icon={<Upload className="w-4 h-4" />}>
              Upload Another Workbook
            </Button>
          </div>
        </div>
      ) : !previewJob ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-slate-900">
                {activeMode === 'FRANCHISE'
                  ? 'Import Participating Franchises (.xlsx)'
                  : 'Import Player Pool (.xlsx)'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {activeMode === 'FRANCHISE'
                  ? 'Required: team_name, short_name. Optional: initial_purse, max_squad_size, min_squad_size, logo_url, description, owner_email.'
                  : 'Required: player_name, category, role, base_price. All statistics and custom statements are 100% OPTIONAL (blank cells stay blank, never 0).'}
              </p>
            </div>
            <a
              href={templateUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0"
            >
              <Download className="w-4 h-4 text-blue-600" />
              <span>Download {activeMode === 'FRANCHISE' ? 'Franchise' : 'Player'} Template</span>
            </a>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleUpload} className="space-y-4">
            <div className="border-2 border-dashed border-slate-200 hover:border-blue-500 rounded-3xl p-8 transition-colors bg-slate-50/50 text-center">
              <FileSpreadsheet className="w-10 h-10 text-blue-600 mx-auto mb-3" />
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full max-w-md mx-auto text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
              />
              {file && (
                <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                  <FileCheck className="w-4 h-4 text-emerald-600" />
                  <span>{file.name} ({(file.size / 1024).toFixed(1)} KB)</span>
                </div>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={!file || uploading}
              icon={uploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            >
              {uploading ? 'Validating Workbook...' : 'Upload & Preview Validation'}
            </Button>
          </form>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Validation Summary Header */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Preview: {previewJob.fileName}
                </h3>
                <p className="text-xs text-slate-500">
                  Review validation results before committing rows to database. Duplicates are skipped safely.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(previewJob.invalidCount > 0 || previewJob.duplicateCount > 0) && (
                  <Button variant="outline" size="sm" onClick={handleDownloadErrors} icon={<Download className="w-3.5 h-3.5" />}>
                    Download Error Report (.xlsx)
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={resetUpload}>
                  Upload Different File
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Rows</span>
                <span className="text-xl font-black">{previewJob.totalRows}</span>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Valid To Import</span>
                <span className="text-xl font-black text-emerald-800">{previewJob.validCount}</span>
              </div>
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-center">
                <span className="text-[10px] font-bold uppercase text-amber-700 block">Duplicate Rows</span>
                <span className="text-xl font-black text-amber-800">{previewJob.duplicateCount || 0}</span>
              </div>
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-center">
                <span className="text-[10px] font-bold uppercase text-rose-700 block">Invalid Rows</span>
                <span className="text-xl font-black text-rose-800">
                  {Math.max(0, (previewJob.invalidCount || 0) - (previewJob.duplicateCount || 0))}
                </span>
              </div>
            </div>

            {/* Unknown Columns Disclosure */}
            {previewJob.unknownColumns?.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Unknown Columns Detected (Reported &amp; Not Silently Imported):</strong>{' '}
                  {previewJob.unknownColumns.join(', ')}. To import these as custom data, define matching Tournament Custom Fields with Excel import enabled.
                </div>
              </div>
            )}

            {/* Explicit Purse Conflict Choice for Franchises */}
            {activeMode === 'FRANCHISE' && previewJob.hasPurseConflict && (
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 space-y-2.5">
                <div className="text-xs font-black text-blue-950">
                  Purse Mode Confirmation Required (Universal Purse: ₹{Number(previewJob.tournamentInitialPurse || 0).toLocaleString()})
                </div>
                <p className="text-xs text-blue-800">
                  Your spreadsheet contains initial purse values differing from the tournament&apos;s Universal Purse. Select how to proceed:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${purseHandlingMode === 'USE_IMPORTED' ? 'bg-white border-blue-600 shadow-xs' : 'bg-white/60 border-blue-200'}`}>
                    <input
                      type="radio"
                      name="purseHandling"
                      checked={purseHandlingMode === 'USE_IMPORTED'}
                      onChange={() => setPurseHandlingMode('USE_IMPORTED')}
                      className="mt-0.5"
                    />
                    <span className="text-xs">
                      <strong className="block text-slate-900">Keep Imported Individual Purses</strong>
                      <span className="text-slate-600">Use each row&apos;s `initial_purse` (switches tournament to Imported Purse mode).</span>
                    </span>
                  </label>
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${purseHandlingMode === 'USE_UNIVERSAL' ? 'bg-white border-blue-600 shadow-xs' : 'bg-white/60 border-blue-200'}`}>
                    <input
                      type="radio"
                      name="purseHandling"
                      checked={purseHandlingMode === 'USE_UNIVERSAL'}
                      onChange={() => setPurseHandlingMode('USE_UNIVERSAL')}
                      className="mt-0.5"
                    />
                    <span className="text-xs">
                      <strong className="block text-slate-900">Override With Universal Purse</strong>
                      <span className="text-slate-600">Assign ₹{Number(previewJob.tournamentInitialPurse || 0).toLocaleString()} equally to every imported franchise.</span>
                    </span>
                  </label>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-bold">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button
                variant="primary"
                size="md"
                disabled={previewJob.validCount === 0 || confirming}
                onClick={handleConfirm}
              >
                {confirming ? 'Importing Valid Records...' : `Confirm & Import ${previewJob.validCount} Valid Row(s)`}
              </Button>
            </div>
          </div>

          {/* Row-Level Preview Table */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] sticky top-0">
                  <th className="p-2.5">Row #</th>
                  <th className="p-2.5">{activeMode === 'FRANCHISE' ? 'Franchise' : 'Player'}</th>
                  <th className="p-2.5">{activeMode === 'FRANCHISE' ? 'Code / Purse' : 'Category / Role / Base'}</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Validation Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(previewJob.previewRows || []).map((r: any) => (
                  <tr key={r.rowIndex} className={r.isValid ? 'bg-white' : r.isDuplicate ? 'bg-amber-50/40' : 'bg-rose-50/50'}>
                    <td className="p-2.5 font-mono text-slate-500">#{r.rowIndex}</td>
                    <td className="p-2.5 font-bold text-slate-900">
                      {activeMode === 'FRANCHISE' ? r.mapped?.team_name || '—' : r.mapped?.fullName || '—'}
                    </td>
                    <td className="p-2.5 text-slate-600">
                      {activeMode === 'FRANCHISE' ? (
                        <span>
                          {r.mapped?.short_name || '—'} • ₹{Number(r.mapped?.initial_purse ?? previewJob.tournamentInitialPurse ?? 50000).toLocaleString()}
                          {r.ownerAccountStatus === 'EXISTING' && ' • Existing Owner Found'}
                          {r.ownerAccountStatus === 'NEEDS_HOST_CREATION' && ' • Host Account Required'}
                        </span>
                      ) : (
                        <span>
                          {r.mapped?.playerCategory} • {r.mapped?.role} • ₹{Number(r.mapped?.basePrice || 0).toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5">
                      {r.isValid ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10px]">VALID</span>
                      ) : r.isDuplicate ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px]">DUPLICATE</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black text-[10px]">INVALID</span>
                      )}
                    </td>
                    <td className="p-2.5 text-slate-600">
                      {r.errors?.length ? (
                        <span className="text-rose-700 font-medium">{r.errors.join(' ')}</span>
                      ) : (
                        <span className="text-emerald-700">Ready</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
