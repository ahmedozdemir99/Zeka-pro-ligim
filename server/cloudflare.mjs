import { handleTeacherBackup } from './teacherBackup.mjs';
import { createWorker } from './sites.mjs';

// The Access application verifies the visitor before Workers exposes this context.
const worker = createWorker(async (_request, context) => {
  const identity = await context?.access?.getIdentity().catch(() => undefined);
  if (typeof identity?.email !== 'string' || !identity.email.trim()) return undefined;
  return 'cf-access:' + identity.email.trim().toLowerCase();
}, true);

export default {
  fetch(request, env, context) {
    return new URL(request.url).pathname.startsWith('/api/teacher-backup/')
      ? handleTeacherBackup(request, env, context)
      : worker.fetch(request, env, context);
  },
};
