import { handle } from '../../lib/analysis.mjs';

export const config = { path: ['/api/status', '/api/analyse'] };

export default function penilaian(request) {
  return handle(request, {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL
  }, {});
}
