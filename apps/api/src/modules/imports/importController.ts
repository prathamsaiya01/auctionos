import { Response, NextFunction } from 'express';
import { prisma, LotStatus } from '@auctionos/database';
import { AuthenticatedRequest } from '../../middleware/auth';
import { requireHostTournamentAccess } from '../../middleware/tournamentAccess';
import { ExcelImportService } from './importService';
import ExcelJS from 'exceljs';
import { TournamentService } from '../tournaments/tournamentService';
import { resolveUniquePlayerNumber } from '../players/playerNumberHelper';

interface UploadJobEntry {
  importType: 'PLAYER' | 'FRANCHISE';
  tournamentId: string;
  fileName: string;
  fileSize: number;
  headers: string[];
  rows: Record<string, any>[];
  unknownColumns: string[];
  missingRequiredColumns: string[];
  hasPurseConflict?: boolean;
  tournamentInitialPurse?: number;
  suggestedMapping?: any;
  parsedRows: any[];
  confirmed?: boolean;
}

const uploadJobs = new Map<string, UploadJobEntry>();

export class ImportController {
  // =========================================================================
  // SEPARATE TEMPLATE DOWNLOADS (FRANCHISE & PLAYER)
  // =========================================================================

  static async downloadTemplate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const type = String(req.params.type || 'player').toLowerCase();
      const tournamentId = req.query.tournamentId ? String(req.query.tournamentId) : undefined;

      if (type === 'franchise' || type === 'franchises') {
        const workbook = await ExcelImportService.buildFranchiseTemplateWorkbook();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="AuctionOS_Franchise_Import_Template.xlsx"');
        await workbook.xlsx.write(res);
        res.end();
        return;
      }

      const workbook = await ExcelImportService.buildPlayerTemplateWorkbook(tournamentId);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="AuctionOS_Player_Import_Template.xlsx"');
      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // FRANCHISE EXCEL IMPORT ENGINE
  // =========================================================================

  static async uploadFranchises(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const file = req.file;
      const tournamentId = String(req.body.tournamentId || req.query.tournamentId || '');
      if (!file) {
        res.status(400).json({ success: false, message: 'Please upload a Franchise Excel file (.xlsx).' });
        return;
      }
      if (!tournamentId) {
        res.status(400).json({ success: false, message: 'tournamentId is required.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canManageTeams');
      if (!access) return;

      const { headers, rows } = await ExcelImportService.parseWorkbook(file.buffer, ['Franchises']);
      const validation = await ExcelImportService.validateFranchiseRows(tournamentId, headers, rows);

      const validCount = validation.parsedRows.filter((r) => r.isValid).length;
      const duplicateCount = validation.parsedRows.filter((r) => r.isDuplicate).length;
      const invalidCount = validation.parsedRows.length - validCount;

      const importJobId = `fr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      uploadJobs.set(importJobId, {
        importType: 'FRANCHISE',
        tournamentId,
        fileName: file.originalname,
        fileSize: file.size,
        headers,
        rows,
        unknownColumns: validation.unknownColumns,
        missingRequiredColumns: validation.missingRequiredColumns,
        hasPurseConflict: validation.hasPurseConflict,
        tournamentInitialPurse: validation.tournamentInitialPurse,
        parsedRows: validation.parsedRows
      });

      res.json({
        success: true,
        data: {
          importJobId,
          importType: 'FRANCHISE',
          fileName: file.originalname,
          totalRows: validation.parsedRows.length,
          validCount,
          invalidCount,
          duplicateCount,
          unknownColumns: validation.unknownColumns,
          missingRequiredColumns: validation.missingRequiredColumns,
          hasPurseConflict: validation.hasPurseConflict,
          tournamentInitialPurse: validation.tournamentInitialPurse,
          previewRows: validation.parsedRows.slice(0, 100)
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: `Failed to parse Franchise Excel file: ${err.message}` });
    }
  }

  static async confirmFranchiseImport(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { importJobId, tournamentId, purseHandlingMode } = req.body;
      const job = uploadJobs.get(importJobId);
      if (!job || job.importType !== 'FRANCHISE' || job.tournamentId !== tournamentId) {
        res.status(404).json({ success: false, message: 'Franchise import session expired or invalid. Please re-upload.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canManageTeams');
      if (!access) return;

      // Re-validate live against DB state so repeated confirm calls NEVER create duplicate franchises!
      const liveValidation = await ExcelImportService.validateFranchiseRows(
        tournamentId,
        job.headers,
        job.rows
      );

      if (liveValidation.missingRequiredColumns.length > 0) {
        res.status(400).json({
          success: false,
          message: `Cannot import: missing required columns (${liveValidation.missingRequiredColumns.join(', ')}).`
        });
        return;
      }

      if (
        liveValidation.hasPurseConflict &&
        purseHandlingMode !== 'USE_IMPORTED' &&
        purseHandlingMode !== 'USE_UNIVERSAL'
      ) {
        res.status(400).json({
          success: false,
          code: 'PURSE_CONFLICT_CHOICE_REQUIRED',
          message:
            'Imported sheet contains initial_purse values differing from tournament Universal Purse. Explicitly specify purseHandlingMode ("USE_IMPORTED" or "USE_UNIVERSAL").'
        });
        return;
      }

      const validRows = liveValidation.parsedRows.filter((r) => r.isValid);
      const duplicateRows = liveValidation.parsedRows.filter((r) => r.isDuplicate).length;
      const invalidRows = liveValidation.parsedRows.length - validRows.length - duplicateRows;

      const PRESET_COLORS = ['#2563EB', '#DC2626', '#059669', '#D97706', '#7C3AED', '#0284C7', '#EA580C', '#0F172A'];
      const ownersPendingHostCreation: string[] = [];
      let importedCount = 0;

      const createdTeams = await prisma.$transaction(async (tx) => {
        const created: any[] = [];
        let colorIdx = await tx.team.count({ where: { tournamentId } });

        for (const row of validRows) {
          const m = row.mapped;
          const resolvedPurseNum =
            purseHandlingMode === 'USE_UNIVERSAL'
              ? liveValidation.tournamentInitialPurse
              : m.initial_purse ?? liveValidation.tournamentInitialPurse;
          const purseBig = BigInt(resolvedPurseNum);

          const team = await tx.team.create({
            data: {
              tournamentId,
              name: m.team_name,
              abbreviation: m.short_name,
              logoUrl: m.logo_url || null,
              description: m.description || null,
              minSquadSize: m.min_squad_size ?? null,
              maxSquadSize: m.max_squad_size ?? null,
              color: PRESET_COLORS[colorIdx % PRESET_COLORS.length],
              initialPurse: purseBig,
              remainingPurse: purseBig,
              purseLedgers: {
                create: {
                  actorId: req.user!.id,
                  entryType: 'INITIAL',
                  amount: purseBig,
                  balanceAfter: purseBig,
                  description: `Excel Franchise Import (${purseHandlingMode || 'DEFAULT'})`
                }
              }
            }
          });
          colorIdx += 1;

          if (row.ownerAccountStatus === 'EXISTING' && row.existingOwnerId) {
            await tx.teamMembership.upsert({
              where: { teamId_userId: { teamId: team.id, userId: row.existingOwnerId } },
              update: {
                status: 'APPROVED',
                role: 'PRIMARY_OWNER',
                canBid: true,
                canManageSquad: true,
                reviewedAt: new Date(),
                reviewedById: req.user!.id
              },
              create: {
                teamId: team.id,
                userId: row.existingOwnerId,
                role: 'PRIMARY_OWNER',
                status: 'APPROVED',
                canBid: true,
                canManageSquad: true,
                reviewedAt: new Date(),
                reviewedById: req.user!.id
              }
            });
          } else if (row.ownerAccountStatus === 'NEEDS_HOST_CREATION' && m.owner_email) {
            ownersPendingHostCreation.push(m.owner_email);
          }

          created.push({
            ...team,
            initialPurse: Number(team.initialPurse),
            remainingPurse: Number(team.remainingPurse)
          });
          importedCount += 1;
        }

        if (purseHandlingMode === 'USE_IMPORTED' && liveValidation.hasPurseConflict) {
          await tx.tournamentSettings.updateMany({
            where: { tournamentId },
            data: { purseMode: 'IMPORTED' }
          });
        }

        await tx.excelImport.create({
          data: {
            tournamentId,
            importType: 'FRANCHISE',
            importedById: req.user!.id,
            fileName: job.fileName,
            fileSize: job.fileSize,
            totalRows: liveValidation.parsedRows.length,
            validRows: validRows.length,
            invalidRows: Math.max(0, invalidRows),
            duplicateRows,
            importedRows: importedCount,
            skippedRows: liveValidation.parsedRows.length - importedCount,
            status: 'COMPLETED',
            errorSummary: liveValidation.parsedRows
              .filter((r) => !r.isValid)
              .map((r) => ({ rowIndex: r.rowIndex, name: r.mapped.team_name, errors: r.errors })) as any
          }
        });

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId,
            actorId: req.user!.id,
            action: 'FRANCHISE_EXCEL_IMPORTED',
            details: {
              fileName: job.fileName,
              importedCount,
              skippedRows: liveValidation.parsedRows.length - importedCount,
              purseHandlingMode: purseHandlingMode || 'DEFAULT'
            }
          }
        });

        return created;
      }, { maxWait: 10000, timeout: 60000 });

      job.confirmed = true;

      res.status(201).json({
        success: true,
        message: `Imported ${importedCount} franchises cleanly.${
          duplicateRows > 0 ? ` Skipped ${duplicateRows} duplicate(s).` : ''
        }`,
        data: {
          importedRows: importedCount,
          skippedRows: liveValidation.parsedRows.length - importedCount,
          duplicateRows,
          invalidRows: Math.max(0, invalidRows),
          totalRows: liveValidation.parsedRows.length,
          unknownColumns: liveValidation.unknownColumns,
          ownersPendingHostCreation,
          teams: createdTeams
        }
      });
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // PLAYER EXCEL IMPORT ENGINE (STRICT OPTIONAL STATS + CUSTOM FIELDS)
  // =========================================================================

  static async uploadPlayers(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const file = req.file;
      const tournamentId = String(req.body.tournamentId || req.query.tournamentId || '');
      if (!file) {
        res.status(400).json({ success: false, message: 'Please upload a Player Excel file (.xlsx).' });
        return;
      }
      if (!tournamentId) {
        res.status(400).json({ success: false, message: 'tournamentId is required.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canManagePlayers');
      if (!access) return;

      const updateExisting = String(req.body.updateExisting || req.query.updateExisting || '').toLowerCase() === 'true';
      const { headers, rows } = await ExcelImportService.parseWorkbook(file.buffer, ['Players']);
      const validation = await ExcelImportService.validatePlayerRows(tournamentId, headers, rows, undefined, {
        updateExisting
      });

      const validCount = validation.parsedRows.filter((r) => r.isValid).length;
      const duplicateCount = validation.parsedRows.filter((r) => r.isDuplicate).length;
      const invalidCount = validation.parsedRows.length - validCount;

      const importJobId = `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      uploadJobs.set(importJobId, {
        importType: 'PLAYER',
        tournamentId,
        fileName: file.originalname,
        fileSize: file.size,
        headers,
        rows,
        unknownColumns: validation.unknownColumns,
        missingRequiredColumns: validation.missingRequiredColumns,
        suggestedMapping: ExcelImportService.detectColumnMapping(headers),
        parsedRows: validation.parsedRows
      });

      res.json({
        success: true,
        data: {
          importJobId,
          importType: 'PLAYER',
          fileName: file.originalname,
          totalRows: validation.parsedRows.length,
          validCount,
          invalidCount,
          duplicateCount,
          headers,
          unknownColumns: validation.unknownColumns,
          missingRequiredColumns: validation.missingRequiredColumns,
          allowedCategories: validation.allowedCategories,
          previewRows: validation.parsedRows.slice(0, 100)
        }
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: `Failed to parse Player Excel file: ${err.message}` });
    }
  }

  static async confirmPlayerImport(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { importJobId, tournamentId, targetAuctionId, customMapping, autoQueue = true, updateExisting = false } = req.body;
      const job = uploadJobs.get(importJobId);
      if (!job || job.tournamentId !== tournamentId) {
        res.status(404).json({ success: false, message: 'Import session expired. Please upload file again.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, tournamentId, 'canManagePlayers');
      if (!access) return;

      const liveValidation = await ExcelImportService.validatePlayerRows(
        tournamentId,
        job.headers,
        job.rows,
        customMapping,
        { updateExisting: Boolean(updateExisting) }
      );

      if (liveValidation.missingRequiredColumns.length > 0) {
        res.status(400).json({
          success: false,
          message: `Cannot import: missing required columns (${liveValidation.missingRequiredColumns.join(', ')}).`
        });
        return;
      }

      const validRows = liveValidation.parsedRows.filter((r) => r.isValid);
      const duplicateRows = liveValidation.parsedRows.filter((r) => r.isDuplicate).length;
      const invalidRows = Math.max(0, liveValidation.parsedRows.length - validRows.length - duplicateRows);

      let resolvedAuctionId = targetAuctionId || null;
      if (!resolvedAuctionId && autoQueue) {
        const primaryAuction = await prisma.auction.findFirst({
          where: { tournamentId },
          orderBy: { createdAt: 'asc' },
          select: { id: true }
        });
        resolvedAuctionId = primaryAuction?.id || null;
      }

      let currentMaxLotSequence = 0;
      if (resolvedAuctionId) {
        const lastLot = await prisma.auctionLot.findFirst({
          where: { auctionId: resolvedAuctionId },
          orderBy: { sequenceOrder: 'desc' },
          select: { sequenceOrder: true }
        });
        currentMaxLotSequence = lastLot?.sequenceOrder || 0;
      }

      let importedCount = 0;

      await prisma.$transaction(async (tx) => {
        for (const row of validRows) {
          const p = row.mapped;

          if (row.willUpdateExisting) {
            const existingPlayer = await tx.player.findFirst({
              where: {
                tournamentId,
                fullName: { equals: p.fullName, mode: 'insensitive' }
              },
              include: { stats: true }
            });

            if (existingPlayer) {
              // Merge strictly non-blank incoming cells; blank Excel cells NEVER overwrite manual edits/notes/stats
              const nonNullStatsUpdate: Record<string, any> = {};
              for (const [k, v] of Object.entries(p.stats || {})) {
                if (v !== null && v !== undefined && String(v).trim() !== '') {
                  nonNullStatsUpdate[k] = v;
                }
              }

              const existingCf = (existingPlayer.customFieldsJson as Record<string, any>) || {};
              const mergedCf =
                Object.keys(p.customFields).length > 0 ? { ...existingCf, ...p.customFields } : undefined;

              await tx.player.update({
                where: { id: existingPlayer.id },
                data: {
                  updatedById: req.user!.id,
                  ...(p.photoUrl ? { photoUrl: p.photoUrl } : {}),
                  ...(p.dateOfBirth ? { dateOfBirth: new Date(p.dateOfBirth) } : {}),
                  ...(p.age !== null && p.age !== undefined ? { age: p.age } : {}),
                  ...(p.city ? { city: p.city } : {}),
                  ...(p.battingStyle ? { battingStyle: p.battingStyle } : {}),
                  ...(p.bowlingStyle ? { bowlingStyle: p.bowlingStyle } : {}),
                  ...(p.previousTeam ? { previousTeam: p.previousTeam } : {}),
                  ...(p.notes ? { notes: p.notes } : {}),
                  ...(p.auctionTags ? { auctionTags: p.auctionTags } : {}),
                  ...(p.internalAdminNotes ? { internalAdminNotes: p.internalAdminNotes } : {}),
                  ...(p.basePrice >= 0 && existingPlayer.allocationStatus === 'AVAILABLE'
                    ? { basePrice: BigInt(p.basePrice) }
                    : {}),
                  ...(mergedCf ? { customFieldsJson: mergedCf } : {})
                }
              });

              if (Object.keys(nonNullStatsUpdate).length > 0) {
                await tx.playerStatistics.upsert({
                  where: { playerId: existingPlayer.id },
                  update: nonNullStatsUpdate,
                  create: { playerId: existingPlayer.id, ...nonNullStatsUpdate }
                });
              }

              importedCount += 1;
              continue;
            }
          }

          const assignedNumber = await resolveUniquePlayerNumber(tx, tournamentId, p.playerNumber ?? null);
          const player = await tx.player.create({
            data: {
              tournamentId,
              playerNumber: assignedNumber,
              fullName: p.fullName,
              displayName: p.fullName.split(' ')[0],
              dateOfBirth: p.dateOfBirth ? new Date(p.dateOfBirth) : null,
              age: p.age ?? null,
              city: p.city ?? null,
              photoUrl: p.photoUrl ?? null,
              role: p.role,
              battingStyle: p.battingStyle ?? null,
              bowlingStyle: p.bowlingStyle ?? null,
              playerCategory: p.playerCategory,
              previousTeam: p.previousTeam ?? null,
              notes: p.notes ?? null,
              auctionTags: p.auctionTags ?? null,
              internalAdminNotes: p.internalAdminNotes ?? null,
              profileStatus: 'NOT_STARTED',
              customFieldsJson: Object.keys(p.customFields).length > 0 ? p.customFields : undefined,
              basePrice: BigInt(Math.max(0, p.basePrice)),
              isMarquee: Boolean(p.isMarquee),
              marqueeCardNo: p.isMarquee ? (p.marqueeCardNo ?? null) : null,
              isVerified: true,
              stats: {
                create: {
                  matches: p.stats.matches,
                  innings: p.stats.innings,
                  runs: p.stats.runs,
                  highestScore: p.stats.highestScore,
                  battingAverage: p.stats.battingAverage,
                  strikeRate: p.stats.strikeRate,
                  centuries: p.stats.centuries,
                  fifties: p.stats.fifties,
                  fours: p.stats.fours,
                  sixes: p.stats.sixes,
                  wickets: p.stats.wickets,
                  overs: p.stats.overs,
                  runsConceded: p.stats.runsConceded,
                  bowlingAverage: p.stats.bowlingAverage,
                  economy: p.stats.economy,
                  bestBowling: p.stats.bestBowling,
                  fiveWicketHauls: p.stats.fiveWicketHauls,
                  catches: p.stats.catches,
                  stumpings: p.stats.stumpings,
                  dismissals: p.stats.dismissals,
                  wicketkeepingExperience: p.stats.wicketkeepingExperience,
                  fieldingAchievements: p.stats.fieldingAchievements,
                  achievements: p.stats.achievements,
                  playerIntro: p.stats.playerIntro,
                  strengths: p.stats.strengths,
                  experience: p.stats.experience,
                  tournamentExperience: p.stats.tournamentExperience,
                  awards: p.stats.awards,
                  captaincyExperience: p.stats.captaincyExperience,
                  specialSkills: p.stats.specialSkills,
                  preferredBattingPosition: p.stats.preferredBattingPosition,
                  preferredBowlingType: p.stats.preferredBowlingType,
                  additionalNotes: p.stats.additionalNotes,
                  statsSource: p.stats.statsSource,
                  auctioneerNotes: p.stats.auctioneerNotes
                }
              },
              consents: {
                create: {
                  consentWhatsapp: true,
                  consentSMS: true,
                  consentEmail: true
                }
              }
            }
          });

          if (resolvedAuctionId && !p.isMarquee) {
            currentMaxLotSequence += 1;
            await tx.auctionLot.create({
              data: {
                auctionId: resolvedAuctionId,
                playerId: player.id,
                sequenceOrder: currentMaxLotSequence,
                basePrice: player.basePrice,
                currentBid: BigInt(0),
                status: LotStatus.QUEUED
              }
            });
          }

          importedCount += 1;
        }

        await tx.excelImport.create({
          data: {
            tournamentId,
            importType: 'PLAYER',
            importedById: req.user!.id,
            fileName: job.fileName,
            fileSize: job.fileSize,
            totalRows: liveValidation.parsedRows.length,
            validRows: validRows.length,
            invalidRows,
            duplicateRows,
            importedRows: importedCount,
            skippedRows: liveValidation.parsedRows.length - importedCount,
            status: 'COMPLETED',
            errorSummary: liveValidation.parsedRows
              .filter((r) => !r.isValid)
              .map((r) => ({ rowIndex: r.rowIndex, name: r.mapped.fullName, errors: r.errors })) as any
          }
        });

        await tx.tournamentAuditLog.create({
          data: {
            tournamentId,
            actorId: req.user!.id,
            action: 'PLAYER_EXCEL_IMPORTED',
            details: {
              fileName: job.fileName,
              importedCount,
              skippedRows: liveValidation.parsedRows.length - importedCount,
              duplicateRows,
              invalidRows,
              unknownColumns: liveValidation.unknownColumns
            }
          }
        });
      }, { maxWait: 10000, timeout: 60000 });

      job.confirmed = true;

      res.status(201).json({
        success: true,
        message: `Imported ${importedCount} players cleanly.${
          duplicateRows > 0 ? ` Skipped ${duplicateRows} duplicate(s).` : ''
        }`,
        data: {
          importedRows: importedCount,
          importedCount,
          skippedRows: liveValidation.parsedRows.length - importedCount,
          duplicateRows,
          invalidRows,
          invalidCount: invalidRows + duplicateRows,
          totalRows: liveValidation.parsedRows.length,
          unknownColumns: liveValidation.unknownColumns
        }
      });
    } catch (err) {
      next(err);
    }
  }

  // =========================================================================
  // ERROR REPORT DOWNLOAD & IMPORT HISTORY
  // =========================================================================

  static async downloadErrorReport(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { importJobId } = req.params;
      const job = uploadJobs.get(importJobId);
      if (!job) {
        res.status(404).json({ success: false, message: 'Import preview session not found or expired.' });
        return;
      }

      const access = await requireHostTournamentAccess(req, res, job.tournamentId);
      if (!access) return;

      const failed = job.parsedRows.filter((r) => !r.isValid);
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Import_Errors');
      ws.columns = [
        { header: 'Excel Row #', key: 'rowIndex', width: 12 },
        { header: 'Record Name', key: 'name', width: 28 },
        { header: 'Duplicate?', key: 'isDuplicate', width: 12 },
        { header: 'Validation Errors', key: 'errors', width: 70 }
      ];
      ws.getRow(1).font = { bold: true };
      failed.forEach((r) => {
        ws.addRow({
          rowIndex: r.rowIndex,
          name: r.mapped?.fullName || r.mapped?.team_name || '(blank)',
          isDuplicate: r.isDuplicate ? 'YES' : 'NO',
          errors: (r.errors || []).join(' | ')
        });
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="AuctionOS_Import_Errors_${importJobId}.xlsx"`);
      await wb.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  }

  static async listHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tournamentId } = req.params;
      const access = await requireHostTournamentAccess(req, res, tournamentId);
      if (!access) return;

      const history = await prisma.excelImport.findMany({
        where: { tournamentId },
        orderBy: { createdAt: 'desc' },
        take: 50
      });

      res.json({ success: true, data: history });
    } catch (err) {
      next(err);
    }
  }

  // Backward-compatible legacy upload handlers delegating cleanly to Player engine
  static async upload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    return ImportController.uploadPlayers(req, res, next);
  }

  static async validateMapping(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { importJobId, mapping } = req.body;
      const job = uploadJobs.get(importJobId);
      if (!job) {
        res.status(404).json({ success: false, message: 'Import job expired or not found.' });
        return;
      }
      const resVal = await ExcelImportService.validatePlayerRows(job.tournamentId, job.headers, job.rows, mapping);
      const validCount = resVal.parsedRows.filter((r) => r.isValid).length;
      res.json({
        success: true,
        data: {
          totalRows: resVal.parsedRows.length,
          validCount,
          invalidCount: resVal.parsedRows.length - validCount,
          unknownColumns: resVal.unknownColumns,
          preview: resVal.parsedRows.slice(0, 100)
        }
      });
    } catch (err) {
      next(err);
    }
  }

  static async confirmImport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    return ImportController.confirmPlayerImport(req, res, next);
  }
}
