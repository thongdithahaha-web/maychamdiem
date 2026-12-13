import { handleScanAnswerKey, type ApiRequest, type ApiResponse } from '../../server/apiHandlers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleScanAnswerKey(req, res);
}
