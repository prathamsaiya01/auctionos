'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getRuntimeApiUrl } from '@/lib/runtimeUrls';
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
      const res = await fetch(`${getRuntimeApiUrl()}/imports/jobs/${previewJob.importJobId}/errors`, {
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

  const runtimeApiUrl = getRuntimeApiUrl();
  const templateUrl =
    activeMode === 'FRANCHISE'
      ? `${runtimeApiUrl}/imports/templates/franchise`
      : `${runtimeApiUrl}/imports/templates/player?tournamentId=${encodeURIComponent(tournamentId)}`;

  return (
    <div className="space-y-6">
      {/* Top Mode Selector & Separate Deliverable Downloads */}
      <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-5 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveMode('PLAYER');
              resetUpload();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeMode === 'PLAYER'
                ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border border-[#F0C56C]/70 shadow-sm'
                : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/40 hover:bg-[#FFF3D6]'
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
                ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border border-[#F0C56C]/70 shadow-sm'
                : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/40 hover:bg-[#FFF3D6]'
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
                ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border border-[#F0C56C]/70 shadow-sm'
                : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/40 hover:bg-[#FFF3D6]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Import History ({historyData?.length || 0})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${runtimeApiUrl}/imports/templates/franchise`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FFFDF7] hover:bg-[#FFF3D6] text-[#452016] border border-[#B77B28]/50 text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#B77B28]" />
            <span>AuctionOS_Franchise_Import_Template.xlsx</span>
          </a>
          <a
            href={`${runtimeApiUrl}/imports/templates/player?tournamentId=${encodeURIComponent(tournamentId)}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#075C4C]/10 hover:bg-[#075C4C]/18 text-[#075C4C] border border-[#075C4C]/35 text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#075C4C]" />
            <span>AuctionOS_Player_Import_Template.xlsx</span>
          </a>
        </div>
      </div>

      {activeMode === 'HISTORY' ? (
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 shadow-xl overflow-x-auto">
          <h3 className="font-display text-base font-black uppercase tracking-wider text-[#452016] mb-4">Audit History of Excel Uploads</h3>
          {historyData && historyData.length > 0 ? (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#FFF3D6] border-b border-[#B77B28]/40 text-[#6E3B1F] uppercase text-[10px]">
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
              <tbody className="divide-y divide-[#B77B28]/20">
                {historyData.map((h: any) => (
                  <tr key={h.id} className="hover:bg-[#FFFDF7]">
                    <td className="p-3 font-black text-[#452016]">{h.importType || 'PLAYER'}</td>
                    <td className="p-3 font-medium text-[#452016]">{h.fileName}</td>
                    <td className="p-3 font-bold text-[#452016]">{h.totalRows}</td>
                    <td className="p-3 text-[#075C4C] font-bold">{h.validRows}</td>
                    <td className="p-3 text-[#9A5B13] font-bold">{h.duplicateRows || 0}</td>
                    <td className="p-3 text-[#8D1619] font-bold">{h.invalidRows}</td>
                    <td className="p-3 text-[#075C4C] font-black">{h.importedRows}</td>
                    <td className="p-3 text-[#6E3B1F]">{h.skippedRows}</td>
                    <td className="p-3 text-[#6E3B1F]">{new Date(h.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-[#6E3B1F]">No Excel imports recorded for this tournament yet.</p>
          )}
        </div>
      ) : resultSummary ? (
        <div className="parchment-card rounded-3xl border-2 border-[#075C4C]/60 p-8 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#075C4C]/12 border border-[#075C4C]/35 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-[#075C4C]" />
            </div>
            <div>
              <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">
                {activeMode === 'FRANCHISE' ? 'Franchise Import Complete' : 'Player Roster Import Complete'}
              </h3>
              <p className="text-xs text-[#6E3B1F]">
                Authoritative transaction committed without duplicate entries.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Total Rows', val: resultSummary.totalRows, cls: 'text-[#452016] bg-[#FFFDF7] border-[#B77B28]/40' },
              { label: 'Imported', val: resultSummary.importedRows, cls: 'text-[#075C4C] bg-[#075C4C]/10 border-[#075C4C]/35' },
              { label: 'Skipped', val: resultSummary.skippedRows, cls: 'text-[#6E3B1F] bg-[#FFFDF7] border-[#B77B28]/35' },
              { label: 'Duplicates', val: resultSummary.duplicateRows || 0, cls: 'text-[#9A5B13] bg-[#B77B28]/15 border-[#B77B28]/45' },
              { label: 'Invalid', val: resultSummary.invalidRows || 0, cls: 'text-[#8D1619] bg-[#8D1619]/10 border-[#8D1619]/35' }
            ].map((s) => (
              <div key={s.label} className={`p-3 rounded-2xl border text-center ${s.cls}`}>
                <span className="text-[10px] font-bold uppercase block opacity-80">{s.label}</span>
                <span className="text-xl font-black tabular-nums">{s.val}</span>
              </div>
            ))}
          </div>

          {resultSummary.ownersPendingHostCreation?.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#FFF3D6] border border-[#B77B28]/50 text-xs text-[#452016]">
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
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-8 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">
                {activeMode === 'FRANCHISE'
                  ? 'Import Participating Franchises (.xlsx)'
                  : 'Import Player Pool (.xlsx)'}
              </h3>
              <p className="text-xs text-[#6E3B1F] mt-1">
                {activeMode === 'FRANCHISE'
                  ? 'Required: team_name, short_name. Optional: initial_purse, max_squad_size, min_squad_size, logo_url, description, owner_email.'
                  : 'Required: player_name, category, role, base_price. Optional: is_marquee (YES/NO), marquee_card_no, stats & custom fields (blank cells stay blank, never 0).'}
              </p>
            </div>
            <a
              href={templateUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FFFDF7] hover:bg-[#FFF3D6] border border-[#B77B28]/50 text-[#452016] text-xs font-bold shrink-0"
            >
              <Download className="w-4 h-4 text-[#8D1619]" />
              <span>Download {activeMode === 'FRANCHISE' ? 'Franchise' : 'Player'} Template</span>
            </a>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#8D1619]/10 border border-[#8D1619]/35 text-xs text-[#8D1619] font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleUpload} className="space-y-4">
            <div className="border-2 border-dashed border-[#B77B28]/60 hover:border-[#8D1619] rounded-3xl p-8 transition-colors bg-[#FFFDF7]/85 text-center">
              <FileSpreadsheet className="w-10 h-10 text-[#8D1619] mx-auto mb-3" />
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full max-w-md mx-auto text-xs text-[#6E3B1F] file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border file:border-[#B77B28]/50 file:text-xs file:font-bold file:bg-[#FFF3D6] file:text-[#452016] hover:file:bg-[#F4D79D] cursor-pointer"
              />
              {file && (
                <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#075C4C]/12 border border-[#075C4C]/35 text-xs font-bold text-[#075C4C]">
                  <FileCheck className="w-4 h-4 text-[#075C4C]" />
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
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-black uppercase tracking-wide text-[#452016]">
                  Preview: {previewJob.fileName}
                </h3>
                <p className="text-xs text-[#6E3B1F]">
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
              <div className="p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/40 text-center">
                <span className="text-[10px] font-bold uppercase text-[#6E3B1F] block">Total Rows</span>
                <span className="text-xl font-black text-[#452016]">{previewJob.totalRows}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#075C4C]/10 border border-[#075C4C]/35 text-center">
                <span className="text-[10px] font-bold uppercase text-[#075C4C] block">Valid To Import</span>
                <span className="text-xl font-black text-[#075C4C]">{previewJob.validCount}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#B77B28]/15 border border-[#B77B28]/45 text-center">
                <span className="text-[10px] font-bold uppercase text-[#9A5B13] block">Duplicate Rows</span>
                <span className="text-xl font-black text-[#9A5B13]">{previewJob.duplicateCount || 0}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#8D1619]/10 border border-[#8D1619]/35 text-center">
                <span className="text-[10px] font-bold uppercase text-[#8D1619] block">Invalid Rows</span>
                <span className="text-xl font-black text-[#8D1619]">
                  {Math.max(0, (previewJob.invalidCount || 0) - (previewJob.duplicateCount || 0))}
                </span>
              </div>
            </div>

            {/* Unknown Columns Disclosure */}
            {previewJob.unknownColumns?.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#FFF3D6] border border-[#B77B28]/50 text-xs text-[#452016] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B77B28] shrink-0 mt-0.5" />
                <div>
                  <strong>Unknown Columns Detected (Reported &amp; Not Silently Imported):</strong>{' '}
                  {previewJob.unknownColumns.join(', ')}. To import these as custom data, define matching Tournament Custom Fields with Excel import enabled.
                </div>
              </div>
            )}

            {/* Explicit Purse Conflict Choice for Franchises */}
            {activeMode === 'FRANCHISE' && previewJob.hasPurseConflict && (
              <div className="p-4 rounded-2xl bg-[#FFFDF7] border-2 border-[#B77B28]/60 space-y-2.5">
                <div className="text-xs font-black text-[#452016]">
                  Purse Mode Confirmation Required (Universal Purse: ₹{Number(previewJob.tournamentInitialPurse || 0).toLocaleString()})
                </div>
                <p className="text-xs text-[#6E3B1F]">
                  Your spreadsheet contains initial purse values differing from the tournament&apos;s Universal Purse. Select how to proceed:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${purseHandlingMode === 'USE_IMPORTED' ? 'bg-[#FFF3D6] border-[#8D1619] shadow-xs' : 'bg-white border-[#B77B28]/40'}`}>
                    <input
                      type="radio"
                      name="purseHandling"
                      checked={purseHandlingMode === 'USE_IMPORTED'}
                      onChange={() => setPurseHandlingMode('USE_IMPORTED')}
                      className="mt-0.5 accent-[#8D1619]"
                    />
                    <span className="text-xs">
                      <strong className="block text-[#452016]">Keep Imported Individual Purses</strong>
                      <span className="text-[#6E3B1F]">Use each row&apos;s `initial_purse` (switches tournament to Imported Purse mode).</span>
                    </span>
                  </label>
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${purseHandlingMode === 'USE_UNIVERSAL' ? 'bg-[#FFF3D6] border-[#8D1619] shadow-xs' : 'bg-white border-[#B77B28]/40'}`}>
                    <input
                      type="radio"
                      name="purseHandling"
                      checked={purseHandlingMode === 'USE_UNIVERSAL'}
                      onChange={() => setPurseHandlingMode('USE_UNIVERSAL')}
                      className="mt-0.5 accent-[#8D1619]"
                    />
                    <span className="text-xs">
                      <strong className="block text-[#452016]">Override With Universal Purse</strong>
                      <span className="text-[#6E3B1F]">Assign ₹{Number(previewJob.tournamentInitialPurse || 0).toLocaleString()} equally to every imported franchise.</span>
                    </span>
                  </label>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-[#8D1619]/10 border border-[#8D1619]/35 text-xs text-[#8D1619] font-bold">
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
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-4 shadow-xl overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#FFF3D6] border-b border-[#B77B28]/40 text-[#6E3B1F] uppercase text-[10px] sticky top-0">
                  <th className="p-2.5">Row #</th>
                  <th className="p-2.5">{activeMode === 'FRANCHISE' ? 'Franchise' : 'Player'}</th>
                  <th className="p-2.5">{activeMode === 'FRANCHISE' ? 'Code / Purse' : 'Category / Role / Base'}</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Validation Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B77B28]/20">
                {(previewJob.previewRows || []).map((r: any) => (
                  <tr key={r.rowIndex} className={r.isValid ? 'bg-[#FFFDF7]' : r.isDuplicate ? 'bg-[#FFF3D6]' : 'bg-[#8D1619]/8'}>
                    <td className="p-2.5 font-mono text-[#6E3B1F]">#{r.rowIndex}</td>
                    <td className="p-2.5 font-bold text-[#452016]">
                      {activeMode === 'FRANCHISE' ? r.mapped?.team_name || '—' : r.mapped?.fullName || '—'}
                    </td>
                    <td className="p-2.5 text-[#6E3B1F]">
                      {activeMode === 'FRANCHISE' ? (
                        <span>
                          {r.mapped?.short_name || '—'} • ₹{Number(r.mapped?.initial_purse ?? previewJob.tournamentInitialPurse ?? 50000).toLocaleString()}
                          {r.ownerAccountStatus === 'EXISTING' && ' • Existing Owner Found'}
                          {r.ownerAccountStatus === 'NEEDS_HOST_CREATION' && ' • Host Account Required'}
                        </span>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>
                            {r.mapped?.playerCategory} • {r.mapped?.role} • ₹{Number(r.mapped?.basePrice || 0).toLocaleString()}
                          </span>
                          {r.mapped?.isMarquee ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#650F13] text-[#F0C56C] border border-[#D99A27] text-[9px] font-black uppercase">
                              MARQUEE{r.mapped?.marqueeCardNo ? ` • CARD ${String(r.mapped.marqueeCardNo).padStart(2, '0')}` : ''}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-[#FFF3D6] text-[#6E3B1F] border border-[#B77B28]/40 text-[9px] font-bold uppercase">
                              REGULAR
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5">
                      {r.isValid ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#075C4C]/15 text-[#075C4C] font-black text-[10px]">VALID</span>
                      ) : r.isDuplicate ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#B77B28]/20 text-[#9A5B13] font-black text-[10px]">DUPLICATE</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#8D1619]/15 text-[#8D1619] font-black text-[10px]">INVALID</span>
                      )}
                    </td>
                    <td className="p-2.5 text-[#6E3B1F]">
                      {r.errors?.length ? (
                        <span className="text-[#8D1619] font-medium">{r.errors.join(' ')}</span>
                      ) : (
                        <span className="text-[#075C4C] font-semibold">Ready</span>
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
