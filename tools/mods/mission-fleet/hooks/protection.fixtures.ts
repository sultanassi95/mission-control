import type { Reply } from './protection'

// Recorded responses of GET repos/{owner}/{repo}/branches/{branch}/protection, owner and repo anonymised (acme/widget).
// The shape is the one GitHub returns for a protected branch: every enabled-style field is an object { url, enabled }.

const flag = (name: string, enabled: boolean) => ({ url: `https://api.github.com/repos/acme/widget/branches/main/protection/${name}`, enabled })

/** The body of a 200: protected with administrators enforced, force pushes and deletions off; `over` replaces fields. */
export const protectedBody = (over: Record<string, unknown> = {}): string => JSON.stringify({
  url: 'https://api.github.com/repos/acme/widget/branches/main/protection',
  required_pull_request_reviews: { dismiss_stale_reviews: false, require_code_owner_reviews: false, require_last_push_approval: false, required_approving_review_count: 0 },
  required_signatures: { url: 'https://api.github.com/repos/acme/widget/branches/main/protection/required_signatures', enabled: false },
  enforce_admins: flag('enforce_admins', true),
  required_linear_history: { enabled: false },
  allow_force_pushes: { enabled: false },
  allow_deletions: { enabled: false },
  block_creations: { enabled: false },
  required_conversation_resolution: { enabled: false },
  lock_branch: { enabled: false },
  allow_fork_syncing: { enabled: false },
  ...over,
})

/** The three single gaps, as the body GitHub returns for each. */
export const adminsNotEnforced = (): string => protectedBody({ enforce_admins: flag('enforce_admins', false) })
export const forcePushesAllowed = (): string => protectedBody({ allow_force_pushes: { enabled: true } })
export const deletionsAllowed = (): string => protectedBody({ allow_deletions: { enabled: true } })
/** Administrators enforced, but no pull request required, no push restriction and no lock: a direct push still lands. */
export const directPushesAllowed = (): string => protectedBody({ required_pull_request_reviews: undefined })
/** The same, closed by a push restriction (an organization repository's `restrictions`), or by a locked branch. */
export const pushesRestricted = (): string => protectedBody({ required_pull_request_reviews: undefined, restrictions: { users: [], teams: [], apps: [] } })
/** A push restriction that lists people, teams and apps: those actors still push directly (an organization repository's usual list). */
export const restrictionsNamingActors = (): string => protectedBody({ required_pull_request_reviews: undefined, restrictions: { users: [{ login: 'alice' }], teams: [], apps: [] } })
/** A required pull request that people, teams or apps may bypass. */
export const bypassNamingActors = (): string => protectedBody({
  required_pull_request_reviews: { dismiss_stale_reviews: false, require_code_owner_reviews: false, required_approving_review_count: 1, bypass_pull_request_allowances: { users: [], teams: [{ slug: 'maintainers' }], apps: [] } },
})
/** The shape of a personal repository's main read live: reviews present with no bypass key, restrictions null. */
export const liveShaped = (): string => protectedBody({ restrictions: null })
export const branchLocked = (): string => protectedBody({ required_pull_request_reviews: undefined, lock_branch: { enabled: true } })

export const ok = (stdout: string): Reply => ({ exitCode: 0, stdout, stderr: '' })

/** gh api on an HTTP error: the response body on stdout, its own line on stderr, exit 1 (read live, branch name anonymised). */
export const httpError = (status: number, message: string): Reply => ({
  exitCode: 1,
  stdout: JSON.stringify({ message, documentation_url: 'https://docs.github.com/rest/branches/branch-protection#get-branch-protection', status: String(status) }),
  stderr: `gh: ${message} (HTTP ${status})`,
})
