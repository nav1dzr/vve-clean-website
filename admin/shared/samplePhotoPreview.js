// The runtime route and the build entry are reserved for this protected CRM preview.
export function samplePhotoBuildEnabled(env) {
  return env.VERCEL_ENV === 'preview' &&
    env.VERCEL_GIT_COMMIT_REF === 'codex/private-photo-descriptions-20261208' &&
    env.VVE_SAMPLE_PHOTO_ENABLED === 'true';
}
