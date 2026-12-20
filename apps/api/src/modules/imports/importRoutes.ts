import { Router } from 'express';
import multer from 'multer';
import { ImportController } from './importController';
import { authenticate } from '../../middleware/auth';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const router = Router();

// Separate Franchise & Player template downloads (plus legacy aliases)
router.get('/templates/:type', ImportController.downloadTemplate);

// Dedicated Franchise Excel Import workflow
router.post('/franchises/upload', authenticate, upload.single('file'), ImportController.uploadFranchises);
router.post('/franchises/confirm', authenticate, ImportController.confirmFranchiseImport);

// Dedicated Player Excel Import workflow
router.post('/players/upload', authenticate, upload.single('file'), ImportController.uploadPlayers);
router.post('/players/confirm', authenticate, ImportController.confirmPlayerImport);

// Error report & audit history
router.get('/jobs/:importJobId/errors', authenticate, ImportController.downloadErrorReport);
router.get('/tournament/:tournamentId/history', authenticate, ImportController.listHistory);

// Backward-compatible aliases
router.post('/upload', authenticate, upload.single('file'), ImportController.upload);
router.post('/validate-mapping', authenticate, ImportController.validateMapping);
router.post('/confirm', authenticate, ImportController.confirmImport);

export default router;
