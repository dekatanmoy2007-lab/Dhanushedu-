import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { AiQuizGenerateRequest, AiQuizGeneratedResult } from '../shared/types.ts';

const generatedQuestionSchema = z.object({
  questionType: z.enum(['mcq', 'descriptive']),
  questionText: z.string().min(3),
  options: z.array(z.string().min(1)).optional(),
  correctOptionIndex: z.number().int().min(0).max(3).nullable().optional(),
  marks: z.number().int().min(1).max(25),
});

const generatedQuizSchema = z.object({
  title: z.string().min(3).max(160),
  instructions: z.string().max(1000).optional().default(''),
  durationMinutes: z.number().int().min(5).max(240),
  passingMarks: z.number().int().min(0).max(1000),
  questions: z.array(generatedQuestionSchema).min(1).max(25),
});

const quizResponseJsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Concise exam/quiz title mentioning the topic.' },
    instructions: { type: 'string', description: 'Short clear student instructions.' },
    durationMinutes: { type: 'integer', description: 'Recommended duration in minutes.' },
    passingMarks: { type: 'integer', description: 'Recommended passing marks (around 35-40% of total).' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          questionType: { type: 'string', enum: ['mcq', 'descriptive'] },
          questionText: { type: 'string', description: 'Clear age-appropriate question text.' },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exactly 4 distinct choices for MCQ questions. Empty array for descriptive.',
          },
          correctOptionIndex: {
            type: 'integer',
            description: 'Zero-based index (0 to 3) of the correct option for MCQ questions.',
          },
          marks: { type: 'integer', description: 'Marks for this question (1-2 for MCQ, 3-5 for descriptive).' },
        },
        required: ['questionType', 'questionText', 'marks'],
      },
    },
  },
  required: ['title', 'instructions', 'durationMinutes', 'passingMarks', 'questions'],
} as const;

export async function generateQuizWithGemini(req: AiQuizGenerateRequest): Promise<AiQuizGeneratedResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured on the server.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const isMcqOnly = req.examType === 'MCQ Quiz' || !req.includeDescriptive;
  const count = Math.min(20, Math.max(1, Math.round(req.questionCount)));
  const descCount = isMcqOnly ? 0 : Math.max(1, Math.min(Math.floor(count / 3) || 1, 5));
  const mcqCount = isMcqOnly ? count : Math.max(0, count - descCount);

  const systemInstruction = [
    'You are a senior Indian school teacher preparing exam papers and quizzes for Dhanush Tuition Center (SEBA/NCERT/CBSE curriculum).',
    'Generate accurate, unambiguous, curriculum-aligned questions with verified answers.',
    'For every MCQ question, provide exactly 4 plausible distinct options (without A)/B)/C)/D) prefixes) and the exact 0-based correctOptionIndex.',
    'Write all titles, instructions, questions, and options strictly in the requested language.',
  ].join(' ');

  const prompt = [
    `Create a ${req.examType} for ${req.classLevel}, Subject: ${req.subject}.`,
    `Topic / Chapter: ${req.topic}.`,
    `Difficulty: ${req.difficulty}.`,
    `Language: ${req.language}.`,
    `Total questions: ${count} (${mcqCount} MCQ question(s) and ${descCount} descriptive/short-answer question(s)).`,
    mcqCount > 0 ? 'Each MCQ question should carry 1 mark (or 2 marks for Hard numericals).' : '',
    descCount > 0 ? 'Each descriptive question should carry 3 to 5 marks.' : '',
    'Calculate passingMarks around 35% of the sum of all question marks.',
    'Return only valid JSON matching the provided schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: quizResponseJsonSchema,
    },
    store: false,
  });

  const rawText = interaction.output_text;
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI returned an empty response. Please try again.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('AI returned malformed JSON. Please try again.');
  }

  const parsed = generatedQuizSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new Error('AI output did not match the required quiz format. Please try again.');
  }

  const normalizedQuestions = parsed.data.questions.map((q, idx) => {
    if (q.questionType === 'mcq') {
      const cleanOptions = (q.options ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 4);
      while (cleanOptions.length < 4) {
        cleanOptions.push(`Option ${cleanOptions.length + 1}`);
      }
      const correctIdx =
        typeof q.correctOptionIndex === 'number' && q.correctOptionIndex >= 0 && q.correctOptionIndex < cleanOptions.length
          ? q.correctOptionIndex
          : 0;
      return {
        questionOrder: idx + 1,
        questionType: 'mcq' as const,
        questionText: q.questionText.trim(),
        options: cleanOptions,
        correctOptionIndex: correctIdx,
        marks: Math.max(1, q.marks),
      };
    }

    return {
      questionOrder: idx + 1,
      questionType: 'descriptive' as const,
      questionText: q.questionText.trim(),
      options: [],
      correctOptionIndex: null,
      marks: Math.max(1, q.marks),
    };
  });

  const totalMarks = normalizedQuestions.reduce((sum, q) => sum + q.marks, 0);
  const passingMarks = Math.min(totalMarks, Math.max(0, parsed.data.passingMarks || Math.round(totalMarks * 0.35)));

  return {
    title: parsed.data.title.trim(),
    instructions: (parsed.data.instructions ?? '').trim(),
    durationMinutes: Math.max(5, Math.min(180, parsed.data.durationMinutes || normalizedQuestions.length * 2)),
    passingMarks,
    questions: normalizedQuestions,
  };
}
