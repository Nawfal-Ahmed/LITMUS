import { Router } from 'express';
import { z } from 'zod';
import { getInterview, submitAnswer } from '../controllers/coachController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const answerSchema = z.object({
  answer: z.string().trim().min(2, 'Please write an answer before submitting').max(6000),
});

router.use(requireAuth);

router.get('/:id', getInterview);
router.post('/:id/answers', validate(answerSchema), submitAnswer);

export default router;
