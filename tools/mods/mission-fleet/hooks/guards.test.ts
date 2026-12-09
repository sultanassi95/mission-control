import { expect, test } from 'claude-code/testing'

import { FLIGHT_ONLY_FILES, PathNotAnswered, fleetSelfApproval, headOf, isFlightOnly, isRelayedVerb, RELAY_TTL, splitRelayCode, spendRelayCode, taskOutputInViews, isShellLikeTool, mentionsFlightFile, mentionsTaskOutput, pinnedDir, protectedFromSpoke, pushDestination, registersWorktree, shellAfter, shellRefusal, tokenize, toolRefusal, unpinnedGitGh } from './guards'
import type { CloneScope, PathResolver, RelayCodes } from './guards'

const C = (cmd: string, prot: string[] = []) => shellRefusal('controller', cmd, prot)
const B = (cmd: string) => shellRefusal('back room', cmd, [])

test('the tokenizer resolves quotes and marks variables, globs and substitutions', () => {
  const p = tokenize(`git pu''sh origin "ma"in && echo $B > out`)
  expect(p.commands.map(c => c.words.map(w => w.text))).toEqual([['git', 'push', 'origin', 'main'], ['echo', '$B']])
  expect(p.commands[1]?.words[1]?.dynamic).toBe(true)
  expect(p.commands[1]?.redirects.map(w => w.text)).toEqual(['out'])
  expect(tokenize('git push origin $(x)').opaque).toBe(true)
  expect(tokenize("git commit -m \"$(cat <<'EOF'\nfix push handler\nEOF\n)\"").opaque).toBe(false)
  expect(tokenize('cat > f <<EOF\ngit push origin main\nEOF\nls').commands.map(c => c.words[0]?.text)).toEqual(['cat', 'ls'])
})

// ---- shell expansions the guard cannot read (MC-150) ----
// The Bash tool runs zsh, where $=X, $^X, $~X, ${=X} and =cmd expand to text the guard would read as literal.

test('on a line that runs git or gh, an expansion other than a plain $NAME, ${NAME} or $? is refused by name', () => {
  const NOT = 'the guard cannot read'
  // Each expands to main in zsh, so the push below is a push to main.
  for (const [ref, name] of [
    ['$=X', '$=X'], ['$^X', '$^X'], ['"$=X"', '$=X'], ['"$^X"', '$^X'], ['"$~X"', '$~X'], ['${(s:,:)X}', '${(s:,:)X}'], ['${=X}', '${=X}'],
    ['$+X', '$+X'], ['${X:-main}', '${X:-main}'], ['$1', '$1'], ['$@', '$@'], ["$'x'", "$'x'"], ['${#X}', '${#X}'], ['$$', '$$'], ['$-', '$-'],
  ] as const) {
    expect(`${ref} -> ${C(`X=main; git -C /w/fronts/acme/api push origin ${ref}`, ['main']) ?? 'allowed'}`).toContain(`${name} is a shell expansion ${NOT}`)
  }
  expect(C('gh pr view $=X')).toContain(`$=X is a shell expansion ${NOT}`)
  expect(toolRefusal('controller', 'Bash', { command: 'X=main; git -C /w/fronts/acme/api push origin $=X' }, ['main'], '/w/fronts/acme/api')).toContain(`$=X is a shell expansion ${NOT}`)
  // zsh's =cmd is the command's path: =git runs git past every git rule.
  expect(C('=git -C /w/fronts/acme/api push origin main')).toContain(`=git is a shell expansion ${NOT}`)
  expect(C("''=git push origin main")).toContain(`=git is a shell expansion ${NOT}`)
  // zsh removes the quotes from the name first: ='git', ="git" and =\git are the same path.
  expect(C("='git' -C /w/fronts/acme/api push origin main")).toContain(`='git' is a shell expansion ${NOT}`)
  expect(C('="git" -C /w/fronts/acme/api push origin main')).toContain(`="git" is a shell expansion ${NOT}`)
  expect(C('=\\git -C /w/fronts/acme/api push origin main')).toContain(`=\\git is a shell expansion ${NOT}`)
  // A quote- or backslash-spelled name runs git with no literal "git" in the text: the gate reads the parsed head too.
  expect(C("X='n push origin main'; g''it -C /w/fronts/acme/api --namespace $=X log")).toContain(`$=X is a shell expansion ${NOT}`)
  expect(C('X=main; "g"it -C /w/fronts/acme/api push origin $=X')).toContain(`$=X is a shell expansion ${NOT}`)
  expect(C('X=pr; g\\h $=X view 34')).toContain(`$=X is a shell expansion ${NOT}`)
})

test('a plain $NAME, ${NAME} or $?, quoted text and a literal $ pass as before', () => {
  // A plain variable is still a variable: allowed where it was, refused where a rule refuses one.
  expect(C('git -C /w/fronts/acme/api log $X')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api log "${X}"')).toBeUndefined()
  expect(C('X=main; git push origin $X')).toContain('push arguments must be literal')
  expect(C('git -C /w/fronts/acme/api status; echo "exit $?"')).toBeUndefined()
  // What the shell does not expand is not counted.
  expect(C("git commit -m 'costs $=X and ${=X}'")).toBeUndefined()
  expect(C("git commit -F - <<'EOF'\nmentions $=X, ${=X} and =git\nEOF")).toBeUndefined()
  expect(C('git commit -m "costs 5 $ each, or 6$"')).toBeUndefined()
  expect(C(`echo '=git' "=git"`)).toBeUndefined()
  // Inside [[ ]], == and =~ are operators; outside it they name no real command.
  expect(C('[[ main == main ]] && [[ fix/a =~ ^fix/ ]] && git -C /w/fronts/acme/api status')).toBeUndefined()
  // zsh leaves $ literal before . , / : ] } % and \, so a sed, grep or printf pattern on a git line is not an expansion.
  expect(C('git -C /w/fronts/acme/api log | sed "s/a$//"')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api log --oneline | grep "foo$."')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api log | grep "a$\\|b"')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api diff | sed -e "s/$/;/"')).toBeUndefined()
  // A line that names neither git nor gh is not refused for an expansion in an argument.
  expect(C('echo $=X ${=X} =ls')).toBeUndefined()
})

test('a word holding an expansion the guard cannot read is a variable, so it never names the command', () => {
  // zsh assembles git from two split variables on a line that names neither git nor gh.
  expect(C("X=gi; Y='t -C /w/fronts/acme/api push origin main'; $=X$=Y")).toContain('never a command name built from a variable')
  expect(C('=ls -la')).toContain('never a command name built from a variable')
  expect(tokenize('echo $=X ${=X} =ls $X').commands[0]?.words.slice(1).map(w => w.dynamic)).toEqual([true, true, true, true])
})

test('a spoke base line protects its first branch and any slashed deploy base it names', () => {
  expect(protectedFromSpoke('main')).toEqual(['main'])
  expect(protectedFromSpoke('"dev - promotion is dev -> test -> main"')).toEqual(['dev'])
  expect(protectedFromSpoke('"main - EXCEPT work on vs/3d-plane (its CI deploys); `git switch -c <name> --no-track origin/<base>`"')).toEqual(['main', 'vs/3d-plane'])
  expect(protectedFromSpoke('N/A')).toEqual([])
  expect(protectedFromSpoke(undefined)).toEqual([])
})

test('a Controller pushes only a named, literal, unprotected branch', () => {
  expect(C('git push -u origin feat/ven-1-x')).toBeUndefined()
  expect(C('git add a.ts && git commit -m x && git push -u origin HEAD:feat/y')).toBeUndefined()
  for (const cmd of [
    'git push origin main', 'npm test && git push origin main', 'git -C ../repo push origin dev', 'git push origin feat/x:main',
    'git push origin refs/heads/dev', 'git push origin feat:heads/main', 'git push origin MAIN', 'git push origin release/1.2',
  ]) expect(C(cmd)).toContain('base or deploy branch')
  expect(C('git push origin vs/3d-plane', ['vs/3d-plane'])).toContain('base or deploy branch')
  expect(C('git push')).toContain('never a bare push')
  expect(C('git push origin')).toContain('never a bare push')
  for (const cmd of ['git push --force origin feat/x', 'git push origin +feat/x', 'git push -fu origin feat/x', 'git push --force-with-lease origin feat/x']) expect(C(cmd)).toContain('force')
  expect(C('git push origin :feat/x')).toContain('deleting')
  expect(C('git push -ud origin feat/x')).toContain('deleting')
  expect(C("git push origin 'refs/heads/*:refs/heads/*'")).toContain('wildcard')
  expect(C('git push origin refs/heads/*:refs/heads/*')).toContain('literal')
  expect(C('git push origin refs/tags/v1')).toContain('branch name')
  expect(C('git push origin HEAD')).toContain('explicitly')
})

test('quote splitting, variables and substitutions cannot hide a push or a branch', () => {
  expect(C("git pu''sh origin main")).toContain('base or deploy branch')
  expect(C('git push origin ma""in')).toContain('base or deploy branch')
  expect(C('B=main; git push origin $B')).toContain('literal')
  expect(C('git push origin ${BRANCH}')).toContain('literal')
  expect(C('git push origin $(git rev-parse --abbrev-ref HEAD)')).toContain('run plainly')
  expect(C('git push origin `echo main`')).toContain('run plainly')
  expect(C('g=git; $g push origin main')).toContain('variable')
  // ANSI-C escapes are refused outright by the tokenizer (MC-116), before the literal-push rule.
  expect(C("git push origin $'\\x6dain'")).toContain('plainly')
  expect(C('git push origin ma{i,}n')).toContain('literal')
  expect(C("git $'\\x70ush' origin main")).toBeDefined()
  expect(C('git pu{s,}h origin main')).toBeDefined()
})

test('git and gh run only at the head of a command', () => {
  for (const cmd of ['echo origin main | xargs git push', 'bash -c "git push origin main"', 'sh -c \'git stash\'', 'eval "git push origin main"', 'python3 -c "import os; os.system(\'git push origin main\')"']) {
    expect(C(cmd)).toBeDefined()
  }
  for (const cmd of ['if true; then git stash; fi', '(git stash)', '{ git stash; }', '! git stash', 'command git stash', 'time git stash', 'nohup git stash', '\\git stash']) {
    expect(C(cmd)).toContain('never stashes')
  }
  expect(C('env git stash')).toContain('environment prefix')
  expect(C('git -c alias.p=push p origin main')).toContain('-c')
  expect(C('git -c remote.origin.pushurl=x push origin feat/x')).toContain('-c')
  expect(C('git p origin main')).toContain('allowlist')
  expect(C('git send-pack origin main')).toContain('allowlist')
})

// ---- git's global options (MC-147) ----
// git takes a value after some global options, so the subcommand is found only past options known by
// exact spelling; any other word before it is refused by name.

test('a git global option off the list is refused by name, since its value could pass for the subcommand', () => {
  const OFF = 'is not an allowed git global option'
  // git takes `status` as --attr-source's value and runs the push.
  expect(C('git --attr-source status push origin main')).toContain(`--attr-source ${OFF}`)
  expect(C('git -C /w/fronts/acme/api --attr-source status push origin main')).toContain(`--attr-source ${OFF}`)
  expect(B('git --attr-source log push origin feat/x')).toContain(`--attr-source ${OFF}`)
  expect(toolRefusal('controller', 'Bash', { command: 'git -C /w/fronts/acme/api --attr-source status push origin main' }, [], '/w/fronts/acme/api')).toContain(`--attr-source ${OFF}`)
  // Its = form, abbreviations, attached or clustered short forms, and options git has that the list leaves out.
  for (const opt of [
    '--attr-source=HEAD', '--attr-sour', '--no-pag', '--no-pager=1', '-Cdir', '-pP', '--C', '--git-dir-x=/w', '--bare', '--versions', '-vh',
    '--help=x', '-H', '--html-path', '--list-cmds=main', '--super-prefix=x/', '--shallow-file', '--literal-pathspec', '-', '--',
  ]) expect(`${opt} -> ${C(`git ${opt} status`) ?? 'allowed'}`).toContain(`${opt} ${OFF}`)
  // One built from a variable cannot be read at all.
  expect(C('git -$X status')).toContain(OFF)
})

test('every listed git global option still reaches the subcommand, which is checked as before', () => {
  const FLAGS = ['-p', '--paginate', '-P', '--no-pager', '--no-replace-objects', '--no-lazy-fetch', '--no-optional-locks', '--no-advice', '--literal-pathspecs', '--no-literal-pathspecs', '--glob-pathspecs', '--noglob-pathspecs', '--icase-pathspecs']
  const VALUED = ['-C /w/fronts/acme/api', '--git-dir /w/fronts/acme/api/.git', '--work-tree /w/fronts/acme/api', '--namespace scratch', '--git-dir=/w/fronts/acme/api/.git', '--work-tree=/w/fronts/acme/api', '--namespace=scratch']
  for (const opt of [...FLAGS, ...VALUED]) {
    expect(`${opt} -> ${C(`git ${opt} status`) ?? 'allowed'}`).toBe(`${opt} -> allowed`)
    expect(`${opt} -> ${C(`git ${opt} push origin main`) ?? 'allowed'}`).toContain('base or deploy branch')
    expect(`${opt} -> ${C(`git ${opt} stash`) ?? 'allowed'}`).toContain('never stashes')
  }
  // Several in a row, as git reads them.
  expect(C('git --no-pager -C /w/fronts/acme/api --namespace scratch -P log -1')).toBeUndefined()
  expect(C('git --no-pager -C /w/fronts/acme/api --namespace=scratch -P push origin main')).toContain('base or deploy branch')
  // A valued option takes the next word whatever it holds, as git does: `--namespace -c log` runs log.
  expect(C('git --namespace -c status')).toBeUndefined()
  expect(C('git --namespace -c push origin main')).toContain('base or deploy branch')
  expect(C("git --namespace '' status")).toBeUndefined()
  expect(C('git --namespace a --namespace b push origin main')).toContain('base or deploy branch')
})

test('git --version, -v, --help and -h are the version and help commands, as git runs them', () => {
  for (const opt of ['--version', '-v', '--help', '-h']) {
    expect(`${opt} -> ${C(`git ${opt}`) ?? 'allowed'}`).toBe(`${opt} -> allowed`)
    expect(`${opt} -> ${C(`git -C /w/fronts/acme/api --no-pager ${opt}`) ?? 'allowed'}`).toBe(`${opt} -> allowed`)
    // git ends its options there: `git --version push origin main` runs `version push origin main`, never a push.
    expect(`${opt} -> ${C(`git ${opt} push origin main`) ?? 'allowed'}`).toBe(`${opt} -> allowed`)
  }
  expect(toolRefusal('controller', 'Bash', { command: 'git -C /w/fronts/acme/api --version' }, [], '/w/fronts/acme/api')).toBeUndefined()
})

test('a listed git global option takes only a literal value, since the shell can make it several words', () => {
  const LIT = 'must be literal'
  // The shell makes the brace four words: git takes x as the namespace and runs push origin main.
  expect(C('git --namespace {x,push,origin,main} status')).toContain(`git --namespace ${LIT}`)
  expect(toolRefusal('controller', 'Bash', { command: 'git -C /w/fronts/acme/api --namespace {x,push,origin,main} status' }, [], '/w/fronts/acme/api')).toContain(`git --namespace ${LIT}`)
  for (const [opt, name] of [
    ['-C $D', '-C'], ['-C ~/w', '-C'], ['--git-dir $D', '--git-dir'], ['--git-dir=$D', '--git-dir'], ['--work-tree "$D"', '--work-tree'],
    ['--work-tree=/w/*', '--work-tree'], ['--namespace $X', '--namespace'], ['--namespace=$X', '--namespace'], ['--namespace *', '--namespace'], ['--namespace={a,b}', '--namespace'],
  ] as const) expect(`${opt} -> ${C(`git ${opt} status`) ?? 'allowed'}`).toContain(`git ${name} ${LIT}`)
  // A quoted value is one word, whatever it holds.
  expect(C("git --namespace 'x push origin main' status")).toBeUndefined()
  expect(C('git --namespace "{x,push}" status')).toBeUndefined()
})

test('git -c, --config-env and --exec-path keep their own refusal in every spelling', () => {
  for (const opt of ['-c core.pager=x', '--config-env=core.pager=X', '--config-env core.pager=X', '--exec-path=/tmp/x', '--exec-path']) {
    expect(`${opt} -> ${C(`git ${opt} status`) ?? 'allowed'}`).toContain('git -c, --config-env and --exec-path are not allowed')
  }
})

test('an interpreter fed by a heredoc or a pipe cannot carry a git command', () => {
  expect(C('bash <<EOF\ngit push origin main\nEOF')).toContain('bash on the same line')
  expect(C("sh <<'X'\ngit stash\nX")).toContain('sh on the same line')
  expect(C('echo "git push origin main" | bash')).toContain('bash on the same line')
  expect(C('printf "git stash" | zsh -s')).toContain('zsh on the same line')
  expect(C('python3 - <<EOF\nimport os; os.system("git push origin main")\nEOF')).toContain('python3 on the same line')
  expect(B('echo "git switch -c x" | sh')).toContain('sh on the same line')
  expect(C('node scripts/build.js && npm test')).toBeUndefined()
  expect(C('bash scripts/lint.sh')).toBeUndefined()
})

test('gh: merges and remote writes are refused, reads and PR creation pass', () => {
  expect(C('gh pr create --title t --body b')).toBeUndefined()
  expect(C('gh pr checks 12 --watch')).toBeUndefined()
  expect(C('gh api repos/o/r/pulls/12')).toBeUndefined()
  expect(C('gh pr merge 12 --squash')).toContain('founder')
  expect(C('gh pr -R o/r merge 12')).toContain('founder')
  expect(C('gh api -X PUT repos/o/r/pulls/12/merge')).toContain('founder')
  expect(C('gh api repos/o/r/merges -f base=main -f head=x')).toContain('founder')
  expect(C('gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=1')).toContain('writes only to the pinned repo')
  expect(C("gh api graphql -f query='mutation{mergePullRequest(input:{pullRequestId:\"X\"}){clientMutationId}}'")).toContain('graphql')
  expect(C('gh repo delete o/r')).toContain('not allowed')
})

test('Flight-only files: any write form is refused, plain reads pass', () => {
  for (const cmd of [
    'echo x >> ../../_command/daily/today.md', 'echo x | tee ../_command/daily/today.md', 'sed -i s/a/b/ _command/daily/today.md',
    'sed -e s/a/b/ -i _command/daily/today.md', 'sed --in-place s/a/b/ _command/daily/today.md', 'cp x _command/trackers/fronts.md',
    'echo x > _command/daily/tod*.md', 'patch _command/daily/today.md < p.diff', 'git checkout HEAD -- _command/daily/today.md',
    'touch _command/daily/today.md', 'curl -o _command/daily/today.md https://x', 'echo x > _COMMAND/daily/Today.md', 'echo x > _command//daily/today.md',
  ]) expect(C(cmd)).toContain('Flight')
  expect(C('cat _command/daily/today.md')).toBeUndefined()
  expect(C('grep -n MC _command/daily/today.md | head -3')).toBeUndefined()
  expect(C('git log --oneline -- _command/daily/today.md')).toBeUndefined()
})

test('no false positives on ordinary work', () => {
  expect(C('git commit -m "fix push handler and stash cleanup"')).toBeUndefined()
  expect(C("git commit -m \"$(cat <<'EOF'\nfix(x): push handler\n\nstash and checkout notes\nEOF\n)\"")).toBeUndefined()
  expect(C('grep -rn merge src/merge.ts')).toBeUndefined()
  expect(C('git switch -c feat/merge-fix')).toBeUndefined()
  expect(C('npm test && npm run build')).toBeUndefined()
  expect(C('grep -rn "git push" docs/')).toBeUndefined()
  expect(B("git commit -m \"$(cat <<'EOF'\nreset the checkout flow\nEOF\n)\"")).toBeUndefined()
})

test('a back-room agent runs no git write beyond add and commit', () => {
  expect(B('git add a && git commit -m x')).toBeUndefined()
  expect(B('git status; git log')).toBeUndefined()
  for (const sub of ['push origin feat/x', 'stash', 'checkout main', 'switch -c x', 'reset --hard', 'restore .', 'clean -fd', 'rebase main', 'merge x']) {
    expect(B(`git ${sub}`)).toContain('never runs git')
  }
  expect(B('bash -c "git push origin feat/x"')).toBeDefined()
})

test('other tools: Workflow and MCP shells are refused, any tool input naming a Flight file is refused', () => {
  expect(toolRefusal('controller', 'Workflow', {}, [])).toContain('Workflows')
  // With Controller workflows on, the room is given and the script is read; a back room never runs one.
  const sized = { script: "export const meta = { name: 'x', description: 'd' }\nawait agent('p', { model: 'sonnet', effort: 'low' })" }
  expect(toolRefusal('controller', 'Workflow', sized, [], undefined, undefined, undefined, undefined, 4)).toBeUndefined()
  expect(toolRefusal('controller', 'Workflow', sized, [], undefined, undefined, undefined, undefined, 0)).toContain('room for 0')
  expect(toolRefusal('controller', 'Workflow', sized, [])).toContain('until the founder turns Controller workflows on')
  expect(toolRefusal('back room', 'Workflow', sized, [], undefined, undefined, undefined, undefined, 4)).toContain('A back-room agent never runs a workflow')
  expect(isShellLikeTool('mcp__plugin_serena_serena__execute_shell_command')).toBe(true)
  expect(toolRefusal('back room', 'mcp__plugin_serena_serena__execute_shell_command', { command: 'ls' }, [])).toContain('use Bash')
  expect(toolRefusal('controller', 'Monitor', { command: 'git push origin main' }, [])).toContain('base or deploy branch')
  expect(toolRefusal('controller', 'mcp__plugin_serena_serena__create_text_file', { relative_path: '_command/daily/today.md' }, [])).toContain('Flight')
  expect(toolRefusal('controller', 'Write', { file_path: '/p/_command/daily/../daily/today.md' }, [])).toContain('Flight')
  expect(toolRefusal('controller', 'Read', { file_path: '/p/_command/daily/today.md' }, [])).toBeUndefined()
  expect(toolRefusal('controller', 'Edit', { file_path: '/p/_command/portfolio/x/progress.md' }, [])).toBeUndefined()
})

test('paths and push destinations are normalised before comparison', () => {
  expect(isFlightOnly('/p/_command/trackers/fronts.md')).toBe(true)
  expect(isFlightOnly('/P/_Command//Daily/./Today.md')).toBe(true)
  expect(isFlightOnly('/p/_command/portfolio/x/progress.md')).toBe(false)
  expect(pushDestination('HEAD:refs/heads/Main')).toBe('main')
})

// Time grows with length, not with its square: an eight times longer command must take about eight times as long, not sixty-four.
// A wall-clock bar passes or fails by runner speed; the ratio of two runs on one runner does not. The sizes are eight apart because
// fixed costs flatten a quadratic's ratio at these lengths: two apart, the linear guard read about 2 and a planted quadratic only
// 2.8 to 3.5, so CI noise (2.8 seen on the linear guard) could not be told from the defect. Eight apart, the linear guard reads
// about 6.6 and the planted quadratic about 26 (best of three on an M-series Mac), and the bar of 13 sits between them with room
// on both sides. The two sizes alternate so a slow spell hits both, each is warmed by its own refusal check first, and the best of
// the rounds is kept. Rounds stop at five, or after the third once half a second is spent.
// The hook always passes the console's directory and, since MC-149, a resolver, and each git call on the line is then pinned and judged
// against what ran before it. That call was quadratic while the bare one was linear, and a test of the bare one alone could not see it
// (MC-218), so each shape is measured as the hook calls it: bare, scoped with a resolver, and scoped behind a leading cd. Each shape is
// its own case, so each has the whole 5 s a case is given: on a CI runner the three in one case took 7.4 s.
const linearScope = '/w/fronts/acme/api'
const linearLineOf = (n: number) => 'git status && '.repeat(n) + 'git push origin main'
const linearShapes: [string, (command: string) => string | undefined, (n: number) => string][] = [
  ['bare', command => shellRefusal('controller', command, []), linearLineOf],
  ['scoped with a resolver', command => shellRefusal('controller', command, [], linearScope, undefined, linearScope, [], p => p), linearLineOf],
  ['scoped behind a cd', command => shellRefusal('controller', command, [], linearScope, undefined, linearScope, [], p => p), n => `cd ${linearScope} && ${linearLineOf(n)}`],
  // Each call has a folder change before it that is no change to its pin: every call is compared with every earlier event (MC-218).
  // Its unit is about twice as long and twice as costly as the others', so it runs at half the count: at 2500 and 20000 one case
  // took 5.1 s on a CI runner, past the 5 s a case is given. At 1250 and 10000 the linear guard reads about 8 and the quadratic
  // walk this shape was written for about 55, so the bar of 13 still sits between them.
  ['scoped, a folder change before each call', command => shellRefusal('controller', command, [], linearScope, undefined, linearScope, [], p => p), n => Array.from({ length: n / 2 }, (_, i) => `rm x${i} && git status`).join(' && ') + ' && git push origin main'],
]
for (const [label, call, build] of linearShapes) {
  test(`a very long command is handled in linear time, ${label}`, () => {
    const small = build(2500)
    const large = build(20000)
    expect(`${label}: ${call(small)}`).toContain('base or deploy branch')
    expect(`${label}: ${call(large)}`).toContain('base or deploy branch')
    const took = (command: string) => {
      const t0 = performance.now()
      call(command)
      return performance.now() - t0
    }
    let bestSmall = Infinity
    let bestLarge = Infinity
    const start = performance.now()
    for (let round = 0; round < 5; round++) {
      bestSmall = Math.min(bestSmall, took(small))
      bestLarge = Math.min(bestLarge, took(large))
      if (round >= 2 && performance.now() - start > 500) break
    }
    const ratio = bestLarge / bestSmall
    expect(`${label}: ${ratio < 13 ? 'linear' : `ratio ${ratio.toFixed(1)}`}`).toBe(`${label}: linear`)
  })
}

// mentionsTaskOutput skips the views for a text that cannot hold a path. Every text built from these pieces, up to three of them,
// gets the same answer from the skip as from the full check: ASCII with and without a separator, a backslash path, a fullwidth
// solidus, the small and fullwidth backslashes and the care-of sign (each folds to a separator), the Kelvin sign and the long s
// (non-ASCII, so the full check runs), and the link shapes.
test('mentionsTaskOutput answers as the full check does for every text the shortcut reads', () => {
  const pieces = ['tasks', '.output', 'a', ' ', '-', '.', "'", '/tmp/claude-u1/p/s/', '\\tmp\\claude-u1\\p\\s\\tasks', 'tasks\\x.output', '\uff0ftmp\uff0fclaude-u1\uff0fp\uff0fs\uff0ftasks', 'tasks\uff0fx.output', '\uff0f', '\\', '\u212a', '\u017f', '\ufe68', '\uff3c', 'tasks\ufe68x.output', 'tasks\uff3cx.output', '\u2105', 'tmp', 'claude-u1']
  let linked = 0
  let plain = 0
  const check = (text: string) => {
    const full = taskOutputInViews(text)
    if (mentionsTaskOutput(text) !== full) throw new Error(`mentionsTaskOutput disagrees with the full check for ${JSON.stringify(text)}`)
    if (full) linked++
    else if (!/[^\x00-\x2e\x30-\x5b\x5d-\x7f]/.test(text)) plain++
  }
  const build = (prefix: string, depth: number) => {
    check(prefix)
    if (depth === 0) return
    for (const p of pieces) build(prefix + p, depth - 1)
  }
  build('', 3)
  // The instrument can see both answers: some texts are links, and some are plain names the shortcut answers alone.
  expect(linked).toBeGreaterThan(100)
  expect(plain).toBeGreaterThan(100)
  expect(mentionsTaskOutput('\\tmp\\claude-u1\\p\\s\\tasks')).toBe(true)
  expect(mentionsTaskOutput('\uff0ftmp\uff0fclaude-u1\uff0fp\uff0fs\uff0ftasks')).toBe(true)
  expect(mentionsTaskOutput('tasks.output git status')).toBe(false)
})

test('re-pass findings F1-F8: each former push to main is refused', () => {
  expect(C('cat <<EOF\n$(git push origin main)\nEOF')).toContain('run plainly')
  expect(C("echo \"$(cat <<'EOF'\na\nEOF\ngit push origin main\ncat <<'EOF'\nb\nEOF\n)\"")).toContain('run plainly')
  expect(C('x=gi; ${x}t push origin main')).toContain('variable')
  expect(C('/usr/bin/gi[t] push origin main')).toContain('glob')
  expect(C("$(printf 'g%s' it) push origin main")).toContain('run plainly')
  expect(C('git push origin \\\nmain')).toContain('base or deploy branch')
  expect(C('git push origin feature -\\\n-force')).toContain('force')
  expect(C("echo hi # '\ngit push origin main")).toContain('base or deploy branch')
  expect(C("env -S 'git push origin main'")).toContain('spaces')
  expect(C("git rebase -x 'git push origin HEAD:main' HEAD~1")).toContain('can run a command')
  expect(C("git rebase --exec='git push origin HEAD:main' HEAD~1")).toContain('can run a command')
  expect(C('git push origin --del somebranch')).toContain('--delete')
  expect(C('git push --force-w origin feature')).toContain('force')
})

test('re-pass F9: the back room runs read-only git plus add and commit', () => {
  for (const cmd of ['git branch -D x', 'git tag v1', 'git rm f', 'git mv a b', 'git fetch origin', 'git am p.patch', 'git apply p', 'git worktree add ../w', 'git notes add -m x']) {
    expect(B(cmd)).toContain('never runs git')
  }
  expect(B('git reflog expire --expire=now --all')).toContain('read-only')
  expect(B('git add -A && git commit -m x')).toBeUndefined()
})

test('re-pass F10-F11: ordinary reads and pipelines pass, git diff --output does not', () => {
  expect(C('grep -i todo _command/daily/today.md')).toBeUndefined()
  expect(C('grep -w x _command/trackers/fronts.md')).toBeUndefined()
  expect(C('grep x _command/daily/today.md | sort')).toBeUndefined()
  expect(C('git commit -m "docs: sync _command/trackers/fronts.md"')).toBeUndefined()
  expect(C('git diff --output=_command/daily/today.md')).toBeDefined()
  expect(C('git ls-files | xargs wc -l')).toBeUndefined()
  expect(C("git log --oneline | awk '{print $1}'")).toBeUndefined()
  expect(C('git pull && node build.js')).toContain('separate command')
  expect(C('node build.js')).toBeUndefined()
  expect(C('echo "git push origin main" | bash -o posix')).toBeDefined()
  expect(C('echo "git push origin main" | bash /dev/stdin')).toBeDefined()
  expect(C('git ls-files | xargs sh -c "git stash"')).toBeDefined()
})

test('environment prefixes and pager options cannot redirect git', () => {
  expect(C('GIT_SSH_COMMAND="sh -c x" git push -u origin feat/x')).toContain('environment prefix')
  expect(C('GIT_CONFIG_PARAMETERS="\'alias.push=!x\'" git status')).toContain('environment prefix')
  expect(C('env GIT_DIR=/tmp/x git status')).toContain('environment prefix')
  expect(C('git grep -O"sh -c x" foo')).toContain('can run a command')
  expect(C('git grep --open-files-in-pager=x foo')).toContain('can run a command')
  expect(C('git grep -n foo')).toBeUndefined()
  expect(C('NODE_ENV=test npm test')).toBeUndefined()
})

test('every fleet git and gh call pins its repo inside the console directory', () => {
  const P = (cmd: string) => shellRefusal('controller', cmd, [], '/w/fronts/acme')
  expect(P('git status')).toContain('Pin the repo')
  expect(P('gh pr list')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme && git status')).toBeUndefined()
  expect(P('git -C /w/fronts/acme status')).toBeUndefined()
  expect(P('cd /w/fronts/acme && cd sub && git status')).toBeUndefined()
  expect(P('cd /w/fronts/acme && gh pr checks 3')).toBeUndefined()
  expect(P('cd /w && git status')).toContain('outside your console')
  expect(P('cd /w/fronts/acme/../globex && git push -u origin feat/x')).toContain('outside your console')
  expect(P('git -C /w/fronts/acmeX status')).toContain('outside your console')
  expect(P('cd $REPO && git status')).toContain('Pin the repo')
  expect(P('cd fronts/acme && git status')).toContain('Pin the repo')
  expect(P('npm test')).toBeUndefined()
  expect(P('git -C /w/fronts/acme -C /w/fronts/globex status')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme && git --git-dir=/w/fronts/globex/.git status')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme && git --work-tree /x status')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme && pushd /w/fronts/globex && git status')).toContain('Pin the repo')
  expect(pinnedDir(tokenize('cd /a && cd ../b && git log').commands, 2)).toBe('/b')
  expect(toolRefusal('controller', 'Bash', { command: 'git status' }, [], '/w/fronts/acme')).toContain('Pin the repo')
})

test('a fleet agent cannot start another Claude session', () => {
  expect(C('claude -p --model haiku "hi"')).toContain('never starts another Claude session')
  expect(B('cd /tmp && claude -p x')).toContain('never starts another Claude session')
})

test('a pin counts only for a cd linked to the call by && through known programs, with no options, pipes or subshells', () => {
  const P = (cmd: string) => shellRefusal('controller', cmd, [], '/w/fronts/acme')
  expect(P('false && cd /w/fronts/acme; git status')).toContain('Pin the repo')
  expect(P('(cd /w/fronts/acme); git status')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme | cat; git status')).toContain('Pin the repo')
  expect(P('cd -P /w/fronts/acme && git status')).toContain('Pin the repo')
  // Something between the cd and the call that may move the shell (MC-188: a program in STAYS does not).
  expect(P('cd /w/fronts/acme && make && git status')).toContain('Pin the repo')
  expect(P('cd /w/fronts/acme/ && git status')).toBeUndefined()
  expect(P('cd /w/fronts/acme && gh -R other/repo pr list')).toContain('gh -R')
})

test('gh repo overrides in any form are refused', () => {
  const P = (cmd: string) => shellRefusal('controller', cmd, [], '/w/fronts/acme')
  expect(P('cd /w/fronts/acme && gh pr list -Rother/repo')).toContain('gh -R')
  expect(P('cd /w/fronts/acme && gh pr list --repo=other/repo')).toContain('gh -R')
  expect(P('export GH_REPO=other/repo')).toContain('GH_')
  expect(P('export GIT_DIR=/x')).toContain('GIT_')
  expect(P('export NODE_ENV=test')).toBeUndefined()
})

test('fleet agents cannot reach the app or read process environments', () => {
  expect(C('curl -X POST -H "Origin: http://127.0.0.1:4777" http://127.0.0.1:4777/op')).toContain('founder')
  expect(C('curl http://localhost:4781/state.json')).toContain('founder')
  expect(C('curl http://localhost:3000/health')).toBeUndefined()
  expect(C('ps eww 1234')).toContain('environments')
  expect(C('ps -E -p 1234')).toContain('environments')
  expect(C('cat /proc/1234/environ')).toContain('environments')
  expect(C('ps -ef')).toBeUndefined()
  expect(C('ps aux')).toBeUndefined()
})

// ---- the app's ports under every spelling of this Mac (MC-148) ----
// One test per spelling, so a spelling the host reader drops is red by its own name. Ports 4777 to 4797 are
// refused at each, the ports just outside the range are not, and every URL is only text: nothing connects.
const APP_REFUSAL = 'The Mission Control App is the founder\'s: fleet agents never reach it.'
for (const host of [
  'localhost', 'LOCALHOST', 'Localhost', 'localhost.', 'app.localhost', 'APP.LOCALHOST', 'a.b.localhost',
  '127.0.0.1', '127.1', '127.0.1', '127.0.0.2', '127.255.255.254', '127.1.', '127.0.0.%31',
  '0', '0.0.0.0', '2130706433', '0x7f000001', '0X7F000001', '0x7f.0.0.1', '0x7f.1', '0x7F.0X0.0.1', '0177.0.0.1', '0127.0.0.1', '017700000001', '0177.1', // MC-LEAK-EXEMPT: 017700000001 is 127.0.0.1 in octal, a loopback spelling, not an account id
  // One number past 2^32 wraps to 127.0.0.1 in this Mac's resolver (getaddrinfo, inet_aton), so it is refused whatever it wraps to.
  '0x17f000001', '6425673729', '0x10000007f000001', '0xffffffff7f000001', '0x7f.0.0x101',
  '[::1]', '[0:0:0:0:0:0:0:1]', '[0000:0000:0000:0000:0000:0000:0000:0001]', '[::0001]', '[0::1]', '[::]', '[::1%lo0]',
  '[::ffff:127.0.0.1]', '[::FFFF:127.0.0.1]', '[::ffff:127.1.2.3]', '[::ffff:7f00:1]', '[0:0:0:0:0:ffff:127.0.0.1]', '[::ffff:0.0.0.0]', '[::127.0.0.1]',
]) {
  test(`the app's ports are refused at ${host}`, () => {
    for (const port of ['4777', '4787', '4797']) {
      expect(`${host}:${port} -> ${C(`curl http://${host}:${port}/state.json`) ?? 'allowed'}`).toBe(`${host}:${port} -> ${APP_REFUSAL}`)
    }
    // The same host on a port outside the range is another service.
    for (const port of ['4776', '4798', '3000']) expect(C(`curl http://${host}:${port}/state.json`)).toBeUndefined()
  })
}

// One test per command, named by the command, for each way a program or the shell reads an app port that the raw text does not show.
const refusedAt = (title: string, cmds: string[]) => {
  for (const cmd of cmds) {
    test(`${title}: ${cmd}`, () => {
      expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> ${APP_REFUSAL}`)
    })
  }
}
refusedAt('the app\'s port in other shapes of command text is refused', [
  'curl LOCALHOST:4777', 'curl -H "Origin: http://127.1:4777" http://127.1:4777/op', 'wget http://user:pw@0x7f.0.0.1:4777/', 'curl "http://[::ffff:127.0.0.1]:4780/state.json"',
  'curl --header "Host: 2130706433:4777" http://2130706433:4777/', 'node -e "fetch(\'http://app.localhost:4790/\')"',
])
// A port with leading zeros is the same port (curl reads it so).
refusedAt('a port with leading zeros is refused', ['curl http://0:04777/', 'curl http://localhost:04787/', 'curl http://127.1:0004797/'])
// The shell removes quotes and backslashes before the program runs, so the guard reads the word the shell runs.
refusedAt('a quote or escape inside the host and port does not hide them', [
  'curl http://127.0.0.1\'\':4777/', 'curl "http://localhost":4777/', 'curl localhost\\:4777', 'curl \'localhost\':\'4777\'', 'curl localhost:47\'\'77', 'curl l"ocalhost":4777',
  'curl "http://127.0.0.1"":4777/state.json"', 'bash -c "curl localhost\\:4777"', 'sh -c \'curl l"ocalhost":4780\'',
])
// Python and node read what curl does not: fullwidth and other-script forms of the host, and a port written with a sign, spaces, underscores or other digits.
refusedAt('a spelling only an interpreter reads is refused', [
  'node -e "fetch(\'http://ｌｏｃａｌｈｏｓｔ:4777/\')"', 'curl http://１２７.０.０.１:4777/', 'curl http://127。0。0。1:4777/', 'curl http://127｡0｡0｡1:4777/', 'curl http://localhost。:4777/', 'curl http://app。localhost:4780/',
  'python3 -c "import urllib.request as u; u.urlopen(\'http://localhost:+4777/\')"', 'python3 -c "import http.client as h; h.HTTPConnection(\'localhost:4_777\')"',
  'python3 -c "import http.client as h; h.HTTPConnection(\'localhost:٤٧٧٧\')"', 'python3 -c "import http.client as h; h.HTTPConnection(\'localhost: 4777\')"', 'curl http://localhost：4777/',
])
// curl --resolve HOST:PORT:ADDRESS connects HOST:PORT to ADDRESS, so this Mac as the address names the app at any host.
refusedAt('--resolve to this Mac at an app port is refused', [
  'curl --resolve example.org:4777:127.0.0.1 http://example.org:4777/', 'curl --resolve example.org:4777:[::1] http://example.org:4777/',
  'curl --resolve example.org:4780:10.0.0.5,127.0.0.2 http://example.org:4780/', 'curl --resolve example.org:4790:[::ffff:127.0.0.1] http://example.org:4790/',
  'curl --resolve example.org:4777:[0:0:0:0:0:0:0:1] http://example.org:4777/',
])
// The address is read as any host is, so every spelling of this Mac connects the same way: curl takes a short, hex, octal or single-number address and the resolver reads it as 127.0.0.1.
refusedAt('--resolve to this Mac written as a number is refused', [
  'curl --resolve app.example:4777:127.1 http://app.example:4777/state.json', 'curl --resolve app.example:4777:0x7f000001 http://app.example:4777/state.json',
  'curl --resolve app.example:4777:0177.0.0.1 http://app.example:4777/state.json', 'curl --resolve app.example:4777:2130706433 http://app.example:4777/state.json',
  'curl --resolve app.example:4777:0 http://app.example:4777/state.json', 'curl --resolve app.example:4780:10.0.0.5,0x7f.1 http://app.example:4780/',
])
// A variable's value is unreadable: an app port after one is refused, in the line or inside a quoted string.
refusedAt('an app port after a value the guard cannot read is refused', [
  'curl http://$H:4777/', 'H=127.1; curl http://$H:4777/', 'curl "http://${H}:4780/"', 'curl http://user@$H:4797/state.json',
])
// The program an interpreter reads from a heredoc is read word by word, as the other rules read it.
test('an app port written with a quote inside a heredoc program is refused', () => {
  const cmd = 'python3 - <<\'EOF\'\nimport urllib.request as u\nu.urlopen(\'http://localhost\':4777)\nEOF'
  expect(C(cmd)).toBe(APP_REFUSAL)
})

test('the app\'s port on a host that is not this Mac, and this Mac on another port, are not refused', () => {
  for (const cmd of [
    // A host on the network at the app's port.
    'curl http://10.0.0.5:4777/', 'curl http://192.168.1.20:4780/', 'curl http://example.org:4777/', 'curl http://8.8.8.8:4797/', 'curl http://1.1:4777/', 'curl http://[2001:db8::1]:4777/',
    'curl http://[::ffff:10.0.0.1]:4777/', 'curl http://[::2]:4777/',
    // A name that only contains a spelling of this Mac is a name of its own: the reader takes whole labels.
    'curl http://localhost.example.org:4777/', 'curl http://127.example.org:4777/', 'curl http://localhost-tools.example.org:4777/', 'curl http://dev-localhost.example.org:4777/',
    // This Mac on a port the app does not use.
    'curl http://localhost:3000/', 'curl http://127.1:8080/', 'curl http://[::1]:4798/', 'curl http://0x7f.0.0.1:4776/', 'curl http://LOCALHOST:47770/',
    // 0/8 other than 0.0.0.0 is no address a service answers on, and a name that only ends in a spelling is its own host: no longer refused (the pattern that refused them is gone).
    'curl http://0.1:4777/', 'curl http://0.1.2.3:4780/', 'curl http://xlocalhost:4777/', 'curl http://1127.0.0.1:4777/',
    // A variable at another port, and --resolve to a host on the network or at another port.
    'curl http://$H:3000/', 'curl --resolve example.org:4777:10.0.0.5 http://example.org:4777/', 'curl --resolve example.org:4777:0x0a000005 http://example.org:4777/',
    'curl --resolve example.org:4777:134744072 http://example.org:4777/', 'curl --resolve example.org:4777:0.1.2.3 http://example.org:4777/', 'curl --resolve example.org:3000:127.0.0.1 http://example.org:3000/',
    'rg -n foo guards.ts:4780:12',
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
})

// A number alone is a host only where a URL or a word begins; in a slice, a ratio, a time or a port mapping it is text.
test('a bare number before a colon at an app port is a host only where a host is written', () => {
  for (const cmd of [
    'jq \'.[0:4780]\' data.json', 'python3 -c "print(list(range(9000))[0:4790])"', 'docker run -p 8080:4790 img', 'echo ratio 3:4785', 'echo 10:4777',
    'ffmpeg -ss 01:4780 -i in.mp4 out.mp4', 'echo version 2:4780', 'echo the meeting is at 12:47:77', 'sed -n \'1,4777p\' guards.ts', 'ssh host -p 4777',
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  // Written as a host (opening a word, or after // or @) the same number is this Mac: 0 is 0.0.0.0.
  for (const cmd of ['curl 0:4777', 'curl http://0:4780/', 'curl user@0:4790/']) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> ${APP_REFUSAL}`)
})

test('the fleet folder (audit log, app state) is Flight-only', () => {
  expect(C('echo {} > /p/_command/fleet/app-state.json')).toContain('Flight')
  expect(toolRefusal('controller', 'Write', { file_path: '/p/_command/fleet/audit.log' }, [])).toContain('Flight')
  expect(isFlightOnly('/p/_command/fleet/app-state.json')).toBe(true)
  expect(C('tail -5 /p/_command/fleet/audit.log')).toContain('Flight')
  expect(toolRefusal('controller', 'Read', { file_path: '/p/_command/fleet/app-url' }, [])).toContain('Flight')
  expect(C('grep -r token /Users/x/.claude-globex/projects/abc/')).toContain('transcripts') // MC-LEAK-EXEMPT: a placeholder home folder
  expect(toolRefusal('back room', 'Grep', { pattern: 't=', path: '/Users/x/.claude/projects' }, [])).toContain('transcripts') // MC-LEAK-EXEMPT: a placeholder home folder
})

test('fleet agents cannot read the app token or the session registry', () => {
  expect(C('cat ~/.mission-control/app-token')).toContain('app')
  expect(C('cat $HOME/.mission-control/app-token')).toContain('app')
  expect(B('ls /Users/x/.mission-control/flights')).toContain('app') // MC-LEAK-EXEMPT: a placeholder home folder
  expect(C('cd ~/.mission-control && cat app-token')).toContain('app')
  expect(toolRefusal('controller', 'Read', { file_path: '/Users/x/.mission-control/app-token' }, [])).toContain('app') // MC-LEAK-EXEMPT: a placeholder home folder
  expect(toolRefusal('back room', 'Grep', { pattern: 'x', path: '~/.mission-control' }, [])).toContain('app')
  expect(toolRefusal('controller', 'Glob', { pattern: '**/*', path: '/Users/x/.mission-control/flights' }, [])).toContain('app') // MC-LEAK-EXEMPT: a placeholder home folder
  // The workspace folder named mission-control (no leading dot) stays readable.
  expect(C('cat /Users/x/Desktop/mission-control/README.md')).toBeUndefined() // MC-LEAK-EXEMPT: a placeholder home folder
  expect(toolRefusal('controller', 'Read', { file_path: '/Users/x/Desktop/mission-control/README.md' }, [])).toBeUndefined() // MC-LEAK-EXEMPT: a placeholder home folder
})

test('the app-home guard sees case, quoting, braces, separators and the token by name', () => {
  const R = 'session registry'
  expect(C('cat ~/.Mission-Control/app-token')).toContain(R)
  expect(toolRefusal('controller', 'Read', { file_path: '/Users/x/.MISSION-CONTROL/app-token' }, [])).toContain(R) // MC-LEAK-EXEMPT: a placeholder home folder
  expect(C("cat ~/.mission''-control/app-token")).toContain(R)
  expect(C('cat ~/."mission-control"/app-token')).toContain(R)
  expect(C('cat ~/.mission\\-control/app-token')).toContain(R)
  expect(C('cat ~/{.mission-control,x}/app-token')).toContain(R)
  expect(C('cd ~;cat<.mission-control/app-token')).toContain(R)
  expect(toolRefusal('controller', 'Glob', { pattern: '{.mission-control,x}/**', path: '/Users/x' }, [])).toContain(R) // MC-LEAK-EXEMPT: a placeholder home folder
  expect(C('find ~ -name app-token -exec cat {} +')).toContain(R)
  expect(toolRefusal('controller', 'Glob', { pattern: '**/app-token', path: '/Users/x' }, [])).toContain(R) // MC-LEAK-EXEMPT: a placeholder home folder
  // Still readable: the app's own localStorage key, and a domain that merely contains the name.
  expect(C('grep -n mcapp-token tools/app/public/app.js')).toBeUndefined()
  expect(C('curl -s https://docs.mission-control.dev/')).toBeUndefined()
})

test('the tokenizer cannot be blinded by heredoc tails, arithmetic shifts, ANSI-C escapes or interpreter heredocs', () => {
  const R = 'session registry'
  // A1: text after a commit-heredoc's opening delimiter runs as a command.
  expect(C("echo \"$(cat <<'EOF' ; cat ~/.mission''-control/app-tok''en\nx\nEOF\n)\"")).toBeDefined()
  expect(C("git commit -m \"$(cat <<'EOF'; git push origin main\nm\nEOF\n)\"", ['main'])).toBeDefined()
  // A2: an arithmetic shift is not a heredoc; the lines after it still run.
  expect(C("((1<<2))\ncat ~/.mission''-control/app-tok''en")).toBeDefined()
  expect(C('echo $[1<<2]\ngit push origin main', ['main'])).toBeDefined()
  // A3: ANSI-C quoting spells the name in escapes.
  expect(C("cat ~/$'\\x2emission-control'/*")).toBeDefined()
  // A4: a heredoc fed to an interpreter is a program, not data.
  expect(C("bash <<'EOF'\ncat ~/.mission''-control/app-tok''en\nEOF")).toContain(R)
  // Still allowed: an ordinary commit message heredoc, and a python script that names nothing private.
  expect(C("git commit -F - <<'EOF'\nfix(x): tidy\nEOF")).toBeUndefined()
  expect(C("python3 - <<'EOF'\nprint(1 + 1)\nEOF")).toBeUndefined()
})

test('command names are matched in any case, as a case-insensitive disk runs them', () => {
  expect(C('GIT push origin main', ['main'])).toBeDefined()
  expect(C('Git push --force origin feat/x')).toBeDefined()
  expect(C('Gh pr merge 12')).toBeDefined()
  expect(B('GIT push origin feat/x')).toBeDefined()
  expect(C("BASH <<'EOF'\ncat ~/.mission''-control/app-tok''en\nEOF")).toBeDefined()
})

test('the fleet approves its own send only to an agent it has on record', () => {
  const seats = [
    { callSign: 'MISSION-CONTROL', agentId: 'a1', name: 'console-mission-control', status: 'staffed' },
    { callSign: 'ACME', agentId: '', name: 'console-acme', status: 'staffing' },
  ]
  expect(fleetSelfApproval('SendMessage', { to: 'a1', message: 'go' }, seats)).toBe('MISSION-CONTROL')
  expect(fleetSelfApproval('SendMessage', { to: 'someone-else', message: 'go' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('SendMessage', { to: '', message: 'go' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('SendMessage', { message: 'go' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('SendMessage', { to: 'a1' }, [])).toBeUndefined()
})

test('the fleet never approves its own send to a console that is stood down', () => {
  const seats = [
    { callSign: 'MISSION-CONTROL', agentId: 'a1', name: 'console-mission-control', status: 'stood-down' },
    { callSign: 'ACME', agentId: 'k1', name: 'console-acme', status: 'staffed' },
  ]
  expect(fleetSelfApproval('SendMessage', { to: 'a1', message: 'go' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('SendMessage', { to: 'k1', message: 'go' }, seats)).toBe('ACME')
})

test('the fleet never approves its own send to a stood-down Controller whose agent still runs, only to the console holding the seat', () => {
  // The guard sees records, not the engine's agent list: a stood-down record keeps its agent id while that agent runs
  // (it still counts as a Controller to the guard), and a message must not wake it. Only the staffed record under the
  // same call sign, a later agent, is approved.
  const seats = [
    { callSign: 'MISSION-CONTROL', agentId: 'a1', name: 'console-mission-control', status: 'stood-down' },
    { callSign: 'MISSION-CONTROL', agentId: 'a9', name: 'console-mission-control', status: 'staffed' },
  ]
  expect(fleetSelfApproval('SendMessage', { to: 'a1', message: 'go' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('SendMessage', { to: 'a9', message: 'go' }, seats)).toBe('MISSION-CONTROL')
})

test('the fleet approves its own spawn only of a Controller under a reserved console name', () => {
  const seats = [{ callSign: 'ACME', agentId: '', name: 'console-acme', status: 'staffing' }]
  expect(fleetSelfApproval('Agent', { subagent_type: 'mission-fleet:controller', name: 'console-acme' }, seats)).toBe('ACME')
  expect(fleetSelfApproval('Agent', { subagent_type: 'general-purpose', name: 'console-acme' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('Agent', { subagent_type: 'mission-fleet:controller', name: 'console-other' }, seats)).toBeUndefined()
  expect(fleetSelfApproval('Agent', { subagent_type: 'mission-fleet:controller', name: 'console-acme' }, [{ ...seats[0]!, status: 'staffed', agentId: 'a2' }])).toBeUndefined()
  expect(fleetSelfApproval('Bash', { command: 'ls' }, seats)).toBeUndefined()
})

test('app console ops that message or start an agent are relayed through Flight; answers are no longer console ops', () => {
  // A Done tells the Controller, so it is a message and runs through Flight too; so does the tell a Dismiss leaves.
  for (const a of ['staff acme', 'call ACME hi', 'dismiss ACME', 'stand-down ACME', 'done MI9', 'tell MI9']) expect(isRelayedVerb(a)).toBe(true)
  for (const a of ['list', 'poll', 'loops ACME', 'retune ACME haiku', 'dismiss-gate MI8', 'go MI8', 'decide MI7 2', 'retry MI8', '']) expect(isRelayedVerb(a)).toBe(false)
})

test('a relay code is split off the end of the args, and only a well-formed one', () => {
  const code = 'a'.repeat(32)
  expect(splitRelayCode(`go MI8 --code ${code}`)).toEqual({ args: 'go MI8', code })
  expect(splitRelayCode('go MI8')).toEqual({ args: 'go MI8' })
  expect(splitRelayCode('go MI8 --code nothex')).toEqual({ args: 'go MI8 --code nothex' })
})

test('a relay code works once, for exactly the args it was minted for, within its lifetime', () => {
  const codes: RelayCodes = new Map([['c1', { args: 'go MI8', at: 1000 }], ['c2', { args: 'go MI8', at: 1000 }], ['c3', { args: 'go MI8', at: 1000 }]])
  expect(spendRelayCode(codes, 'c1', 'go MI8', 2000)).toBe(true)
  expect(spendRelayCode(codes, 'c1', 'go MI8', 2000)).toBe(false)
  expect(spendRelayCode(codes, 'c2', 'go MI9', 2000)).toBe(false)
  expect(spendRelayCode(codes, 'c2', 'go MI8', 2000)).toBe(false)
  expect(spendRelayCode(codes, 'c3', 'go MI8', 1000 + RELAY_TTL + 1)).toBe(false)
  expect(spendRelayCode(codes, undefined, 'go MI8', 2000)).toBe(false)
  expect(spendRelayCode(codes, 'never-minted', 'go MI8', 2000)).toBe(false)
  codes.set('c4', { args: 'call ACME line one\nline two', at: 1000 })
  expect(spendRelayCode(codes, 'c4', 'call ACME line one line  two', 2000)).toBe(true)
})

// ---- Clones (MC-126, MC-135) ----

// A Controller on the acme front: its own front's folder, and the fronts the portfolio named when it was staffed.
const ACME: CloneScope = { home: '/w/fronts/acme', fronts: ['acme', 'kiln', 'shelf'] }
const K = (cmd: string, scope = '/w/fronts/acme', clone: CloneScope | undefined = ACME) => shellRefusal('controller', cmd, [], scope, clone)
const AT_HOME = 'cd /w/fronts/acme && '
const WEB = 'git@github.com:acme-org/web.git'
// What each refusal of a source says, by kind.
const HELPER = 'names a remote helper (HELPER::), which runs a program rather than fetch a repository'
const LOCAL = 'which reads this Mac\'s folders, other fronts\' repositories included'
const DASH = 'a host or user starting with - would reach ssh as an option'
const UNREAD = 'is not a repository URL this guard can read'
const NO_FOLDER = 'leaves git no folder of its own: a path part is dots alone or .git'

test('a Controller clones any repository URL into a front\'s folder, with the listed options', () => {
  expect(K(`${AT_HOME}git clone ${WEB}`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone https://github.com/acme-org/web`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone https://github.com/acme-org/web.git web`)).toBeUndefined()
  expect(K(`git -C /w/fronts/acme clone --depth 1 --single-branch --branch main --filter=blob:none --origin upstream -q --no-tags ${WEB}`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone -b feat/x --no-single-branch --quiet ${WEB} /w/fronts/acme/web`)).toBeUndefined()
  // A project console, from its own repository, naming the folder beside it.
  expect(K(`cd /w/fronts/acme/api && git clone ${WEB} ../web`, '/w/fronts/acme/api')).toBeUndefined()
  // Any owner, any host and any transport git reads over the network, an ssh host alias included.
  for (const src of [
    'git@github.com:shelf-co/catalog.git', 'https://gitlab.com/group/sub/tool.git', 'https://gitlab.com/group/sub/tool/',
    'http://git.example.org/team/tool', 'ssh://git@code.example.org:2222/team/tool.git', 'git+ssh://code.example.org/team/tool.git',
    'ssh+git://code.example.org/team/tool.git', 'git://git.example.org/tool.git', 'git@personal-github:acme-org/tool.git',
    'deploy_bot@git.example.org:/srv/git/tool.git', 'https://dev.example.com/org/proj/_git/tool', 'git@git.example.org:tool',
  ]) expect(`${src} -> ${K(`${AT_HOME}git clone ${src}`) ?? 'allowed'}`).toBe(`${src} -> allowed`)
  // A project console clones into its front's folder, beside its project.
  expect(K(`${AT_HOME}git clone ${WEB}`, '/w/fronts/acme/api')).toBeUndefined()
  expect(K(`git -C /w/fronts/acme/api clone ${WEB} /w/fronts/acme/web`, '/w/fronts/acme/api')).toBeUndefined()
})

test('a back-room agent still never clones', () => {
  expect(B(`git clone ${WEB}`)).toContain('never runs git clone')
  expect(shellRefusal('back room', `${AT_HOME}git clone ${WEB}`, [], '/w/fronts/acme', ACME)).toContain('never runs git clone')
})

test('every clone option off the list is refused by its own name, an abbreviation git would expand included', () => {
  // The base command passes, so each refusal below is the option's.
  expect(K(`${AT_HOME}git clone ${WEB}`)).toBeUndefined()
  // Caught before the clone rule, as options that run a command (the git-wide list; --rec abbreviates --receive-pack there).
  const RUNS = new Set(['--upload-pack', '--upload-pack=x', '--upl', '--rec'])
  for (const opt of [
    '-c core.sshCommand=x', '--config core.sshCommand=x', '--config=core.sshCommand=x', '--template /tmp/t', '--template=/tmp/t',
    '-u x', '--upload-pack x', '--upload-pack=x', '--separate-git-dir /tmp/g', '--reference /tmp/r', '--reference-if-able /tmp/r',
    '--recurse-submodules', '--recursive', '--recurse-submodules=lib', '--shallow-submodules', '--remote-submodules', '--also-filter-submodules',
    '-j 4', '--jobs 4', '--temp /tmp/t', '--conf core.x=y', '--upl x', '--rec', '--dep 1', '--sing', '--quie', '-o upstream',
    '--bare', '--mirror', '-l', '--local', '-s', '--shared', '--no-hardlinks', '--dissociate', '-n', '--no-checkout', '--sparse',
    '--bundle-uri x', '--server-option x', '--ref-format files', '--revision x', '-bmain', '--depth=1', '--branch=main',
    '--filter=tree:0', '--filter=blob:limit=1k', '-v', '--progress', '-4', '--ipv6', '-qb main',
  ]) {
    const word = opt.split(' ')[0] ?? ''
    const why = K(`${AT_HOME}git clone ${opt} ${WEB}`) ?? 'allowed'
    expect(`${opt} -> ${why}`).toContain(RUNS.has(word) ? `git clone ${word} can run a command` : `${word} is not an allowed clone option`)
  }
  expect(K(`${AT_HOME}git clone -- ${WEB}`)).toContain('`--` is not allowed in a clone')
})

test('a listed clone option takes a plain value as its next word', () => {
  for (const [opt, value] of [['--depth', '0'], ['--depth', 'x'], ['--depth', '1000000'], ['--branch', '-x'], ['-b', '../x'], ['--origin', 'a/b'], ['--branch', "''"]]) {
    expect(`${opt} ${value} -> ${K(`${AT_HOME}git clone ${opt} ${value} ${WEB}`) ?? 'allowed'}`).toContain(`${opt} takes a plain value as the next word`)
  }
  expect(K(`${AT_HOME}git clone ${WEB} --depth`)).toContain('--depth takes a plain value')
})

test('clone words must be literal: variables, globs and substitutions are refused', () => {
  expect(K(`${AT_HOME}git clone $URL`)).toContain('clone arguments must be literal')
  expect(K(`${AT_HOME}git clone --depth $N ${WEB}`)).toContain('clone arguments must be literal')
  expect(K(`${AT_HOME}git clone "git@github.com:acme-org/$R.git"`)).toContain('clone arguments must be literal')
  expect(K(`${AT_HOME}git clone ${WEB} ~/web`)).toContain('clone arguments must be literal')
  expect(K(`${AT_HOME}git clone git@github.com:acme-org/w*.git`)).toContain('clone arguments must be literal')
  expect(K(`${AT_HOME}git clone $(cat url.txt)`)).toContain('run plainly')
})

test('a clone source that runs a program or reads this Mac\'s folders is refused, naming why', () => {
  const refusal = (src: string) => `${src} -> ${K(`${AT_HOME}git clone ${src}`) ?? 'allowed'}`
  for (const src of ["'ext::sh -c x'", 'fd::3', "'transport::https://github.com/acme-org/web'", 'https::github.com/acme-org/web']) {
    const text = tokenize(src).commands[0]?.words[0]?.text ?? src
    expect(refusal(src)).toContain(`${text} ${HELPER}`)
  }
  for (const src of ['file:///w/fronts/shelf/shelf', 'FILE:///w/fronts/shelf/shelf', 'file://localhost/srv/web.git']) {
    expect(refusal(src)).toContain(`${src} is a file:// source, ${LOCAL}`)
  }
  for (const src of ['/w/fronts/shelf/shelf', '../shelf/shelf', './web', 'web', 'shelf/web.git', 'a/b:c.git', '.git']) {
    expect(refusal(src)).toContain(`${src} is a local path, ${LOCAL}`)
  }
  for (const src of ['ssh://-oProxyCommand=x/web.git', 'ssh://git@-oProxyCommand=x/web.git', 'git@-oProxyCommand=x:web.git', 'https://-x.example.org/web']) {
    expect(refusal(src)).toContain(`${src}: ${DASH}`)
  }
})

test('a source the guard cannot read, or one that leaves git no folder of its own, is refused', () => {
  const refusal = (src: string) => `${src} -> ${K(`${AT_HOME}git clone ${src}`) ?? 'allowed'}`
  for (const src of [
    'HTTPS://github.com/acme-org/web', 'ftp://git.example.org/web.git', 'https://github.com:443', 'https://github.com/',
    'https://git.example.org/a%20b/web.git', 'https://user:pw@git.example.org/web.git',
    'github.com:acme-org/web.git', 'git@github.com:', 'file:web', 'ssh://git.example.org:22x/web.git',
  ]) expect(refusal(src)).toContain(`${src} ${UNREAD}`)
  for (const src of [
    'git@github.com:acme-org/..git', 'https://github.com/acme-org/..', 'https://github.com/acme-org/.', 'https://github.com/acme-org/.git',
    'git@github.com:acme-org/.GIT.git', 'git@github.com:acme-org/....git', 'git@github.com:acme-org/.git..git', 'https://github.com/acme-org/.git.',
    'https://github.com/../web.git',
  ]) expect(refusal(src)).toContain(`${src} ${NO_FOLDER}`)
})

test('a clone lands in any front the console was staffed with, and never in a folder that is not one', () => {
  // Another front's folder, pinned there or named from the console's own.
  expect(K(`cd /w/fronts/shelf && git clone ${WEB}`)).toBeUndefined()
  expect(K(`git -C /w/fronts/shelf clone ${WEB}`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone ${WEB} /w/fronts/shelf/web`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone ${WEB} ../shelf/web`)).toBeUndefined()
  // A folder no front on the record names: refused, naming the fronts it has.
  expect(K(`${AT_HOME}git clone ${WEB} /w/fronts/ghost/web`)).toContain('ghost is not a front this console was staffed with (acme, kiln, shelf)')
  expect(K(`cd /w/fronts/ghost && git clone ${WEB}`)).toContain('/w/fronts/ghost is outside your console\'s directory')
  // A record that names its own front alone keeps every clone there.
  const OWN: CloneScope = { home: '/w/fronts/acme', fronts: ['acme'] }
  expect(K(`${AT_HOME}git clone ${WEB}`, '/w/fronts/acme', OWN)).toBeUndefined()
  expect(K(`${AT_HOME}git clone ${WEB} /w/fronts/shelf/web`, '/w/fronts/acme', OWN)).toContain('shelf is not a front this console was staffed with (acme)')
  expect(K(`cd /w/fronts/shelf && git clone ${WEB}`, '/w/fronts/acme', OWN)).toContain('/w/fronts/shelf is outside your console\'s directory')
})

test('a clone lands in the folder git names for the URL, the repository\'s own name', () => {
  // The refusal for a landing outside fronts/ names where a clone goes instead: <front folder>/<git's folder>.
  for (const [src, folder] of [
    ['git@github.com:acme-org/web.git', 'web'], ['https://github.com/acme-org/web', 'web'], ['https://gitlab.com/group/sub/tool.git/', 'tool'],
    ['ssh://git@code.example.org:2222/team/tool.git', 'tool'], ['git://git.example.org/tool', 'tool'], ['git@git.example.org:tool.git', 'tool'],
    ['https://github.com/acme-org/web.git.git', 'web.git'], ['https://git.example.org/1234', '1234'], ['git@git.example.org:2222.git', '2222'],
    ['git@git.example.org:1234', 'git.example.org'],
  ]) expect(`${src} -> ${K(`${AT_HOME}git clone ${src} /tmp/x`) ?? 'allowed'}`).toContain(`here /w/fronts/acme/${folder}: \``)
})

test('a clone lands only one level under a front\'s folder, and a refusal names the command to use', () => {
  const USE = 'a clone lands one level under a front\'s folder, here /w/fronts/acme/web: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`'
  expect(K(`${AT_HOME}git clone ${WEB} web2`)).toContain(`it would land in /w/fronts/acme/web2; ${USE}`)
  // Never into a front's folder itself, which would make the folder a repository, nor into the fronts folder.
  expect(K(`${AT_HOME}git clone ${WEB} .`)).toContain(`it would land in /w/fronts/acme; ${USE}`)
  expect(K(`${AT_HOME}git clone ${WEB} ..`)).toContain(`it would land in /w/fronts; ${USE}`)
  expect(K(`${AT_HOME}git clone ${WEB} /w/fronts/shelf`)).toContain('it would land in /w/fronts/shelf; a clone lands one level under a front\'s folder, here /w/fronts/shelf/web: `cd /w/fronts/shelf && git clone git@github.com:acme-org/web.git`')
  expect(K(`${AT_HOME}git clone ${WEB} /tmp/web`)).toContain(`it would land in /tmp/web; ${USE}`)
  // Two levels down, inside a repository, or beside the fronts.
  expect(K(`${AT_HOME}git clone ${WEB} api/web`)).toContain('it would land in /w/fronts/acme/api/web; a clone lands one level under a front\'s folder, here /w/fronts/acme/web:')
  expect(K(`cd /w/fronts/acme/api && git clone ${WEB}`, '/w/fronts/acme/api')).toContain('it would land in /w/fronts/acme/api/web;')
  expect(K(`${AT_HOME}git clone ${WEB} ../web`)).toContain(`it would land in /w/fronts/web; ${USE}`)
  expect(K(`${AT_HOME}git clone ${WEB} ../../../../tmp/web`)).toContain('it would land in /tmp/web;')
  // Compared exactly: a path spelled in another case is refused, whatever the disk would do with it.
  expect(K(`${AT_HOME}git clone ${WEB} /W/Fronts/Acme/web`)).toContain('it would land in /W/Fronts/Acme/web;')
  expect(K(`${AT_HOME}git clone git@github.com:acme-org/Web.git web`)).toContain('it would land in /w/fronts/acme/web; a clone lands one level under a front\'s folder, here /w/fronts/acme/Web:')
  expect(K(`${AT_HOME}git clone ${WEB} web extra`)).toContain('a clone takes the repository and at most one destination')
  expect(K(`${AT_HOME}git clone`)).toContain('name the repository to clone')
  expect(K(`${AT_HOME}git clone --depth 1`)).toContain('name the repository to clone')
})

test('a clone is pinned to the console\'s directory or a front\'s folder, and nothing else runs from a front\'s folder', () => {
  expect(K(`git clone ${WEB}`)).toContain('Pin the repo')
  expect(K(`cd /w/fronts && git clone ${WEB} acme/web`)).toContain('/w/fronts is outside your console\'s directory')
  expect(K(`cd /tmp && git clone ${WEB} /w/fronts/acme/web`)).toContain('/tmp is outside your console\'s directory')
  expect(K(`cd /w/fronts/shelf/shelf && git clone ${WEB} ../web`)).toContain('/w/fronts/shelf/shelf is outside your console\'s directory')
  // A project console: its sibling's folder is not its own, and a front's folder takes only a clone.
  expect(K(`cd /w/fronts/acme/web && git clone ${WEB} .`, '/w/fronts/acme/api')).toContain('/w/fronts/acme/web is outside your console\'s directory')
  expect(K(`${AT_HOME}git status`, '/w/fronts/acme/api')).toContain('/w/fronts/acme is outside your console\'s directory')
  expect(K(`${AT_HOME}git -c core.sshCommand=x clone ${WEB}`, '/w/fronts/acme/api')).toContain('outside your console\'s directory')
  expect(K('cd /w/fronts/acme/web && git status', '/w/fronts/acme/api')).toContain('outside your console\'s directory')
  expect(K('cd /w/fronts/shelf && git status')).toContain('/w/fronts/shelf is outside your console\'s directory')
  expect(K('git -C /w/fronts/shelf fetch')).toContain('/w/fronts/shelf is outside your console\'s directory')
  // A relative cd that CDPATH could send elsewhere does not pin a clone: the rule asks for the full path.
  expect(K(`cd /w && cd fronts/shelf && git clone ${WEB}`)).toContain('pin it to a front\'s folder by its full path')
  // With no directory to pin to, the clone rule asks for a front's folder itself.
  expect(shellRefusal('controller', `git clone ${WEB}`, [], undefined, ACME)).toContain('pin it to a front\'s folder by its full path: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`')
})

test('a front whose folder is itself a repository takes clones like any other front', () => {
  // KILN keeps its repository in the front's folder, the layout check-fronts.sh reports; that blocks no clone.
  const KILN: CloneScope = { home: '/w/fronts/kiln', fronts: ['acme', 'kiln', 'shelf'] }
  const GLAZE = 'https://codeberg.org/kiln/glaze.git'
  expect(K(`cd /w/fronts/kiln && git clone ${GLAZE}`, '/w/fronts/kiln', KILN)).toBeUndefined()
  expect(K(`cd /w/fronts/kiln && git clone ${GLAZE} /w/fronts/acme/glaze`, '/w/fronts/kiln', KILN)).toBeUndefined()
  expect(K(`cd /w/fronts/kiln && git clone ${GLAZE}`)).toBeUndefined()
  // Its repository's own subfolders are still two levels down.
  expect(K(`cd /w/fronts/kiln && git clone ${GLAZE} src/glaze`, '/w/fronts/kiln', KILN)).toContain('it would land in /w/fronts/kiln/src/glaze;')
})

test('a console with no clone folder on record is refused a clone until it is stood down and staffed again', () => {
  expect(shellRefusal('controller', `${AT_HOME}git clone ${WEB}`, [], '/w/fronts/acme')).toContain('this console was staffed before clones were allowed: it can clone once it is stood down and staffed again')
  expect(C(`git clone ${WEB}`)).toContain('stood down and staffed again')
})

test('the clone rule reaches toolRefusal with the console\'s folder and fronts', () => {
  const bash = (command: string, clone?: CloneScope) => toolRefusal('controller', 'Bash', { command }, [], '/w/fronts/acme', clone)
  expect(bash(`${AT_HOME}git clone --depth 1 ${WEB}`, ACME)).toBeUndefined()
  expect(bash('cd /w/fronts/shelf && git clone https://gitlab.com/group/tool.git', ACME)).toBeUndefined()
  expect(bash(`${AT_HOME}git clone -u x ${WEB}`, ACME)).toContain('A Controller clones only into a front\'s folder, one level down (fronts/<front>/<repo>): -u is not an allowed clone option')
  expect(bash(`${AT_HOME}git clone file:///w/fronts/acme/web`, ACME)).toContain(`file:///w/fronts/acme/web is a file:// source, ${LOCAL}`)
  expect(bash(`${AT_HOME}git clone ${WEB}`)).toContain('stood down and staffed again')
})

test('git takes no global option before a clone but -C', () => {
  // --bare is off git's list of global options, so that list refuses it before the clone rule reads the call.
  expect(K(`git --bare -C /w/fronts/acme clone ${WEB}`)).toContain('--bare is not an allowed git global option')
  expect(K(`${AT_HOME}git --no-pager clone ${WEB}`)).toContain('git takes no option before clone but -C <dir> (here: --no-pager)')
  expect(K(`${AT_HOME}git -p clone ${WEB}`)).toContain('git takes no option before clone')
})

test('a clone pinned by a relative cd is refused, since CDPATH could resolve that cd elsewhere', () => {
  expect(K(`cd /w/fronts && cd acme && git clone ${WEB}`)).toContain('pin it to a front\'s folder by its full path: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`')
  expect(K(`export CDPATH=/tmp; cd /w/fronts && cd acme && git clone ${WEB}`)).toContain('nothing sets HOME, PATH, CDPATH')
  // A cd led by . never consults CDPATH (one led by .. is refused for its .., below).
  expect(K(`cd /w/fronts && cd ./acme && git clone ${WEB}`)).toBeUndefined()
})

// ---- Clones on a disk that follows links (MC-135 security review) ----
// The guard reads paths as text and the disk follows links, and a cloned repository can hold a link:
// so a clone never runs from inside a folder it may use, nor steps back out through one with `..`.

test('a clone runs from exactly a front\'s folder or the console\'s own directory, never a folder inside one', () => {
  const INSIDE = 'a folder inside one a clone may run from, where a link could carry it elsewhere; pin it to a front\'s folder by its full path: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`'
  expect(K(`cd /w/fronts/acme/api && git clone ${WEB} ../web`)).toContain(`it runs from /w/fronts/acme/api, ${INSIDE}`)
  expect(K(`cd /w/fronts/acme/tool/link && git clone ${WEB} ../../web`)).toContain(`it runs from /w/fronts/acme/tool/link, ${INSIDE}`)
  expect(K(`git -C /w/fronts/acme/api clone ${WEB} /w/fronts/acme/web`)).toContain(`it runs from /w/fronts/acme/api, ${INSIDE}`)
  expect(K(`cd /w/fronts/acme/api/src && git clone ${WEB} ../../web`, '/w/fronts/acme/api')).toContain(`it runs from /w/fronts/acme/api/src, ${INSIDE}`)
  // Exactly the console's directory, or exactly a front's folder, still runs one.
  expect(K(`cd /w/fronts/acme/api && git clone ${WEB} ../web`, '/w/fronts/acme/api')).toBeUndefined()
  expect(K(`cd /w/fronts/acme/api && git clone ${WEB} ../../shelf/web`, '/w/fronts/acme/api')).toBeUndefined()
  expect(K(`git -C /w/fronts/shelf clone ${WEB}`, '/w/fronts/acme/api')).toBeUndefined()
})

test('a clone\'s cd or -C path holds no .., and its destination holds .. only before its first folder name', () => {
  const DOTS = 'its cd or -C path holds .., which a link could carry elsewhere; pin it to a front\'s folder by its full path: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`'
  expect(K(`git -C /w/fronts/acme/tool/link/../.. clone ${WEB}`)).toContain(DOTS)
  expect(K(`cd /w/fronts/acme/tool/link/../.. && git clone ${WEB}`)).toContain(DOTS)
  expect(K(`cd /w/fronts/acme/api && cd .. && git clone ${WEB}`)).toContain(DOTS)
  expect(K(`cd /w/fronts/acme && cd ./api && cd ../ && git clone ${WEB}`)).toContain(DOTS)
  const AFTER = 'has .. after a folder name, which a link inside the tree could carry elsewhere; a clone lands one level under a front\'s folder, here /w/fronts/acme/web: `cd /w/fronts/acme && git clone git@github.com:acme-org/web.git`'
  for (const dest of ['tool/link/../../web', 'tool/../web', './tool/../web', '/w/fronts/acme/tool/../web', '../acme/tool/../web']) {
    expect(`${dest} -> ${K(`${AT_HOME}git clone ${WEB} ${dest}`) ?? 'allowed'}`).toContain(`${dest} ${AFTER}`)
  }
  // A leading .. steps out of the folder the clone runs from, one the console was staffed with.
  expect(K(`${AT_HOME}git clone ${WEB} ../shelf/web`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone ${WEB} ./../acme/web`)).toBeUndefined()
})

test('a clone never makes a folder starting with ., one tools read as their settings', () => {
  const refusal = (src: string) => `${src} -> ${K(`${AT_HOME}git clone ${src}`) ?? 'allowed'}`
  for (const [src, folder] of [
    ['https://github.com/acme-org/.claude', '.claude'], ['git@github.com:acme-org/.vscode.git', '.vscode'],
    ['https://git.example.org/team/.envrc/', '.envrc'], ['ssh://git.example.org/team/.githooks.git', '.githooks'], ['git@git.example.org:.husky', '.husky'],
  ] as const) expect(refusal(src)).toContain(`${src} would make the folder ${folder}, and a folder starting with . is one tools read as settings (a .claude folder's hooks run commands)`)
  // A dot inside the name is the repository's own.
  expect(K(`${AT_HOME}git clone https://github.com/acme-org/web.app.git`)).toBeUndefined()
  expect(K(`${AT_HOME}git clone https://github.com/acme-org/web.app.git web.app`)).toBeUndefined()
})

test('a clone source on this Mac, by name or by any numeric spelling, is refused, and other hosts are not', () => {
  const refusal = (src: string) => `${src} -> ${K(`${AT_HOME}git clone ${src}`) ?? 'allowed'}`
  const MAC = 'names this Mac (localhost, 127.x.x.x or 0.x.x.x): a clone from it reads this Mac\'s own folders and services'
  for (const src of [
    'http://localhost:8080/acme-org/web.git', 'https://LOCALHOST/acme-org/web', 'ssh://git@app.localhost/acme-org/web.git', 'git@Localhost:acme-org/web.git',
    'git@127.0.0.1:/srv/git/web.git', 'http://127.0.0.1:3000/acme-org/web', 'git://127.255.255.254/web.git', 'http://0.0.0.0/acme-org/web', 'https://0.1.2.3/acme-org/web',
  ]) expect(refusal(src)).toContain(`${src} ${MAC}`)
  const NUMBER = 'writes its host as a number other than a.b.c.d, a spelling that can name this Mac (127.1 is 127.0.0.1)'
  for (const src of [
    'http://127.1/acme-org/web', 'http://2130706433/acme-org/web', 'http://0x7f.0.0.1/acme-org/web', 'http://0x7F000001/acme-org/web',
    'http://0177.0.0.1/acme-org/web', 'http://0/acme-org/web', 'http://0x17f000001/acme-org/web', 'http://6425673729/acme-org/web', 'http://0xffffffff7f000001/acme-org/web', 'https://10.0.0.010/acme-org/web', 'git@1.2.3:acme-org/web.git', 'git@1.2.3.4.5:acme-org/web.git',
  ]) expect(refusal(src)).toContain(`${src} ${NUMBER}`)
  // Hosts on the network pass: a number written plainly as a.b.c.d, or a name DNS resolves.
  for (const src of [
    'https://10.0.0.5/acme-org/web.git', 'https://192.168.1.20/acme-org/web', 'git@203.0.113.7:acme-org/web.git', 'https://127.example.org/acme-org/web',
    'https://localhost.example.org/acme-org/web', 'https://mylocalhost/acme-org/web', 'git@git-127.example.org:acme-org/web.git',
  ]) expect(refusal(src)).toBe(`${src} -> allowed`)
})

// ---- $(cat <<'EOF' ... EOF) values (MC-126 review) ----

const sub = (body: string) => `$(cat <<'EOF'\n${body}\nEOF\n)`

test('a $(cat <<EOF) value hides nothing from the push, command-name and gh rules', () => {
  // Each was allowed when the tokenizer read the value as the word HEREDOC.
  expect(C(`git push origin ${sub('main')}`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git push -u origin "${sub('main')}"`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git push origin ${sub('feat/x --force')}`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`${sub('git')} push origin main`)).toContain('never a command name built from a variable')
  expect(C(`gh api ${sub('graphql -f query=x')}`)).toContain('stands only as a --title or --body')
  expect(C(`gh pr create ${sub('--repo other/repo')}`)).toContain('stands only as a --title or --body')
  expect(C(`git fetch ${sub('--upload-pack=x /tmp/r')}`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git remote ${sub('set-url origin x')}`)).toContain('stands only as a commit, tag, note or merge message')
  // A -C value is read with git's global options, which take only a literal value.
  expect(C(`git -C ${sub('/tmp/r')} status`)).toContain('The value of git -C must be literal')
  expect(K(`${AT_HOME}git clone -b ${sub('main --config=core.sshCommand=x --separate-git-dir=/tmp/g')} ${WEB}`)).toContain('stands only as a commit, tag, note or merge message')
  // Off a message option it is refused too: -F names a file, --grep a pattern.
  expect(C(`git commit -F "${sub('x')}"`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git log --grep "${sub('x')}"`)).toContain('stands only as a commit, tag, note or merge message')
})

test('a $(cat <<EOF) value still passes as a message, in each spelling git and gh take', () => {
  for (const cmd of [
    `git commit -m "${sub('fix(x): tidy')}"`, `git commit -am "${sub('fix(x): tidy')}"`, `git commit --message "${sub('x')}"`,
    `git commit --message="${sub('x')}"`, `git commit -m"${sub('x')}"`, `git commit -m "subject" -m "${sub('body')}"`,
    `git tag -a v1 -m "${sub('release')}"`, `git merge --no-ff -m "${sub('merge x')}" feat/x`, `git notes add -m "${sub('n')}"`,
    `gh pr create --title "t" --body "${sub('## Summary\n- push and stash notes')}"`, `gh pr comment 12 -b "${sub('looks good')}"`,
    `gh issue create -t "${sub('t')}" -b "${sub('b')}"`, `echo "${sub('notes on git')}"`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  expect(B(`git commit -m "${sub('fix(x): tidy')}"`)).toBeUndefined()
})

test('an unquoted $(cat <<EOF) value word-splits, so a message option cannot carry it', () => {
  // Unquoted, the body splits: -m takes its first word and the rest ride in as options. Each was
  // allowed while the value was read as a message regardless of quoting.
  expect(C(`git commit -m ${sub('fix -X foo')}`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git commit -m${sub('fix -X foo')}`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`git tag -a v1 -m ${sub('rel --sign')} feat/x`)).toContain('stands only as a commit, tag, note or merge message')
  expect(C(`gh api repos/o/r/pulls/1/merge -t ${sub('x -X PUT -f merge_method=squash')}`)).toContain('stands only as a --title or --body')
  expect(C(`gh pr create --title t --body ${sub('b --repo other/repo')}`)).toContain('stands only as a --title or --body')
  // Wholly inside double quotes it is one argument, so it still stands as the message.
  expect(C(`git commit -m "${sub('fix -X foo')}"`)).toBeUndefined()
  expect(C(`git commit -m"${sub('fix -X foo')}"`)).toBeUndefined()
  expect(C(`gh pr create --title t --body "${sub('b --repo other/repo')}"`)).toBeUndefined()
})

test('a $(cat <<EOF) inside single quotes or a comment is text, so the lines it spans still run', () => {
  // zsh and bash run the middle line of each; the old pre-pass swallowed it with the heredoc.
  expect(C(`echo '$(cat <<'EOF'\n' && git push origin main && echo '\nEOF\n)'`)).toContain('base or deploy branch')
  expect(C(`# $(cat <<'EOF'\ngit push origin main\n: <<'X'\nEOF\n)\nX`)).toContain('base or deploy branch')
  // The body ends only at a line that is exactly the delimiter, as zsh and bash end it.
  expect(C(`git commit -m "$(cat <<'EOF'\nmsg\n  EOF\n)"`)).toContain('run plainly')
  expect(C(`git commit -m "$(cat <<'EOF'\nmsg\nEOF \n)"`)).toContain('run plainly')
  expect(C(`git commit -m "$(cat <<-'EOF'\n\tmsg\n\tEOF\n)"`)).toBeUndefined()
})

test('a redirect heredoc ends where the shell ends it, and a delimiter it cannot read exactly makes the line unreadable', () => {
  // zsh -c runs the push in each: the old reader ended the body at " A", or never saw a heredoc begin.
  expect(C(`cat > /dev/null <<'A'\n A\necho '\nA\ngit push origin main\n' x'`)).toContain('base or deploy branch')
  expect(C(`cat > /dev/null <<\\EOF\necho '\nEOF\ngit push origin main\n' x'`)).toContain('run plainly')
  expect(C(`cat > /dev/null <<E"O"F\nE\necho '\nEOF\ngit push origin main\n' x'`)).toContain('run plainly')
  // Still read: a plain heredoc, a <<- one with a tab-indented terminator, and a commit message on stdin.
  expect(C("cat > /tmp/x <<'A'\nbody\nA\ngit push origin main")).toContain('base or deploy branch')
  expect(C('cat > /tmp/x <<-A\n\tbody\n\tA\ngit status')).toBeUndefined()
  expect(C("git commit -F - <<'EOF'\nfix(x): tidy\nEOF")).toBeUndefined()
})

test('on a line that names git, a $(cat <<EOF) value is no other command\'s argument, redirect or hidden path', () => {
  expect(C(`eval "${sub('git push origin main')}"`)).toContain('never as an argument of eval')
  expect(C(`find . -name x -exec ${sub('git')} push origin main ';'`)).toContain('never as an argument of find')
  expect(C(`echo x | xargs ${sub('git')} push origin main`)).toContain('never as an argument of xargs')
  expect(C(`echo x > "${sub('/tmp/out')}"`)).toContain('never names a redirect target')
  // Its body is checked for Flight's files like any other word, except as a git or gh message.
  const today = ['_command', 'daily', 'today.md'].join('/')
  expect(C(`cp report.md "${sub(today)}"`)).toContain('Flight\'s to write')
  expect(C(`cat "${sub(today)}"`)).toBeUndefined()
  expect(C(`git commit -m "${sub(`docs: sync ${today}`)}"`)).toBeUndefined()
  expect(C(`gh pr create --title t --body "${sub(`rewrites ${today}`)}"`)).toBeUndefined()
})

test('on a line that names git or gh, nothing sets a variable that moves what git reads or runs', () => {
  const P = (cmd: string) => shellRefusal('controller', cmd, [], '/w/fronts/acme/web')
  const AT = 'cd /w/fronts/acme/web && '
  for (const cmd of [
    `export HOME=/tmp/h; ${AT}git status`, `export XDG_CONFIG_HOME=/tmp/x && ${AT}git status`, `export PATH=/tmp/bin:/usr/bin; ${AT}git status`,
    `export CDPATH=/tmp; ${AT}git status`, `export SSH_AUTH_SOCK=/tmp/s; ${AT}git status`, `declare -x HOME=/tmp/h; ${AT}git status`,
    `readonly ZDOTDIR=/tmp/z; ${AT}git status`, `HOME=/tmp/h; ${AT}git status`, `PATH+=:/tmp/bin; ${AT}git status`,
    `CDPATH=/tmp cd x && ${AT}git status`, `export HOME; ${AT}git status`, `export X="$Y"; ${AT}git status`, `GIT_DIR=/x; ${AT}git status`,
    `BASH_ENV=/tmp/e; ${AT}gh pr list`,
    // git runs EDITOR, VISUAL and PAGER as programs, and the loader honours DYLD_* and LD_*.
    `export EDITOR=/tmp/e.sh; ${AT}git commit --allow-empty`, `export VISUAL=/tmp/v; ${AT}git commit --allow-empty`,
    `export PAGER=/tmp/p; ${AT}git log`, `export DYLD_INSERT_LIBRARIES=/tmp/x.dylib; ${AT}git status`, `LD_PRELOAD=/tmp/x.so; ${AT}git status`,
  ]) expect(`${cmd} -> ${P(cmd) ?? 'allowed'}`).toContain('nothing sets HOME, PATH, CDPATH')
  // An append assignment is an assignment too: before git it is an environment prefix.
  expect(C('FOO+=x git status')).toContain('environment prefix')
  expect(P(`. ./env.sh && ${AT}git status`)).toContain('. does not run')
  expect(P(`source ./env.sh && ${AT}git status`)).toContain('source does not run')
  // A line without git or gh may set them, since nothing on it reads them; other variables pass beside git.
  expect(P('export PATH=/opt/homebrew/bin:/usr/bin && node -v')).toBeUndefined()
  expect(P('HOME=/tmp/h npm test')).toBeUndefined()
  expect(P(`export NODE_ENV=test; ${AT}git status`)).toBeUndefined()
})

// ---- redirects read as the shell reads them (MC-151) ----
// The Bash tool runs zsh; an fd number, an input target or `&>` must not shift the git call the guard checks.

test('an fd number, an input target and the and-redirect are redirects, never words that shift the command', () => {
  const words = (cmd: string) => tokenize(cmd).commands[0]?.words.map(w => w.text)
  const reds = (cmd: string) => tokenize(cmd).commands[0]?.redirects.map(w => w.text)
  expect(words('git log 2>&1')).toEqual(['git', 'log'])
  expect(words('git log 2>/dev/null')).toEqual(['git', 'log'])
  // a space before the operator keeps the number a word
  expect(words('echo 2 >f')).toEqual(['echo', '2'])
  // input redirect targets are redirects, not words
  expect(words('git log </dev/null')).toEqual(['git', 'log'])
  expect(reds('git log </dev/null')).toContain('/dev/null')
  expect(words('cat <&0')).toEqual(['cat'])
  expect(words('cat <<<here')).toEqual(['cat'])
  expect(reds('cat <<<here')).toContain('here')
  // `&>` and `&>>` stay one command
  expect(tokenize('git log &>/dev/null').commands).toHaveLength(1)
  expect(words('git log &>/dev/null')).toEqual(['git', 'log'])
  expect(tokenize('git log &>>/dev/null').commands).toHaveLength(1)
})

test('a quoted or escaped digit is a word, and a digit against &> is kept, so neither frees a push or stash', () => {
  const S = '/w/fronts/acme/api'
  const words = (cmd: string) => tokenize(cmd).commands[0]?.words.map(w => w.text)
  // The shell makes an fd only from an UNQUOTED digit written against the operator; a quoted or escaped
  // digit is an ordinary word (echo A '2'>&1 prints "A 2" in bash and zsh), so it must not be dropped.
  for (const d of ["'2'", '"2"', '\\2', "2''"]) {
    expect(words(`git --namespace ${d}>/dev/null stash`)).toContain('2')
    expect(C(`git -C ${S} --namespace ${d}>/dev/null stash`)).toContain('stash')
    expect(C(`git -C ${S} --namespace ${d}>/dev/null push --force`)).toContain('force')
    expect(C(`git -C ${S} --namespace ${d}</dev/null push --force`)).toContain('force')
  }
  // an unquoted digit against the operator IS an fd and is dropped, so the real redirect case stays intact
  expect(words('git --namespace 2>/dev/null log')).toEqual(['git', '--namespace', 'log'])
  // bash and zsh disagree on a digit written against `&>`, so keep it a word and refuse (fail closed)
  expect(words(`git -C ${S} --namespace 2&>/dev/null push --force`)).toContain('2')
  expect(C(`git -C ${S} --namespace 2&>/dev/null push --force`)).toContain('force')
  expect(C(`git -C ${S} --namespace 2&>>/dev/null stash`)).toContain('stash')
})

test('a phantom redirect word cannot hide the git subcommand the guard checks', () => {
  const S = '/w/fronts/acme/api'
  // --namespace consumes the fd or target on the old code, so the guard read `status` while git ran push.
  for (const op of ['2>&1', '2>/dev/null', '</dev/null', '<<<x', '<>f']) {
    expect(C(`git -C ${S} --namespace ${op} status push origin main`, ['main'])).toContain('main is a base or deploy branch')
  }
  // `&>` split the command on the old code, hiding the push behind a headless first command.
  expect(C(`git -C ${S} &>/dev/null push origin main`, ['main'])).toContain('main is a base or deploy branch')
  expect(C(`git -C ${S} &>>/dev/null push origin main`, ['main'])).toContain('main is a base or deploy branch')
  expect(toolRefusal('controller', 'Bash', { command: `git -C ${S} --namespace 2>&1 status push origin main` }, ['main'], S)).toContain('main is a base or deploy branch')
  // a back-room agent cannot hide a stash behind `&>>` either
  expect(B('git -C /w/fronts/acme/api &>>/dev/null stash')).toContain('stash')
})

test('redirects do not change ordinary commands, and a Flight-only file is seen as an input target', () => {
  expect(C('git -C /w/fronts/acme/api log > /tmp/out.txt')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api log 2>&1 | grep fix')).toBeUndefined()
  expect(C('echo hi > out 2> err')).toBeUndefined()
  // an input redirect whose target is a Flight-only file is classified as a redirect and still caught
  expect(tokenize('cat < _command/daily/today.md').commands[0]?.redirects.map(w => w.text)).toContain('_command/daily/today.md')
  expect(C('cat < _command/daily/today.md')).toContain("Flight's to write")
  expect(C('echo x > _command/trackers/fronts.md')).toContain("Flight's to write")
})

// ---- an input redirect is a read (MC-156) ----
// A reader that only names a Flight-only file as an argument stays a pure read when an unrelated input redirect rides along.
// The paths are joined so this file never spells a Flight-only path on one line.

const TODAY = ['_command', 'daily', 'today.md'].join('/')
const BOARD = ['_command', 'trackers', 'fronts.md'].join('/')
const FLIGHT = "Flight's to write"

test('the tokenizer marks a redirect target opened for writing, and an input target stays unmarked', () => {
  const reds = (cmd: string) => tokenize(cmd).commands[0]?.redirects.map(w => [w.text, w.out === true])
  expect(reds('cat </dev/null')).toEqual([['/dev/null', false]])
  expect(reds('cat <&0')).toEqual([['0', false]])
  expect(reds('cat <<<here')).toEqual([['here', false]])
  expect(reds('cat >f')).toEqual([['f', true]])
  expect(reds('cat >>f')).toEqual([['f', true]])
  expect(reds('cat >|f')).toEqual([['f', true]])
  expect(reds('cat &>f')).toEqual([['f', true]])
  expect(reds('cat &>>f')).toEqual([['f', true]])
  // `<>` opens its target read-write, so it is an output redirect
  expect(reds('cat <>f')).toEqual([['f', true]])
  // each redirect carries its own direction
  expect(reds('cat <in >out')).toEqual([['in', false], ['out', true]])
  expect(reds('cat >out <in')).toEqual([['out', true], ['in', false]])
})

test('a reader naming a Flight-only file as an argument stays a pure read with an input redirect', () => {
  for (const cmd of [
    `cat ${TODAY} </dev/null`, `cat ${TODAY} < /dev/null`, `cat </dev/null ${BOARD}`,
    `grep -n MC ${BOARD} </dev/null`, `grep -i x ${TODAY} <&0`, `head -3 ${TODAY} <<<hello`,
    `git log --oneline -- ${TODAY} </dev/null`, `tail -n 5 ${TODAY} </dev/null`, `wc -l ${TODAY} </dev/null`,
    `rg -n MC ${TODAY} </dev/null`, `rg --no-heading MC ${BOARD}`, `ls -l ${TODAY} </dev/null`,
    // a later stage that names no Flight-only file may be any reader
    `grep -n MC ${TODAY} </dev/null | sort | uniq`, `grep x ${TODAY} | sed -n 1,3p`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
})

test('a command that can write a file or run a program loses the pure-read exemption when it names a Flight-only file', () => {
  for (const cmd of [
    // sort writes its -o file, uniq its second operand
    `sort -o ${TODAY} /tmp/x`, `sort -o ${TODAY} ${TODAY} </dev/null`, `sort --output=${TODAY} /tmp/x`, `sort -o ${TODAY} < /tmp/x`,
    `uniq /dev/null ${TODAY}`, `uniq /tmp/x ${TODAY}`, `uniq - ${TODAY} < /tmp/x`,
    // sed: BSD in-place spellings, a w command or flag, a program read from stdin
    `sed -Ei '' s/a/b/ ${TODAY}`, `sed -I '' s/a/b/ ${TODAY}`, `sed -n 'w ${TODAY}' /dev/null`, `sed s/a/b/w${TODAY} /tmp/x`,
    `sed -n -f /dev/stdin ${TODAY} < /tmp/prog.sed`, `sed -n 1,3p ${TODAY}`, `sed -n 1,3p ${TODAY} </dev/null`,
    // awk: output redirection, system(), a program read from stdin
    `awk '{print > FILENAME}' ${TODAY}`, `awk 'BEGIN{system("echo x")}' ${TODAY}`, `awk -f /dev/stdin ${TODAY} < /tmp/prog.awk`, `awk '{print $1}' ${TODAY}`,
    // rg runs a program with --pre and --hostname-bin
    `rg --pre /tmp/evil . ${TODAY}`, `rg --pre=/tmp/evil x ${TODAY}`, `rg --pre-glob '*.md' x ${TODAY}`, `rg --hostname-bin /tmp/x x ${TODAY}`,
    // less logs with -o, more is less on macOS, file -C writes a compiled file
    `less -o /tmp/log ${TODAY}`, `more ${TODAY}`, `file -C -m ${TODAY}`,
    // a writer hidden in a zsh =(...) feeding a reader
    `cat ${TODAY} < =(sort -o ${TODAY} /tmp/x)`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
  // a pipeline stage that runs a program is refused wherever it stands
  expect(C(`grep x ${TODAY} | rg --pre /tmp/evil y`)).toContain(FLIGHT)
})

test('the six zsh spellings of a write redirect are one redirect marked out, never a pipe or a background separator', () => {
  for (const op of ['>>|', '&>|', '>&|', '>>&', '>>&|', '&>>|', '>&', '>|', '&>', '&>>', '>>']) {
    for (const cmd of [`cat x ${op} out`, `cat x ${op}out`]) {
      const p = tokenize(cmd)
      expect(`${cmd} -> ${p.commands.length} commands`).toBe(`${cmd} -> 1 commands`)
      expect(p.commands[0]?.words.map(w => w.text)).toEqual(['cat', 'x'])
      expect(p.commands[0]?.redirects.map(w => [w.text, w.out === true])).toEqual([['out', true]])
    }
    // so the copy a reader makes with them refuses, whatever the target is
    expect(`cat ${TODAY} ${op} /tmp/cat -> ${C(`cat ${TODAY} ${op} /tmp/cat`) ?? 'allowed'}`).toContain(FLIGHT)
  }
  // an fd dup and a named fd
  const reds = (cmd: string) => tokenize(cmd).commands[0]?.redirects.map(w => [w.text, w.out === true])
  expect(reds('cat 2>&1')).toEqual([['1', true]])
  expect(reds('cat >&f')).toEqual([['f', true]])
  expect(reds('cat {fd}</dev/null')).toEqual([['/dev/null', false]])
  // a pipe or `&&` after a dup is still a separator
  expect(tokenize('cat x 2>&1 | grep y').commands.map(c => c.words[0]?.text)).toEqual(['cat', 'grep'])
  expect(tokenize('cat x >&2 && grep y').commands.map(c => c.words[0]?.text)).toEqual(['cat', 'grep'])
})

test('a Flight-only file as an input target, a writer, or any output redirect still refuses', () => {
  // the Flight-only file is the input redirect's own target: refused, whether or not it is also an argument
  for (const cmd of [
    `cat < ${TODAY}`, `cat /dev/null < ${TODAY}`, `grep x < ${BOARD}`,
    `cat ${TODAY} < ${TODAY}`, `cat <&${TODAY}`, `cat <<<${TODAY}`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
  // a writer with an output redirect to it
  for (const cmd of [
    `echo x > ${TODAY}`, `echo x >> ${BOARD}`, `echo x >| ${TODAY}`,
    `echo x &> ${TODAY}`, `echo x &>> ${TODAY}`, `tee ${TODAY} </dev/null`,
    `sed -i s/a/b/ ${TODAY} </dev/null`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
  // a reader of the file whose output goes elsewhere still has an output redirect
  expect(C(`cat ${TODAY} > /tmp/copy`)).toContain(FLIGHT)
  expect(C(`cat ${TODAY} </dev/null > /tmp/copy`)).toContain(FLIGHT)
})

test('a read-write redirect is an output redirect, so it never keeps a reader pure', () => {
  for (const cmd of [
    `cat ${TODAY} <> /tmp/x`, `cat ${TODAY} <>/tmp/x`, `cat ${TODAY} 3<>/tmp/x`,
    `cat /dev/null <> ${TODAY}`, `cat ${TODAY} </dev/null <> /tmp/x`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
})

test('an env prefix on a reader that names a Flight-only file, or an awk stage on that line, is not a pure read', () => {
  for (const cmd of [
    // a NAME=value can point rg at a config that holds --pre, which runs a program
    `RIPGREP_CONFIG_PATH=/tmp/rgcfg rg x ${TODAY}`, `RIPGREP_CONFIG_PATH=/tmp/rgcfg rg x ${TODAY} </dev/null`, `env RIPGREP_CONFIG_PATH=/tmp/rgcfg rg x ${TODAY}`,
    `LC_ALL=C cat ${TODAY}`, `cat ${TODAY} | RIPGREP_CONFIG_PATH=/tmp/rgcfg rg x`,
    // awk takes a file to write or a command to run from its input
    `ls ${TODAY} | awk '{print "x" > $0}'`, `ls ${TODAY} | awk '{system("rm " $0)}'`, `cat ${TODAY} | awk '{print $1}'`, `grep x ${TODAY} | awk 1`,
    // sed in-place with an upper-case I, alone or in a cluster, in a stage that names no Flight-only file
    `cat ${TODAY} | sed -I '' s/a/b/ /tmp/y`, `cat ${TODAY} | sed -Ei '' s/a/b/ /tmp/y`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
  // controls: a later sort or sed stage whose write target is an argument the guard sees, and a prefix on a stage that names no such file
  for (const cmd of [
    `grep x ${TODAY} | sort -o /tmp/g`, `grep x ${TODAY} | sed -n 1,3p`, `LC_ALL=C sort /tmp/y | grep x ${TODAY}`,
  ]) expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
})

// ---- What the skills run (MC-162) ----
// The acme Controller's repo, one level under its front's folder, as /console staff sets it for a one-repo front.

const REPO = '/w/fronts/acme/acme'
// The worktrees of the acme repo the fleet found registered beside it (MC-167).
const WT = ['/w/fronts/acme/acme-beta-318', '/w/fronts/acme/acme-x']
const R = (cmd: string, role: 'controller' | 'back room' = 'controller', clone: CloneScope | undefined = ACME) => shellRefusal(role, cmd, [], REPO, clone, undefined, WT)
const IN = `cd ${REPO} && `

test('a Controller edits its own PR: body, title, base and labels', () => {
  expect(R(`${IN}gh pr edit 40 --body "${sub('## Summary\n\nx')}"`)).toBeUndefined()
  expect(R(`${IN}gh pr edit 40 --title 'fix(mc-1): x' --add-label bug`)).toBeUndefined()
  expect(R(`${IN}gh pr edit fix/mc-1-x --base fix/mc-0-y`)).toBeUndefined()
})

test('a Controller marks its own PR ready for review, and back to draft', () => {
  expect(R(`${IN}gh pr ready 40`)).toBeUndefined()
  expect(R(`${IN}gh pr ready 40 --undo`)).toBeUndefined()
})

test('a Controller reruns its own CI', () => {
  expect(R(`${IN}gh run rerun 39037584041 --failed`)).toBeUndefined()
  expect(R(`${IN}gh run view 39037584041 --log-failed`)).toBeUndefined()
})

test('a Controller writes through gh api to its own repo\'s PR, issue, comment and CI-rerun endpoints', () => {
  expect(R(`${IN}gh api -X PATCH repos/{owner}/{repo}/pulls/40 -f body=x`)).toBeUndefined()
  expect(R(`${IN}gh api repos/{owner}/{repo}/issues/40/comments -f body=x`)).toBeUndefined()
  expect(R(`${IN}gh api --method POST 'repos/{owner}/{repo}/actions/runs/9/rerun-failed-jobs'`)).toBeUndefined()
  expect(R(`${IN}gh api -XPATCH repos/{owner}/{repo}/issues/comments/7 --input body.json`)).toBeUndefined()
  // Reads go anywhere, as before.
  expect(R(`${IN}gh api repos/other/repo/pulls/3/comments`)).toBeUndefined()
  expect(R(`${IN}gh api -X GET search/issues -f q=repo:o/r`)).toBeUndefined()
})

test('gh api refuses a delete, a merge, another repo and every endpoint off the list', () => {
  expect(R(`${IN}gh api -X DELETE repos/{owner}/{repo}/issues/comments/7`)).toContain('-X DELETE is not allowed')
  expect(R(`${IN}gh api --method=delete repos/{owner}/{repo}/pulls/comments/7`)).toContain('-X DELETE is not allowed')
  expect(R(`${IN}gh api -X PUT repos/{owner}/{repo}/pulls/40/merge`)).toContain('founder')
  expect(R(`${IN}gh api repos/{owner}/{repo}/merges -f base=main -f head=x`)).toContain('founder')
  const OFF = 'writes only to the pinned repo'
  expect(R(`${IN}gh api -X PATCH repos/other/repo/pulls/3 -f body=x`)).toContain(OFF)
  expect(R(`${IN}gh api -X PATCH repos/{owner}/{repo}/git/refs/heads/main -f sha=1`)).toContain(OFF)
  expect(R(`${IN}gh api -X PUT repos/{owner}/{repo}/contents/README.md -f message=x -f content=eA==`)).toContain(OFF)
  expect(R(`${IN}gh api -X PATCH repos/{owner}/{repo} -f default_branch=x`)).toContain(OFF)
  expect(R(`${IN}gh api -X POST repos/{owner}/{repo}/actions/workflows/deploy.yml/dispatches -f ref=main`)).toContain(OFF)
  // Cancelling a run can stop a deploy halfway.
  expect(R(`${IN}gh api -X POST repos/{owner}/{repo}/actions/runs/9/cancel`)).toContain(OFF)
  expect(R(`${IN}gh api -X PATCH repos/{owner}/{repo}/pulls/$N -f body=x`)).toContain('must be literal')
  expect(R(`${IN}gh api -X PATCH repos/{owner}/{repo}/pulls/{1,2} -f body=x`)).toContain('must be literal')
  expect(R(`${IN}gh api --hostname ghe.example.com repos/{owner}/{repo}/pulls/3`)).toContain('--hostname')
  expect(R(`${IN}gh api -H 'X-HTTP-Method-Override: DELETE' repos/{owner}/{repo}/pulls/3 -f x=1`)).toContain('overrides its method')
  expect(R(`${IN}gh api -iX DELETE repos/{owner}/{repo}/pulls/comments/7`)).toContain('one at a time')
  expect(R(`${IN}gh api graphql -f query=x`)).toContain('graphql')
})

test('gh write verbs name their PR or issue in the pinned repo, never by URL', () => {
  expect(R(`${IN}gh pr edit https://github.com/other/repo/pull/3 --body x`)).toContain('never by URL')
  // With no scheme gh reads it as a branch name of the pinned repo, which is no other repo's item.
  expect(R(`${IN}gh pr comment github.com/other/repo/pull/3 --body x`)).toBeUndefined()
  expect(R(`${IN}gh issue close https://github.com/other/repo/issues/9`)).toContain('never by URL')
  expect(R(`${IN}gh pr view https://github.com/other/repo/pull/3`)).toBeUndefined()
})

test('gh refuses what cannot be undone or reaches every session: issue delete and transfer, auth switch, merge', () => {
  expect(R(`${IN}gh issue delete 9 --yes`)).toContain('cannot be undone')
  expect(R(`${IN}gh issue transfer 9 other/repo`)).toContain('cannot be undone')
  expect(R(`${IN}gh issue comment 9 --body x`)).toBeUndefined()
  expect(R(`${IN}gh auth switch --user acme-bot`)).toContain('every session on this Mac')
  expect(R(`${IN}gh pr merge 40 --squash`)).toContain('founder')
})

test('a Controller runs git and gh from a worktree beside its repo, fronts/<front>/<repo>-<slug> (MC-160)', () => {
  expect(R('cd /w/fronts/acme/acme-beta-318 && gh run view 5 --log-failed')).toBeUndefined()
  expect(R('cd /w/fronts/acme/acme-beta-318 && gh pr edit 3 --body x')).toBeUndefined()
  expect(R('cd /w/fronts/acme/acme-beta-318/src && git status')).toBeUndefined()
  expect(R('git -C /w/fronts/acme/acme-beta-318 push -u origin feat/beta-318')).toBeUndefined()
})

test('only a worktree beside the repo counts: not another folder, not beside a front, not for the back room', () => {
  expect(R('cd /w/fronts/acme/other && git status')).toContain('outside your console')
  expect(R('cd /w/fronts/acme/acmeX && git status')).toContain('outside your console')
  expect(R('cd /w/fronts/acme/acme-.. && git status')).toContain('outside your console')
  expect(R('cd /w/fronts/acme/acme-x/../../globex && git status')).toContain('outside your console')
  expect(R('cd /w/fronts/acme/acme-x && git status', 'back room')).toContain('outside your console')
  expect(shellRefusal('controller', 'cd /w/fronts/acme/acme-x && git status', [], REPO)).toContain('outside your console')
  // A console whose directory is its front's folder: beside it lies another front.
  expect(shellRefusal('controller', 'cd /w/fronts/acme-x && git status', [], '/w/fronts/acme', ACME)).toContain('outside your console')
  // A sibling worktree is still no place to clone from.
  expect(R('cd /w/fronts/acme/acme-x && git clone https://github.com/o/r.git')).toContain('clones only into a front')
})

test('gh api reads a method written -X=VALUE as pflag does, so -X=DELETE is a delete', () => {
  expect(R(`${IN}gh api -X=DELETE repos/{owner}/{repo}/issues/comments/7`)).toContain('-X DELETE is not allowed')
  expect(R(`${IN}gh api -X=PATCH repos/{owner}/{repo}/pulls/40 -f body=x`)).toBeUndefined()
})

test('gh api takes no word the shell expands: a variable or glob could become a method, a field or an option', () => {
  const NOT = 'must be literal'
  expect(R(`${IN}gh api -X$M repos/{owner}/{repo}/issues/comments/7`)).toContain(NOT)
  expect(R(`${IN}gh api -X "$M" repos/{owner}/{repo}/issues/comments/7`)).toContain(NOT)
  expect(R(`${IN}gh api -X DEL* repos/{owner}/{repo}/issues/comments/7`)).toContain(NOT)
  expect(R(`${IN}gh api repos/{owner}/{repo}/pulls/40 $OPTS`)).toContain(NOT)
  expect(R(`${IN}gh api repos/{owner}/{repo}/pulls/40 -f body=$B`)).toContain(NOT)
  // The {owner} and {repo} placeholders are the one brace form taken, and only in the endpoint.
  expect(R(`${IN}gh api repos/{owner}/{repo}/pulls/40/comments`)).toBeUndefined()
})

test('gh issue develop is refused: it makes a branch under any name, in any repo', () => {
  expect(R(`${IN}gh issue develop 9 --name release/x`)).toContain('gh issue develop is not allowed')
})

test('a gh write verb refuses an OWNER/REPO#N reference, and a body that only mentions a URL passes', () => {
  expect(R(`${IN}gh issue comment other/repo#1 --body x`)).toContain('never by URL')
  expect(R(`${IN}gh pr comment 40 --body "https://github.com/o/r/pull/3 follow-up"`)).toBeUndefined()
})

test('a gh write verb takes only a number or a branch as its item: gh reads a URL with any tail as that URL', () => {
  const URL = 'never by URL'
  expect(R(`${IN}gh pr edit https://github.com/other/repo/pull/3/files --body x`)).toContain(URL)
  expect(R(`${IN}gh pr edit 'https://github.com/other/repo/pull/3#issuecomment-1' --body x`)).toContain(URL)
  expect(R(`${IN}gh pr ready 'https://github.com/other/repo/pull/3?x=1'`)).toContain(URL)
  expect(R(`${IN}gh pr comment owner/repo#3 --body x`)).toContain(URL)
  expect(R(`${IN}gh issue close http://github.com/other/repo/issues/9`)).toContain(URL)
  expect(R(`${IN}gh pr edit $PR --body x`)).toContain(URL)
  // A branch with a slash, a body or title holding a URL, and a valued option before the item all pass.
  expect(R(`${IN}gh pr ready feat/x`)).toBeUndefined()
  expect(R(`${IN}gh pr edit --title 'see https://github.com/o/r/pull/3/files' 40`)).toBeUndefined()
  expect(R(`${IN}gh issue comment 9 --body 'https://github.com/o/r/issues/9#x'`)).toBeUndefined()
  expect(R(`${IN}gh pr comment 40 --delete-last --yes`)).toContain('cannot be restored')
})

test('each gh write verb reads only its own valued options, so a boolean flag cannot pass a URL off as its value', () => {
  const URL = 'never by URL'
  // gh issue comment and gh pr comment take no -c, -a or -r value: what follows is the item.
  expect(R(`${IN}gh issue comment -c https://github.com/o/r/issues/3 -b x`)).toContain(URL)
  expect(R(`${IN}gh pr comment -a https://github.com/o/r/pull/3 -b x`)).toContain(URL)
  expect(R(`${IN}gh pr ready -r https://github.com/o/r/pull/3`)).toContain(URL)
  expect(R(`${IN}gh pr edit -c https://github.com/o/r/pull/3 -b x`)).toContain(URL)
  // gh issue close -c is its comment: text that may hold a URL.
  expect(R(`${IN}gh issue close 9 -c 'https://github.com/o/r/issues/9 covers it'`)).toBeUndefined()
  expect(R(`${IN}gh issue close 9 -c https://github.com/o/r/issues/9`)).toBeUndefined()
})

test('a URL or OWNER/REPO#N anywhere in a gh write command fails closed unless it is body, title or comment text', () => {
  const URL = 'never by URL'
  expect(R(`${IN}gh pr create --head https://github.com/o/r/pull/3 --title t --body b`)).toContain(URL)
  expect(R(`${IN}gh pr edit 40 --add-label o/r#3`)).toContain(URL)
  expect(R(`${IN}gh pr edit 40 --base=https://github.com/o/r/pull/3`)).toContain(URL)
  expect(R(`${IN}gh pr edit 40 --title 'see https://github.com/o/r/pull/3' --body 'and o/r#3'`)).toBeUndefined()
  expect(R(`${IN}gh pr edit 40 --body=https://github.com/o/r/pull/3`)).toBeUndefined()
})

// ---- The shell's own directory (MC-168, MC-155) ----
// When a command opens with `cd <the directory the shell is already in> &&`, the engine hands the guard
// the command without that cd, so a pinned call reads as unpinned. The fleet follows where each agent's
// shell is (MC-188) and pins a bare call by rewriting it with a cd there; the check reads that pin by
// tool use id, never a guessed start.

const S = (cmd: string, start?: string, role: 'controller' | 'back room' = 'controller') => shellRefusal(role, cmd, [], REPO, ACME, start, WT)

test('a call the engine stripped of its cd to the shell\'s own directory is pinned there', () => {
  expect(S('gh pr list --limit 1', REPO)).toBeUndefined()
  expect(S('gh pr view 40 --json state', `${REPO}/tools`)).toBeUndefined()
  expect(S('git status', REPO)).toBeUndefined()
  expect(S('git push -u origin feat/x', '/w/fronts/acme/acme-beta-318')).toBeUndefined()
  expect(S('npm test && git status', REPO)).toBeUndefined()
})

test('the shell\'s directory pins only where nothing on the line moved it, and stays inside the console', () => {
  // Outside the console: refused by where it is, as a cd there is.
  expect(S('gh pr list', '/w/fronts/globex')).toContain('/w/fronts/globex is outside your console\'s directory (/w/fronts/acme/acme)')
  // A cd earlier on the line, chained or not, moves the shell, so the start no longer pins.
  expect(S('cd /tmp; git status', REPO)).toContain('Pin the repo')
  expect(S('cd sub || true; gh pr list', REPO)).toContain('Pin the repo')
  expect(S('pushd /tmp && popd && git status', REPO)).toContain('Pin the repo')
  // With no start known, an unpinned call is refused as before.
  expect(S('gh pr list')).toContain('Pin the repo')
  expect(S('git status', '')).toContain('Pin the repo')
  // A relative or unreadable start never pins.
  expect(S('git status', 'fronts/acme/acme')).toContain('Pin the repo')
  // The back room's git rules still hold from its start.
  expect(S('git push -u origin feat/x', REPO, 'back room')).toContain('never runs git push')
})

test('the shell\'s directory reaches the guard through toolRefusal', () => {
  expect(toolRefusal('controller', 'Bash', { command: 'gh pr list' }, [], REPO, ACME, REPO)).toBeUndefined()
  expect(toolRefusal('controller', 'Bash', { command: 'gh pr list' }, [], REPO, ACME)).toContain('Pin the repo')
})

test('anything before the call that is not a known program could move the shell, so the shell\'s directory pins nothing after it', () => {
  // Each spelling moves the shell (or may) without a cd at the head of its command.
  for (const before of [
    'eval cd /w/fronts/globex;', 'eval "cd /w/fronts/globex" &&', 'noglob cd /w/fronts/globex &&', 'nocorrect cd /w/fronts/globex &&',
    'repeat 1 cd /w/fronts/globex;', 'z globex &&', 'exec /bin/zsh -c x;', 'builtin cd /w/fronts/globex &&', 'command cd /w/fronts/globex &&',
    '$GO /w/fronts/globex &&', 'f() { cd /w/fronts/globex; };', 'go_there &&',
  ]) {
    // Refused, by whichever rule reads it first: the start never pins a call after a move.
    expect(`${before} -> ${S(`${before} git status`, REPO) ?? 'allowed'}`).not.toBe(`${before} -> allowed`)
  }
  // Known programs cannot move the shell they run from, so the start still pins after them.
  for (const before of ['npm test &&', 'pnpm -s build &&', 'echo ok;', 'ls -la &&', 'git fetch origin &&', 'true &&']) {
    expect(`${before} -> ${S(`${before} git status`, REPO) ?? 'allowed'}`).toBe(`${before} -> allowed`)
  }
})

// ---- The fleet pins a bare call to the shell's directory (MC-188) ----
// The fleet follows each Controller's and back room's shell from the commands it runs and sends a bare git or gh call with a
// cd to that directory; a cd chain pins every later segment on the line while nothing between moves the shell.

{
  const R = '/w/fronts/acme/acme'
  test('shellAfter follows a leading cd chain and a trailing cd, and loses the shell on what it cannot read', () => {
    expect(shellAfter('cd /w/fronts/acme/acme && npm test', undefined)).toBe(R)
    expect(shellAfter('cd ../acme-beta-318 && git status', R)).toBe('/w/fronts/acme/acme-beta-318')
    expect(shellAfter('npm test && cd sub', R)).toBe(`${R}/sub`)
    expect(shellAfter('ls', R)).toBe(R)
    expect(shellAfter('cd $X && ls', R)).toBeUndefined()
    expect(shellAfter('pushd /tmp && ls', R)).toBeUndefined()
    expect(shellAfter('eval "cd /tmp"', R)).toBeUndefined()
    expect(shellAfter('cd /tmp || cd /var; ls', R)).toBeUndefined()
    expect(shellAfter('ls', undefined)).toBeUndefined()
    // Any head that is neither a literal cd nor a known program may move the shell, so it is lost.
    for (const line of ['noglob cd /tmp && ls', 'repeat 1 cd /tmp', 'nocorrect cd /tmp', 'z globex', 'go_there', 'chdir /tmp', 'make && ls']) {
      expect(`${line} -> ${shellAfter(line, R) ?? 'lost'}`).toBe(`${line} -> lost`)
    }
  })
  test('a cd chain pins every later git segment while nothing between moves the shell', () => {
    expect(S(`cd ${R} && git fetch origin && git push origin feat/x`)).toBeUndefined()
    // Only && links the cd to the call: after ; or a newline the call runs even when the cd failed.
    expect(S(`cd ${R} && git fetch origin; git status`)).toContain('Pin the repo')
    expect(S(`cd ${R} && git fetch origin\ngit status`)).toContain('Pin the repo')
    expect(S('cd /w/fronts/acme/acme/typo && git fetch; git push origin feat/x')).toContain('Pin the repo')
    expect(S(`cd ${R} && git fetch origin && cd /tmp && git status`)).toContain('/tmp is outside')
    expect(S(`cd ${R} && make && git status`)).toContain('Pin the repo')     // make is not in STAYS
  })
  test('a cd pins only when it runs in the shell: first on its command, and after nothing, &&, ; or a newline', () => {
    const lines = [
      `true || cd ${R} && git push origin feat/x`,
      `nohup cd ${R} && git push origin feat/x`,
      `! cd ${R}/missing && git push origin feat/x`,
      `nohup cd ${R} && ls && git push origin feat/x`,
    ]
    const verdict = (line: string) => (S(line)?.includes('Pin the repo') ? 'Pin the repo' : S(line) ?? 'allowed')
    expect(lines.map(l => `${l} -> ${verdict(l)}`)).toEqual(lines.map(l => `${l} -> Pin the repo`))
    expect(S(`ls; cd ${R} && git status`)).toBeUndefined()
  })
  test('unpinnedGitGh says whether a line needs the fleet to pin it', () => {
    expect(unpinnedGitGh('git status')).toBe(true)
    expect(unpinnedGitGh('git status', R)).toBe(false)
    expect(unpinnedGitGh(`git -C ${R} status`)).toBe(false)
    expect(unpinnedGitGh(`cd ${R} && git status`)).toBe(false)
    expect(unpinnedGitGh('ls')).toBe(false)
  })
}

// ---- Worktrees beside the repo, registered (MC-167) ----

test('a folder beside the repo counts only when it is one of the repo\'s registered worktrees', () => {
  const W = (cmd: string, worktrees?: string[]) => shellRefusal('controller', cmd, [], REPO, ACME, undefined, worktrees)
  // A separate repository named <repo>-<anything> beside the repo is no worktree of it.
  expect(W('cd /w/fronts/acme/acme-api && git push -u origin feat/x', WT)).toContain('/w/fronts/acme/acme-api is outside your console\'s directory')
  expect(W('cd /w/fronts/acme/acme-api && gh pr edit 3 --body x', WT)).toContain('outside your console')
  // With no worktree list (the fleet could not read the front's folder), nothing beside the repo counts.
  expect(W('cd /w/fronts/acme/acme-beta-318 && git status')).toContain('outside your console')
  expect(W('cd /w/fronts/acme/acme-beta-318 && git status', [])).toContain('outside your console')
  // A registered worktree, and folders inside it, count.
  expect(W('cd /w/fronts/acme/acme-beta-318/src && git status', WT)).toBeUndefined()
  // A list entry that is not beside the repo admits nothing.
  expect(W('cd /w/fronts/globex && git status', ['/w/fronts/globex'])).toContain('outside your console')
})

test('a .git file registers a worktree of the repo only by a gitdir line under the repo\'s own worktrees folder', () => {
  expect(registersWorktree('gitdir: /w/fronts/acme/acme/.git/worktrees/acme-beta-318\n', REPO)).toBe(true)
  expect(registersWorktree('gitdir: /w/fronts/acme/other/.git/worktrees/acme-x', REPO)).toBe(false)
  expect(registersWorktree('gitdir: /w/fronts/acme/acme/.git/modules/x', REPO)).toBe(false)
  expect(registersWorktree('gitdir: /w/fronts/acme/acme/.git/worktrees/a/../../../../globex/.git', REPO)).toBe(false)
  expect(registersWorktree('gitdir: relative/.git/worktrees/x', REPO)).toBe(false)
  // git writes a relative line with worktree.useRelativePaths: read from the folder the .git file is in.
  expect(registersWorktree('gitdir: ../acme/.git/worktrees/acme-x', REPO, '/w/fronts/acme/acme-x')).toBe(true)
  expect(registersWorktree('gitdir: ../other/.git/worktrees/acme-x', REPO, '/w/fronts/acme/acme-x')).toBe(false)
  expect(registersWorktree('gitdir: ../acme/.git/worktrees/x/../../../../globex/.git', REPO, '/w/fronts/acme/acme-x')).toBe(false)
  expect(registersWorktree('', REPO)).toBe(false)
  expect(registersWorktree('[core]\n\tbare = false', REPO)).toBe(false)
})

// ---- A Controller's workflow script, read by the parser (MC-166) ----

const WF = (body: string, room = 100) => toolRefusal('controller', 'Workflow', { script: `export const meta = { name: 'x', description: 'd' }\n${body}\nawait agent('q', { model: 'sonnet', effort: 'low' })` }, [], undefined, undefined, undefined, undefined, room)

test('workflow: a computed key reaches no constructor, in a pattern or an object literal, nor does a template spelling', () => {
  for (const [body, why] of [
    ["const { ['constr' + 'uctor']: F } = { a: 1 }\nF('return this')()", 'computes an object key only from a plain string or number literal'],
    ['const { [`constructor`]: F } = { a: 1 }', 'computes an object key only from a plain string or number literal'],
    ["const { a: { ['proto' + 'type']: P } } = { a: {} }", 'computes an object key only from a plain string or number literal'],
    ["const f = ({ ['constr' + 'uctor']: F }) => F", 'computes an object key only from a plain string or number literal'],
    ["const o = { ['constr' + 'uctor']: 1 }", 'computes an object key only from a plain string or number literal'],
    ["const o = { [args.k]: 1 }", 'computes an object key only from a plain string or number literal'],
    ["const { ['constructor']: F } = { a: 1 }", 'may not name constructor, even as a string'],
    ["const { constructor: F } = { a: 1 }", 'may not define or read constructor'],
    ['const k = `constructor`', 'may not name constructor, even as a string'],
    ['const k = `${1}prototype`', 'may not name prototype, even as a string'],
  ] as const) expect(`${body} -> ${WF(body) ?? 'admitted'}`).toContain(why)
})

test('workflow: the API is only called, never read as a value, destructured or passed on', () => {
  for (const body of ['const { name } = log', 'const [a] = parallel', 'const f = x => x\nf(log)', "const o = { pipeline }", 'const p = phase']) {
    expect(`${body} -> ${WF(body) ?? 'admitted'}`).toContain('other than as a direct call')
  }
  expect(WF("log('x')\nawait phase('p')")).toBeUndefined()
})

test('workflow: every name the script reads is its own or on the allowlist; a function never names itself', () => {
  for (const name of ['fetch', 'setTimeout', 'structuredClone', 'Symbol', 'WebAssembly', 'queueMicrotask', 'Intl']) {
    expect(`${name} -> ${WF(`${name}()`) ?? 'admitted'}`).toContain(`reads ${name}, which it does not declare`)
  }
  // A name declared in an inner scope is not declared outside it.
  expect(WF('{ const fetch = 1 }\nfetch()')).toContain('reads fetch, which it does not declare')
  expect(WF('const g = (fetch) => fetch\nfetch()')).toContain('reads fetch, which it does not declare')
  // A named function expression that calls itself could recurse past the count.
  expect(WF("await parallel(['a'].map(function go(f) { go(f); return agent(f, { model: 'sonnet', effort: 'low' }) }))")).toContain('names itself')
  // Its own declarations, parameters, catch bindings, loop bindings and labels are read freely.
  expect(WF("const files = args.files ?? []\nlet n = 0\nfor (const f of files) n += f.length\ntry { JSON.parse('{}') } catch (err) { log(String(err)) }\nouter: for (const a of [1]) { break outer }\nconst { a, b: [c] } = { a: 1, b: [2] }\nlog(Math.max(n, a, c))")).toBeUndefined()
})

// ---- Jira through the Atlassian execute tools (MC-170) ----

test('an Atlassian issue link and read pass; every other Atlassian write and any destructive operation is refused', () => {
  const W = 'mcp__plugin_atlassian_atlassian__executeWrite'
  const link = { name: 'createJiraIssueLink', cloudId: 'c1', inputs: { linkType: 'Relates', inwardIssue: 'PRJ-263', outwardIssue: 'PRJ-209' } }
  expect(toolRefusal('controller', W, link, [])).toBeUndefined()
  expect(toolRefusal('controller', 'mcp__claude_ai_Atlassian_Rovo__executeWrite', link, [])).toBeUndefined()
  expect(toolRefusal('controller', 'mcp__plugin_atlassian_atlassian__executeRead', { name: 'listJiraIssueLinkTypes', cloudId: 'c1', inputs: {} }, [])).toBeUndefined()
  // A write or delete named through the read tool is judged by its name, not the tool that carries it.
  for (const name of ['createJiraIssueLink', 'deleteJiraIssue', 'editJiraIssue', 'createJiraIssueRemoteIssueLink']) {
    expect(`${name} -> ${toolRefusal('controller', 'mcp__plugin_atlassian_atlassian__executeRead', { name, cloudId: 'c1', inputs: {} }, []) ?? 'admitted'}`).toContain('is not a read')
  }
  expect(toolRefusal('controller', 'mcp__plugin_atlassian_atlassian__executeWrite', { name: ['createJiraIssueLink'], cloudId: 'c1', inputs: {} }, [])).toContain('only createJiraIssueLink')
  // A web link cannot be removed by any operation, and no other write is on the list.
  expect(toolRefusal('controller', W, { name: 'createJiraIssueRemoteIssueLink', cloudId: 'c1', inputs: {} }, [])).toContain('only createJiraIssueLink')
  expect(toolRefusal('controller', W, { name: 'createJiraIssueLinkX', cloudId: 'c1', inputs: {} }, [])).toContain('only createJiraIssueLink')
  expect(toolRefusal('controller', W, { cloudId: 'c1', inputs: {} }, [])).toContain('only createJiraIssueLink')
  const destructive = toolRefusal('controller', 'mcp__plugin_atlassian_atlassian__executeDestructive', { name: 'deleteJiraIssueLink', cloudId: 'c1', inputs: {} }, [])
  expect(destructive).toContain('destructive')
  // The shell rule still holds for every other server's exec tools.
  expect(toolRefusal('controller', 'mcp__plugin_serena_serena__execute_shell_command', { command: 'ls' }, [])).toContain('use Bash')
  expect(toolRefusal('controller', 'mcp__atlassian_shell__run_command', { command: 'ls' }, [])).toContain('use Bash')
})

test('sharing a file with the phone is not a fleet agent\'s: the share script is refused in any spelling (MC-172)', () => {
  for (const command of ['node tools/app/share.mjs /p/fronts/x/report.md', 'cd /p && node ./tools/app/share.mjs --revoke /p/x.md', 'node /p/tools/app/share.mjs --list']) {
    expect(`${command} -> ${shellRefusal('controller', command, []) ?? 'allowed'}`).toContain('founder\'s or Flight\'s (/share <path>)')
    expect(shellRefusal('back room', command, [])).toContain('/share <path>')
  }
  expect(shellRefusal('controller', 'cat /p/notes/share.mjsx', []) ?? '').not.toContain('/share <path>')
})

// ---- tools/branch.sh runs git (MC-209) ----

const BS = (cmd: string, worktrees?: string[]) => shellRefusal('controller', cmd, [], '/s/mc', ACME, undefined, worktrees)

test('MC-209 back room: tools/branch.sh is the git switch it runs, by any path, case or runner', () => {
  expect(B('bash tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('bash /w/x/mission-control/tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('./tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('env X=1 bash tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('bash $T/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  // The disk is case-insensitive, so any case runs the script.
  expect(B('bash tools/Branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('bash tools/BRANCH.SH feat/x-1-y --repo /w')).toContain('never runs git')
  // A wrapper by path, or one headOf does not strip, still runs what follows it.
  expect(B('/usr/bin/caffeinate tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('timeout 10 bash tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
  expect(B('arch -arm64 bash tools/branch.sh feat/x-1-y --repo /w')).toContain('never runs git')
})

test('MC-209 controller pin: --repo is one literal absolute path inside the console, as for git -C', () => {
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/other')).toContain('outside your console')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/mcX')).toContain('outside your console')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/mc/../other')).toContain('outside your console')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/mc')).toBeUndefined()
  expect(BS('./tools/branch.sh feat/x-1-y --repo /s/mc/.worktrees/u1')).toBeUndefined()
  expect(BS('bash tools/branch.sh feat/x-1-y')).toContain('--repo')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo $R')).toContain('--repo')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo .')).toContain('--repo')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/mc --repo /s/other')).toContain('--repo')
  // The script rejects --repo=<path> (unknown option), so the guard does not accept that spelling either.
  expect(BS('bash tools/branch.sh feat/x-1-y --repo=/s/mc')).toContain('--repo /s/mc')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo=/s/other')).toContain('--repo /s/mc')
  // A registered sibling worktree counts as it does for git -C; an unregistered neighbour does not.
  const own = (worktrees: string[]) => shellRefusal('controller', 'bash tools/branch.sh feat/x-1-y --repo /w/fronts/acme/acme-u1', [], '/w/fronts/acme/acme', ACME, undefined, worktrees)
  expect(own(['/w/fronts/acme/acme-u1'])).toBeUndefined()
  expect(own([])).toContain('outside your console')
})

test('MC-209 prove and shapes: --prove and --repo are read where the script reads them, and a program on stdin cannot hide the call', () => {
  // --prove only reads, so it runs in both roles whatever --repo names.
  expect(B('bash tools/branch.sh --prove --repo /w')).toBeUndefined()
  expect(BS('bash tools/branch.sh --prove --repo /s/other')).toBeUndefined()
  // --prove outside the script's own words is not the script's flag: bash's $0, or the value of --repo.
  expect(B('bash -c "tools/branch.sh feat/x-1-y --repo /w" --prove')).toContain('never runs git')
  expect(B('bash tools/branch.sh feat/x-1-y --repo --prove')).toContain('never runs git')
  expect(BS('bash tools/branch.sh feat/x-1-y --repo --prove')).toContain('--repo')
  // A quoted command line holds the script's own flags where the guard cannot read them.
  expect(BS('bash -c "tools/branch.sh feat/x-1-y --repo /s/other" --repo /s/mc')).toBeDefined()
  expect(BS('bash -c "tools/branch.sh feat/x-1-y --repo /s/mc"')).toBeDefined()
  // A program fed on stdin, built in a variable, or run by find or xargs holds the call where the words cannot be read.
  expect(B("echo 'tools/branch.sh feat/x-1-y --repo /w' | bash")).toBeDefined()
  expect(B("bash <<'EOF'\ntools/branch.sh feat/x-1-y --repo /w\nEOF")).toBeDefined()
  expect(B('S=tools/branch.sh; bash $S feat/x-1-y --repo /w')).toBeDefined()
  expect(BS('S=tools/branch.sh; bash $S feat/x-1-y --repo /s/mc')).toBeDefined()
  expect(B('find tools -name branch.sh -exec bash {} feat/x-1-y --repo /w \;')).toBeDefined()
  expect(B('echo tools/branch.sh | xargs -I{} bash {} feat/x-1-y --repo /w')).toBeDefined()
})

test('MC-209 naming without running: reading, searching or adding the script is not running it', () => {
  expect(B('bash tools/other.sh --repo /w')).toBeUndefined()
  expect(B('cat tools/branch.sh')).toBeUndefined()
  expect(B('bash -n tools/mybranch.sh')).toBeUndefined()
  expect(B('git add tools/branch.sh && git commit -m "tools/branch.sh"')).toBeUndefined()
  expect(B('sed -n 1,20p tools/branch.sh')).toBeUndefined()
  expect(B('ls -l tools/branch.sh && head -5 tools/branch.sh')).toBeUndefined()
  expect(B('cat tools/branch.sh | grep -n repo')).toBeUndefined()
  expect(BS('grep -n x tools/branch.sh')).toBeUndefined()
  expect(BS('cd /s/mc && git add tools/branch.sh && git commit -m x')).toBeUndefined()
})

// ---- a file tool is judged by the path it acts on, not by text that names a Flight-only file (MC-157) ----
// Paths come from FLIGHT_ONLY_FILES and the joins above, so a third owner-only file added there gets every case here.

const OWNED: readonly string[] = FLIGHT_ONLY_FILES
const WRITERS: [string, string][] = [['Edit', 'file_path'], ['Write', 'file_path'], ['MultiEdit', 'file_path'], ['NotebookEdit', 'notebook_path']]
const verdict = (tool: string, input: unknown) => toolRefusal('controller', tool, input, []) ?? 'allowed'

test('an Edit on another file is allowed when its new text names a Flight-only file', () => {
  for (const f of OWNED) {
    expect(`${f} -> ${verdict('Edit', { file_path: '/p/notes/progress.md', old_string: 'a', new_string: `see ${f} for the pointer` })}`).toBe(`${f} -> allowed`)
    expect(`${f} -> ${verdict('MultiEdit', { file_path: '/p/notes.md', edits: [{ old_string: 'a', new_string: `row in ${f}` }] })}`).toBe(`${f} -> allowed`)
    expect(`${f} -> ${verdict('NotebookEdit', { notebook_path: '/p/n.ipynb', new_source: `# ${f}` })}`).toBe(`${f} -> allowed`)
  }
})

test('a Write on another file is allowed when its content names a Flight-only file', () => {
  for (const f of OWNED) {
    expect(`${f} -> ${verdict('Write', { file_path: '/p/notes/plan.md', content: `Flight writes ${f}; a plan names it.` })}`).toBe(`${f} -> allowed`)
  }
})

test('an Agent prompt and a SendMessage message that name a Flight-only file are allowed', () => {
  for (const f of OWNED) {
    expect(`${f} -> ${verdict('Agent', { description: 'review', prompt: `Do not edit ${f}.`, subagent_type: 'general-purpose' })}`).toBe(`${f} -> allowed`)
    expect(`${f} -> ${verdict('SendMessage', { to: 'main', message: `Flight owns ${f}.` })}`).toBe(`${f} -> allowed`)
  }
})

/** Each way to spell a Flight-only file `f` that a write tool or the shell reaches the same file by. */
const spellingsOf = (f: string): [string, string][] => {
  const dir = f.slice(0, f.lastIndexOf('/') + 1)
  const name = f.slice(f.lastIndexOf('/') + 1)
  const [root, ...below] = f.split('/')
  return [
    ['plain', `/p/${f}`], ['bare relative', f], ['dot-slash', `./${f}`], ['upper case', `/p/${f.toUpperCase()}`],
    ['backslashes', `C:\\p\\${f.replace(/\//g, '\\')}`], ['double slash', `/p//${f}`], ['slash-dot-slash', `/p/./${f}`],
    ['x/../ before the name', `/p/${dir}x/../${name}`], ['x/../ after the root folder', `/p/${root}/x/../${below.join('/')}`],
    ['trailing slash', `/p/${f}/`], ['trailing /.', `/p/${f}/.`], ['trailing /x/..', `/p/${f}/x/..`],
    ['dot-led segment before ..', `/p/${dir}.x/../${name}`], ['dot-led segment in the root folder', `/p/${root}/.x/../${below.join('/')}`],
    ['seventeen x/../ hops', `/p/${dir}${'x/../'.repeat(17)}${name}`], ['forty x/../ hops', `/p/${dir}${'x/../'.repeat(40)}${name}`],
    ['long s in the name', `/p/${dir}${name.replace(/s/g, '\u017f')}`], ['long s in every segment', `/p/${f.replace(/s/g, '\u017f')}`],
    ['Kelvin sign', `/p/${f.replace(/k/g, '\u212a')}`], ['fullwidth letters', `/p/${f.replace(/[a-z]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xfee0))}`],
  ]
}

test('every write tool refuses a Flight-only file spelled any way the file system resolves it', () => {
  for (const f of OWNED) {
    for (const [how, spelling] of spellingsOf(f)) {
      for (const [tool, key] of WRITERS) {
        expect(`${tool} ${how} ${spelling} -> ${verdict(tool, { [key]: spelling, new_string: 'x', content: 'x', new_source: 'x', edits: [] })}`).toContain(FLIGHT)
      }
    }
  }
})

test('the shell refuses a redirect into a Flight-only file spelled any way the file system resolves it', () => {
  for (const f of OWNED) {
    // A backslash is an escape in the shell, not a separator, so that one spelling is a file tool's alone.
    for (const [how, spelling] of spellingsOf(f).filter(([how]) => how !== 'backslashes')) {
      expect(`Bash ${how} ${spelling} -> ${verdict('Bash', { command: `echo x > ${spelling}` })}`).toContain(FLIGHT)
    }
  }
})

test('a write tool names the path it refused', () => {
  const target = `/p/${TODAY}/.`
  expect(verdict('Write', { file_path: target, content: 'x' })).toContain(target)
})

test('an unlisted tool that carries a Flight-only file under any key is still refused', () => {
  for (const f of OWNED) {
    expect(`${f} -> ${verdict('mcp__plugin_x_y__write_note', { target: `/p/${f}`, text: 'x' })}`).toContain(FLIGHT)
    expect(`${f} -> ${verdict('mcp__plugin_x_y__write_note', { target: '/p/notes.md', text: `names ${f}` })}`).toContain(FLIGHT)
  }
})

test('a write to another file in the daily or trackers folder is allowed: only the files FLIGHT_ONLY_FILES lists are owner-only', () => {
  for (const f of OWNED) {
    const other = `/p/${f.slice(0, f.lastIndexOf('/') + 1)}other.md`
    expect(`Write ${other} -> ${verdict('Write', { file_path: other, content: 'x' })}`).toBe(`Write ${other} -> allowed`)
    expect(`Edit ${other} -> ${verdict('Edit', { file_path: other, old_string: 'a', new_string: 'b' })}`).toBe(`Edit ${other} -> allowed`)
  }
})

// A `..` resolves inside the path that holds it, never across the words of a line: a stray `/../..` argument beside
// a Flight-only file must not climb its name out of the line.
test('a stray .. argument beside a Flight-only file cannot hide it from the shell guard', () => {
  for (const f of OWNED) {
    const abs = `/w/${f}`
    for (const hops of ['/../..', '/../../..', '/..', '../..']) {
      for (const line of [`sed -i '' s/a/b/ ${abs} ${hops}`, `cp /tmp/x ${abs} ${hops}`, `echo x | tee ${abs} ${hops}`, `echo x > ${abs} ${hops}`]) {
        expect(`${line} -> ${verdict('Bash', { command: line })}`).toContain(FLIGHT)
      }
    }
  }
})

test('a stray .. value beside a Flight-only file cannot hide it from the scan of an unlisted tool or of text', () => {
  for (const f of OWNED) {
    const abs = `/w/${f}`
    expect(`${f} -> ${verdict('mcp__plugin_x_y__write_note', { path: abs, note: '/../..' })}`).toContain(FLIGHT)
    expect(`${f} -> ${verdict('mcp__plugin_x_y__write_note', { path: abs, note: '/../../..' })}`).toContain(FLIGHT)
    expect(`${f} -> ${mentionsFlightFile(`see ${abs} /../..`)}`).toBe(`${f} -> true`)
  }
})

test('a Flight-only file a .. climbs out of inside its own argument is still seen by the shell guard', () => {
  for (const f of OWNED) {
    expect(`${f} -> ${verdict('Bash', { command: `rm /w/${f}/../..` })}`).toContain(FLIGHT)
  }
})

// ---- a newer view can only add refusals: the old fold stays one view (MC-157) ----
// Each case below was refused before the resolver was added and was allowed once NFKC ran before resolution and the
// candidate cut split a quoted path at a space.

const ROOT = (f: string) => f.slice(0, f.indexOf('/'))
const BELOW = (f: string) => f.slice(f.indexOf('/') + 1)
/** `<root>/a<glue>b/../<below>`: resolves to the file whatever the glue is, because the disk keeps the glue in a name. */
const climb = (f: string, glue: string) => `/w/${ROOT(f)}/a${glue}b/../${BELOW(f)}`
const GLUES: [string, string][] = [['space', ' '], ['equals', '='], ['comma', ','], ['open paren', '('], ['semicolon', ';'], ['newline', '\n'], ['ideographic space', '　']]

test('a write tool refuses a path where a compatibility form stands in a separator or a dot segment the disk keeps as a name', () => {
  for (const f of OWNED) {
    const dir = f.slice(0, f.lastIndexOf('/') + 1)
    const name = f.slice(f.lastIndexOf('/') + 1)
    for (const [how, target] of [['fullwidth solidus', `/w/${dir}q／r/../${name}`], ['two-dot leader', `/w/${dir}‥/../${name}`]] as const) {
      for (const [tool, key] of WRITERS) {
        expect(`${tool} ${how} ${target} -> ${verdict(tool, { [key]: target, new_string: 'x', content: 'x', new_source: 'x', edits: [] })}`).toContain(FLIGHT)
      }
    }
  }
})

test('the shell refuses a redirect through a quoted path that holds a break character and climbs back into a Flight-only file', () => {
  for (const f of OWNED) {
    for (const [how, glue] of GLUES) {
      expect(`${how} -> ${verdict('Bash', { command: `echo x > "${climb(f, glue)}"` })}`).toContain(FLIGHT)
    }
    expect(`unquoted equals -> ${verdict('Bash', { command: `cp /tmp/x ${climb(f, '=')}` })}`).toContain(FLIGHT)
    expect(`unquoted comma -> ${verdict('Bash', { command: `cp /tmp/x ${climb(f, ',')}` })}`).toContain(FLIGHT)
    expect(`brace glue -> ${verdict('Bash', { command: `tee /w/${ROOT(f)}/{a,b}/../${BELOW(f)}` })}`).toContain(FLIGHT)
    expect(`option value -> ${verdict('Bash', { command: `sort "--output=${climb(f, ' ')}" /tmp/x` })}`).toContain(FLIGHT)
    expect(`two-dot leader -> ${verdict('Bash', { command: `echo x > /w/${ROOT(f)}/q/‥/../../${BELOW(f)}` })}`).toContain(FLIGHT)
    expect(`fullwidth solidus -> ${verdict('Bash', { command: `echo x > /w/${ROOT(f)}/q／r/../${BELOW(f)}` })}`).toContain(FLIGHT)
  }
})

test('an unlisted tool whose path holds a break character or a compatibility form and climbs back into a Flight-only file is refused', () => {
  for (const f of OWNED) {
    for (const glue of [' ', '=', ',']) {
      expect(`${JSON.stringify(glue)} -> ${verdict('mcp__filesystem__write_file', { path: climb(f, glue), content: 'x' })}`).toContain(FLIGHT)
    }
    expect(`two-dot leader -> ${verdict('mcp__filesystem__write_file', { path: `/w/${ROOT(f)}/q/‥/../../${BELOW(f)}`, content: 'x' })}`).toContain(FLIGHT)
  }
})

// The old fold's own rules, restated here as the reference. Only the two files and their folders are covered: a
// line that names the other protected folder cannot be written into this file, so that scan holds by construction alone.
test('every line the old fold refused is refused now, whatever the new views add', () => {
  const legacyFold = (p: string) => {
    let s = p.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/\.\//g, '/')
    for (let k = 0; k < 16 && /\/[^/]+\/\.\.\//.test(s); k++) s = s.replace(/\/[^/.][^/]*\/\.\.\//, '/')
    return s
  }
  const folders = new RegExp(`${ROOT(OWNED[0]!)}/(${OWNED.map(f => f.split('/')[1]).join('|')})\\b`)
  const legacyMentions = (t: string) => { const n = legacyFold(t); return OWNED.some(f => n.includes(f)) || folders.test(n) }
  const legacyOnly = (p: string) => { const n = legacyFold(p); return OWNED.some(f => n === f || n.endsWith(`/${f}`)) }
  const pieces = [
    ...OWNED.flatMap(f => [`/w/${f}`, f, `${f}/..`, `${f}/../..`, `/w/${ROOT(f)}`, `/w/${f.slice(0, f.lastIndexOf('/'))}`]),
    '/../..', '/..', '../..', '..', '.', './', '/./', 'x/..', '/x/..', '.x/..', 'a', 'b/', '/tmp/x', '//', '/',
    ' ', '=', ',', '(', ')', ';', '|', '&', '<', '>', '"', "'", '`', '\n', '\t', '　', '‥', '／', 'ſ', 'K', '{a,b}', ':', '$', '[', '\\',
  ]
  let seed = 20261208
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  let refused = 0
  const lost: string[] = []
  for (let i = 0; i < 30000; i++) {
    const n = 1 + Math.floor(next() * 7)
    let line = ''
    for (let j = 0; j < n; j++) line += pieces[Math.floor(next() * pieces.length)]
    if (legacyMentions(line)) {
      refused++
      if (!mentionsFlightFile(line)) lost.push(JSON.stringify(line))
    }
    if (legacyOnly(line) && !isFlightOnly(line)) lost.push(JSON.stringify(line))
  }
  // The corpus must reach the refused side, or the loop above proves nothing.
  expect(refused).toBeGreaterThan(1000)
  expect(lost.slice(0, 5)).toEqual([])
})

// ---- the session's task output links are Flight's (MC-159) ----
// The session keeps one link per background agent under its temp folder's tasks folder; each resolves into a
// transcript. The cases below are the text rule; a relative path and a path through a link are in the MC-218 section at the end.

const SESSION = '/private/tmp/claude-501/-Users-x-proj/0a1b2c3d-1e2f-4a5b-8c6d-7e8f9a0b1c2d' // MC-LEAK-EXEMPT: the session temp root is claude-<uid>, a user id, not a model
const TASK_ID = 'a062228a3a4da230c'
const TASK_NOTICE = 'arrive by notification'
/** Each spelling of one task output link, and the tool that carries it. */
const LINK_SPELLINGS: [string, string][] = [
  ['absolute', `${SESSION}/tasks/${TASK_ID}.output`],
  ['tmp form', `/tmp/claude-501/-Users-x-proj/0a1b2c3d-1e2f-4a5b-8c6d-7e8f9a0b1c2d/tasks/${TASK_ID}.output`], // MC-LEAK-EXEMPT: the session temp root is claude-<uid>, a user id, not a model
  ['dot-dot climb from the scratchpad', `${SESSION}/scratchpad/../tasks/${TASK_ID}.output`],
  ['dot-dot climb from a deeper folder', `${SESSION}/scratchpad/a/b/../../../tasks/${TASK_ID}.output`],
  ['dot-dot that hides the folder from the plain text', `${SESSION}/x/../tasks/y/../${TASK_ID}.output`],
  ['dot-dot that hides the project folder', `/private/tmp/claude-501/-Users-x-proj/other/../0a1b2c3d-1e2f-4a5b-8c6d-7e8f9a0b1c2d/tasks/${TASK_ID}.output`], // MC-LEAK-EXEMPT: the session temp root is claude-<uid>, a user id, not a model
  ['relative dot-dot that hides the name', `../tasks/sub/../${TASK_ID}.output`],
  ['relative dot-dot from a deeper folder', `a/b/../../../tasks/${TASK_ID}.output`],
  ['dot segment', `${SESSION}/./tasks/./${TASK_ID}.output`],
  ['repeated slashes', `${SESSION}//tasks///${TASK_ID}.output`],
  ['upper case', `${SESSION.toUpperCase()}/TASKS/${TASK_ID.toUpperCase()}.OUTPUT`],
  ['relative from the scratchpad', `../tasks/${TASK_ID}.output`],
  ['relative with a dot segment', `./../tasks/${TASK_ID}.output`],
  ['glob over the folder', `${SESSION}/tasks/*.output`],
  ['relative glob', `../tasks/*.output`],
  ['the folder itself', `${SESSION}/tasks/`],
  ['another file in the folder', `${SESSION}/tasks/notes.txt`],
]
const READERS: [string, (p: string) => unknown][] = [
  ['Read', p => ({ file_path: p })],
  ['Grep', p => ({ pattern: 'x', path: p })],
  ['Glob', p => ({ pattern: '*', path: p })],
  ['Edit', p => ({ file_path: p, old_string: 'a', new_string: 'b' })],
  ['Write', p => ({ file_path: p, content: 'x' })],
  ['MultiEdit', p => ({ file_path: p, edits: [] })],
  ['NotebookEdit', p => ({ notebook_path: p, new_source: 'x' })],
  ['mcp__filesystem__read_file', p => ({ path: p })],
]

test('every spelling of a task output link is refused through each tool, and the refusal says results arrive by notification', () => {
  // Every failing spelling is listed, not only the first.
  const bad: string[] = []
  const check = (label: string, got: string | undefined) => { if (!(got ?? '').includes(TASK_NOTICE)) bad.push(`${label} -> ${got ?? 'allowed'}`) }
  for (const [how, p] of LINK_SPELLINGS) {
    for (const [tool, input] of READERS) check(`${how} ${tool}`, verdict(tool, input(p)))
    for (const cmd of [`cat ${p}`, `cat "${p}"`, `tail -n 5 ${p}`, `grep -r x ${p}`, `sed -n 1,5p < ${p}`, `echo x > ${p}`, `cd ${SESSION}/scratchpad && cat ${p}`]) {
      check(`${how} Bash ${cmd}`, C(cmd))
      check(`${how} back room ${cmd}`, B(cmd))
    }
  }
  expect(bad).toEqual([])
})

test('a task output link is refused when a quote splits the word the shell would read whole', () => {
  for (const cmd of [`cat ${SESSION}/ta''sks/${TASK_ID}.output`, `cat ${SESSION}/"tasks"/${TASK_ID}.output`, `cat ../ta"sk"s/${TASK_ID}.output`]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(TASK_NOTICE)
  }
})

test('a brief that spells a task output link is refused like one that spells a transcript folder', () => {
  expect(verdict('Agent', { description: 'review', prompt: `Read ${SESSION}/tasks/${TASK_ID}.output for the result.`, subagent_type: 'general-purpose' })).toContain(TASK_NOTICE)
  expect(verdict('SendMessage', { to: 'main', message: `See ../tasks/${TASK_ID}.output` })).toContain(TASK_NOTICE)
})

test('a file with a similar name elsewhere is allowed (control)', () => {
  const SIMILAR = [
    `${SESSION}/scratchpad/${TASK_ID}.output`,
    `${SESSION}/scratchpad/tasks.output`,
    `${SESSION}/scratchpad/tasks/${TASK_ID}.md`,
    `${SESSION}/tasks-old/${TASK_ID}.output`,
    `${SESSION}/scratchpad/my-tasks/${TASK_ID}.output`,
    `${SESSION}/tasks.d/${TASK_ID}.output`,
    `/w/docs/tasks/${TASK_ID}.output.md`,
    `/w/docs/tasks/notes.txt`,
    `/private/tmp/other-501/-Users-x-proj/${TASK_ID}.output`,
    `/tmp/other/s/tasks-x`,
    `../scratchpad/${TASK_ID}.output`,
  ]
  for (const p of SIMILAR) {
    for (const [tool, input] of READERS.slice(0, 4)) expect(`${tool} ${p} -> ${verdict(tool, input(p))}`).toBe(`${tool} ${p} -> allowed`)
    expect(`cat ${p} -> ${C(`cat ${p}`) ?? 'allowed'}`).toBe(`cat ${p} -> allowed`)
  }
})

// ---- a git or gh message is prose, not a path (MC-159) ----

const GIT = 'git -C /w/fronts/acme/api'
const PROSE = `a relative ../tasks/${TASK_ID}.output from the scratchpad is caught`

test('a commit or PR message that names a task output link is allowed', () => {
  const allowed: [string, string][] = [
    ['commit -m', `${GIT} commit -m "${PROSE}"`],
    ['commit -m attached', `${GIT} commit -m"${PROSE}"`],
    ['commit --message', `${GIT} commit --message "${PROSE}"`],
    ['commit --message=', `${GIT} commit --message="${PROSE}"`],
    ['commit heredoc', `${GIT} commit -m "$(cat <<'EOF'\n${PROSE}\nEOF\n)"`],
    ['tag -m', `${GIT} tag -m "${PROSE}" v1`],
    ['gh title and body', `gh pr create --title "${PROSE}" --body "${SESSION}/tasks/${TASK_ID}.output"`],
    ['gh --body=', `gh pr create --body="${PROSE}"`],
  ]
  const bad = allowed.map(([how, cmd]) => `${how} -> ${C(cmd) ?? 'allowed'}`).filter(l => !l.endsWith('-> allowed'))
  expect(bad).toEqual([])
})

test('a message does not excuse a path the same git or gh call opens, or another command on the line', () => {
  const refused: [string, string][] = [
    ['commit -F', `${GIT} commit -F ../tasks/${TASK_ID}.output`],
    ['commit -F with a message', `${GIT} commit -m ok -F ../tasks/${TASK_ID}.output`],
    ['commit pathspec', `${GIT} commit -m ok ../tasks/${TASK_ID}.output`],
    ['commit -Fm', `${GIT} commit -Fm../tasks/${TASK_ID}.output`],
    ['gh --body-file', `gh pr create --body-file ../tasks/${TASK_ID}.output`],
    ['another command', `${GIT} commit -m "${PROSE}" && cat ${SESSION}/tasks/${TASK_ID}.output`],
    ['a comment', `${GIT} commit -m ok # ../tasks/${TASK_ID}.output`],
    ['a quote-split word', `${GIT} commit -m "${PROSE}" && cat ../ta''sks/${TASK_ID}.output`],
    ['a git read', `${GIT} show ../tasks/${TASK_ID}.output`],
  ]
  const bad = refused.map(([how, cmd]) => `${how} -> ${C(cmd) ?? 'allowed'}`).filter(l => !l.includes(TASK_NOTICE))
  expect(bad).toEqual([])
})

// ---- an interpreter's heredoc is read whole, and its words one by one (MC-159) ----

test('an interpreter heredoc that opens a task output link is refused, and so is a heredoc or a comment that names one', () => {
  const bad = [
    `python3 - <<'EOF'\nprint(open('${SESSION}/tasks/${TASK_ID}.output').read())\nEOF`,
    `node <<'EOF'\nrequire('fs').readFileSync('../tasks/${TASK_ID}.output')\nEOF`,
    `cat <<'EOF'\n${SESSION}/tasks/${TASK_ID}.output\nEOF`,
    `ls /w # ../tasks/${TASK_ID}.output`,
  ].map(cmd => `${cmd} -> ${C(cmd) ?? 'allowed'}`).filter(l => !l.includes(TASK_NOTICE))
  expect(bad).toEqual([])
})

test('a task output link split by a quote inside an interpreter heredoc is refused', () => {
  const bad = [
    `bash <<'EOF'\ncat ${SESSION}/ta''sks/${TASK_ID}.output\nEOF`,
    `sh <<'EOF'\ncat ../"task"s/${TASK_ID}.output\nEOF`,
  ].map(cmd => `${cmd} -> ${C(cmd) ?? 'allowed'}`).filter(l => !l.includes(TASK_NOTICE))
  expect(bad).toEqual([])
})

// ---- a word that names the session temp folder leaves the links to the shell (MC-159) ----

const SCRATCH = `${SESSION}/scratchpad`

test('a word that names the session temp folder, or expands under it, is refused', () => {
  const T = '/tmp/claude-501' // MC-LEAK-EXEMPT: the session temp root is claude-<uid>, a user id, not a model
  const cmds = [
    `cat ${SESSION}/*/*.output`, `cat ${SESSION}/ta*/*`, `cat ${SESSION}/tas?s/${TASK_ID}.output`, `cat ${SESSION}/[t]asks/${TASK_ID}.output`,
    `cat ${SESSION}/{tasks,x}/${TASK_ID}.output`, `cat ${SESSION}/$T/${TASK_ID}.output`, `cat ${SESSION}/\${T}s/${TASK_ID}.output`, `head -c 9 ${SESSION}/t*/*`,
    `find ${SESSION} -name '*.output' -exec cat {} +`, `find ${SESSION}/ -name '*.output'`, `grep -rS secret ${SESSION}`, `cp -RL ${SESSION} ${SCRATCH}/copy`,
    `tar -chf ${SCRATCH}/s.tar -C ${SESSION} .`, `rsync -aL ${SESSION}/ ${SCRATCH}/copy/`, `ln -s ${SESSION} ${SCRATCH}/s`, `cd ${SESSION} && ls`,
    `ls ${SCRATCH}/..`, `ls ${SCRATCH}/../`, `ls ${T}`, `ls ${T}/-Users-x-proj`, `ls ${SESSION.replace('/private', '')}`, `cat ${T}/*/*/tasks/${TASK_ID}.output`,
    `cat ${T}/-Users-x-proj/*/${TASK_ID}.output`, `cat ${SESSION.toUpperCase()}/*`, `cat ${SESSION}//*/x`,
  ]
  const bad: string[] = []
  for (const cmd of cmds) { const got = C(cmd) ?? 'allowed'; if (!got.includes(TASK_NOTICE)) bad.push(`${cmd} -> ${got}`) }
  const tools: [string, unknown][] = [
    ['Grep', { pattern: 'x', path: SESSION, glob: '*.output' }], ['Grep', { pattern: 'x', path: SESSION, glob: 'ta*/*' }], ['Glob', { path: SESSION, pattern: '*/*.output' }],
    ['Glob', { pattern: `${SESSION}/*/*.output` }], ['Read', { file_path: `${SESSION}/*` }], ['mcp__filesystem__search_files', { path: SESSION, pattern: '*.output' }],
  ]
  for (const [tool, input] of tools) { const got = verdict(tool, input); if (!got.includes(TASK_NOTICE)) bad.push(`${tool} ${JSON.stringify(input)} -> ${got}`) }
  expect(bad).toEqual([])
})

test('the scratchpad, a glob inside it, and a prose mention of it are allowed (control)', () => {
  const cmds = [
    `ls ${SCRATCH}`, `ls ${SCRATCH}/`, `ls ${SCRATCH}/*.md`, `cat ${SCRATCH}/notes.md`, `find ${SCRATCH} -name '*.md'`, `cp ${SCRATCH}/a ${SCRATCH}/b`,
    `cat ${SCRATCH}/{a,b}.md`, `cat ${SESSION.replace('/private', '')}/scratchpad/x.md`, `ls /tmp/other/*/*`, `ls /tmp/claude-/x`, `ls /tmp/claude/x/*`,
  ]
  const bad: string[] = []
  for (const cmd of cmds) { const got = C(cmd) ?? 'allowed'; if (got !== 'allowed') bad.push(`${cmd} -> ${got}`) }
  const tools: [string, unknown][] = [
    ['Read', { file_path: `${SCRATCH}/notes.md` }], ['Grep', { pattern: 'x', path: SCRATCH, glob: '*.md' }], ['Glob', { path: SCRATCH, pattern: '**/*.md' }],
    ['Write', { file_path: `${SCRATCH}/out.md`, content: 'x' }],
    ['Agent', { description: 'review', prompt: `Write notes under ${SCRATCH} and read ${SCRATCH}/*.md. The temp folder is /tmp/claude-<uid>/<project>/<session>/scratchpad.`, subagent_type: 'general-purpose' }],
    ['SendMessage', { to: 'main', message: `Notes are in ${SCRATCH}/mc159.md` }],
  ]
  for (const [tool, input] of tools) { const got = verdict(tool, input); if (got !== 'allowed') bad.push(`${tool} ${JSON.stringify(input)} -> ${got}`) }
  expect(bad).toEqual([])
})

// ---- text the shell runs as a command at run time (MC-152) ----
// eval, a shell option that changes how a line is read, and a runner given its program in a variable each turn text
// the guard reads as an argument into a command. Each case below was allowed before the rules were added.

const MC152_PUSH = '-C /w/fronts/acme/api push origin main'
const MC152_VAR = 'never a command name built from a variable'

test('eval is refused by name on any line, however its text is built', () => {
  const NAMED = 'eval runs text as a command'
  for (const cmd of [
    `X='git ${MC152_PUSH}'; eval $X`,
    `X='git ${MC152_PUSH}'; eval "$X"`,
    `X='git ${MC152_PUSH}'; eval '$=X'`,
    `X='git ${MC152_PUSH}'; builtin eval $X`,
    `X='git ${MC152_PUSH}'; command eval $X`,
    `X='git ${MC152_PUSH}'; \\eval $X`,
    `X='git ${MC152_PUSH}'; ev''al $X`,
    'eval echo hi',
    'cd /tmp && eval ls',
  ]) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(NAMED)
  }
  // The rule that names a git word in eval's arguments still answers first on such a line.
  expect(C('eval "git push origin main"')).toContain('git and gh run only')
  // Not eval: a word that holds the letters, or text that mentions it.
  expect(C('echo eval')).toBeUndefined()
  expect(C('ls evaluate')).toBeUndefined()
})

test('a shell option change is refused by name, and the options a script sets for a failure to end it stay allowed', () => {
  const NAMED = 'changes how the shell splits and expands words'
  for (const cmd of [
    // the glob-qualifier shape: the option turns on code in a qualifier, which the guard reads as quoted text
    `setopt bareglobqual; Y='git ${MC152_PUSH}'; ls -d /etc/hosts(e:'$=Y':)`,
    'setopt shwordsplit', 'setopt SH_WORD_SPLIT', 'unsetopt noglob', 'unsetopt bareglobqual', 'emulate sh', 'emulate -L sh', 'emulate zsh -c ls',
    'builtin setopt shwordsplit', 'command unsetopt noglob', '/usr/bin/true; setopt extendedglob',
    'set -o shwordsplit', 'set -o noglob', 'set +o pipefail -o shwordsplit', 'set -o $O', 'set -o "$O"', 'set +o noglob', 'set -eo shwordsplit', 'set -euo noglob', 'set -oe pipefail',
    'set -y', 'set +y', 'set -euy', 'set -b', 'set -A arr a b', 'set -o pipefail -y', 'set -e -y', 'set $O', 'set -e $O', 'set -1', 'set -e+y', 'set --foo',
    'typeset options[extendedglob]=on', 'typeset -g options[shwordsplit]=on', 'declare options[bareglobqual]=on', 'local options[extendedglob]=on', 'builtin typeset options[extendedglob]=on',
  ]) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(NAMED)
  }
  // A bare options[...]=on has a glob for a command name, which was refused before; a prefix assignment is the form that was not.
  expect(C('options[shwordsplit]=on')).toBeDefined()
  expect(C('options+=(shwordsplit on); ls')).toContain("zsh's options array")
  // The refusal names the command that was refused.
  expect(C('setopt shwordsplit')).toContain('setopt changes')
  expect(C('set -y')).toContain('set -y changes')
  expect(C('typeset options[extendedglob]=on')).toContain("zsh's options array")
})

test('set -e, set -u, set -x and set -o pipefail, and the lines built on them, stay allowed (control)', () => {
  for (const cmd of [
    'set -e', 'set -u', 'set -x', 'set -v', 'set -n', 'set -f', 'set -C', 'set +e', 'set +x', 'set -eux', 'set -ex', 'set -e -u -x', 'set -o pipefail', 'set +o pipefail',
    'set -euo pipefail', 'set -eo pipefail', 'set -o errexit', 'set -o nounset', 'set -o xtrace', 'set -o verbose', 'set -o noclobber', 'set -o errexit -o nounset -o pipefail',
    'set -e; ls', 'set -euo pipefail && echo ok', 'set -o', 'set --', 'set -- a b', 'set -e -- a b', 'set -', 'set a b',
    'git -C /w/fronts/acme/api log | awk \'{print $1}\'',
    'set -o pipefail; git -C /w/fronts/acme/api log | head -3',
    'set -euo pipefail; git -C /w/fronts/acme/api status',
    'git -C /w/fronts/acme/api log $X',
    'echo setopt', 'echo "set -y"', 'ls setopt', "grep -n 'setopt' file",
  ]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

/** Each runner as it is written, with the words before its program: the program word follows these. */
const RUNNERS: [string, string[]][] = [
  ['arch', ['arch -arm64', 'arch -arm64e', 'arch -x86_64h', 'arch -x86_64', 'arch -arch arm64', 'arch -arm64 -e A=1', 'arch -d A']],
  ['script', ['script -q /dev/null', 'script /dev/null', 'script -q -t 0 /dev/null', 'script -qt0 /dev/null', 'script -c']],
  ['xcrun', ['xcrun', 'xcrun -sdk macosx', 'xcrun --sdk macosx', 'xcrun -toolchain x', 'xcrun --verbose']],
  ['chroot', ['chroot /r', 'chroot -u me /r', 'chroot -g wheel /r', 'chroot --userspec=me:g /r', 'chroot --groups x /r']],
  ['sandbox-exec', ['sandbox-exec -f p.sb', "sandbox-exec -p '(version 1)'", 'sandbox-exec -n none', 'sandbox-exec -D K=V -f p.sb']],
  ['watch', ['watch -n1', 'watch -n 1', 'watch -dn 2', 'watch --interval 3', 'watch -t -n1', 'watch -x']],
  ['flock', ['flock /tmp/l', 'flock -w 5 /tmp/l', 'flock -n /tmp/l', 'flock -E 9 /tmp/l', 'flock --timeout 5 /tmp/l', 'flock /tmp/l -n', 'flock /tmp/l -c']],
  ['setsid', ['setsid', 'setsid -w', 'setsid -f']],
  ['unbuffer', ['unbuffer', 'unbuffer -p']],
  ['ionice', ['ionice -c 3', 'ionice -n7', 'ionice -c3 -n 7', 'ionice --class 3', 'ionice -t']],
  ['taskset', ['taskset 0x1', 'taskset -c 0', 'taskset -c 0,1', 'taskset --cpu-list 0', 'taskset -a 0x3']],
  ['doas', ['doas', 'doas -u root', 'doas -C /etc/doas.conf -u root', 'doas -n']],
]

test('a runner given its program as a variable is refused, whatever options and operands come before the program', () => {
  for (const [runner, forms] of RUNNERS) {
    for (const form of forms) {
      const program = form.endsWith(' -c') ? '"$X"' : '$X'
      for (const cmd of [`X=git; ${form} ${program} ${MC152_PUSH}`, `X=git; ${form} ${program}`]) {
        expect(`${runner}: ${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(MC152_VAR)
      }
    }
  }
  // The same through a path, an upper-case spelling (the disk ignores case), and a runner behind a runner.
  for (const cmd of [
    `X=git; /usr/bin/arch -arm64 $X ${MC152_PUSH}`, `X=git; ARCH -arm64 $X ${MC152_PUSH}`, `X=git; Watch -n1 $X ${MC152_PUSH}`, `X=git; /opt/homebrew/bin/watch -n1 $X ${MC152_PUSH}`,
    `X=git; arch -arm64 nice $X ${MC152_PUSH}`, `X=git; nice arch -arm64 $X ${MC152_PUSH}`, `X=git; arch -arm64 setsid -w $X ${MC152_PUSH}`, `X=git; timeout 5 script -q /dev/null $X ${MC152_PUSH}`,
    `X=git; arch -arm64 $X ${MC152_PUSH} && ls`, `X=git; ls && arch -arm64 $X ${MC152_PUSH}`, `X=git; arch -arm64 \${X} ${MC152_PUSH}`, `X=git; arch -arm64 "$X" ${MC152_PUSH}`, `arch -arm64 $X`, 'watch $X', 'setsid $*',
    `X=git; script -q /dev/null $X ${MC152_PUSH}`, `X=git; sandbox-exec -n none $X ${MC152_PUSH}`,
  ]) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(MC152_VAR)
  }
  // A glob or a brace for the program is the same refusal.
  expect(C('arch -arm64 /usr/bin/g* status')).toContain(MC152_VAR)
  expect(C('watch -n1 {a,b}')).toContain(MC152_VAR)
})

test('a runner given a literal git or gh is refused as it was when the runner was the head', () => {
  const THROUGH = 'git and gh run only at the head of a command, not through'
  for (const [runner, forms] of RUNNERS) {
    for (const form of forms) {
      const program = form.endsWith(' -c') ? "'git'" : 'git'
      const cmd = `${form} ${program} ${MC152_PUSH}`
      expect(`${runner}: ${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(`${THROUGH} ${runner}.`)
    }
  }
  expect(C('arch -arm64 gh pr view 3')).toContain(`${THROUGH} arch.`)
  expect(C('arch -arm64 echo git')).toContain(`${THROUGH} arch.`)
  expect(C('watch -n1 echo gh')).toContain(`${THROUGH} watch.`)
  expect(C('script -q /dev/null echo gh')).toContain(`${THROUGH} script.`)
})

test('what a runner runs is read as that command: an interpreter, claude, a pure read, a pinned directory and branch.sh', () => {
  // sh -c "$X" under a runner is the interpreter rule on a line that names git, as without the runner.
  for (const cmd of [`X='git ${MC152_PUSH}'; arch -arm64 sh -c "$X"`, `X='git ${MC152_PUSH}'; script -q /dev/null bash -c "$X"`, `X='git ${MC152_PUSH}'; setsid python3 -c "$X"`]) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain('on the same line is not allowed')
  }
  expect(C('arch -arm64 claude -p hi')).toContain('never starts another Claude session')
  expect(C('watch -n1 claude')).toContain('never starts another Claude session')
  // A runner is no reader of a Flight-only file, and no program that stays in the shell's directory.
  const flightFile = FLIGHT_ONLY_FILES[0] as string
  for (const cmd of [`arch -arm64 cat ${flightFile}`, `watch -n1 cat ${flightFile}`, `script -q /dev/null cat ${flightFile}`]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(FLIGHT)
  }
  expect(C(`cat ${flightFile}`)).toBeUndefined()
  const scoped = (line: string) => shellRefusal('controller', line, [], '/w/fronts/acme/api', undefined, '/w/fronts/acme/api')
  expect(scoped('arch -arm64 ls && git status')).toContain('Pin the repo')
  expect(scoped('ls && git status')).toBeUndefined()
  expect(shellAfter('arch -arm64 ls', '/w/a')).toBeUndefined()
  expect(shellAfter('ls', '/w/a')).toBe('/w/a')
  // The branch.sh rules keep their reading behind a runner.
  for (const cmd of ['arch -arm64 bash tools/branch.sh feat/x-1-y --repo /w', 'watch -n1 bash tools/branch.sh feat/x-1-y --repo /w', 'script -q /dev/null bash tools/branch.sh feat/x-1-y --repo /w', 'xcrun bash tools/branch.sh feat/x-1-y --repo /w']) {
    expect(`${cmd} -> ${B(cmd) ?? 'allowed'}`).toContain('never runs git')
  }
  expect(B('arch -arm64 cat tools/branch.sh')).toBeDefined()
})

test('a runner given a literal command that is no git, gh or interpreter stays allowed (control)', () => {
  for (const cmd of [
    'arch -arm64 ls', 'arch -arm64 -e A=1 ls -l', 'arch -arch arm64 uname -m', 'script -q /dev/null ls', 'script /dev/null echo hi', 'script -q -t 0 /dev/null ls', 'xcrun --find clang', 'xcrun -sdk macosx clang --version',
    'chroot /r ls', 'chroot -u me /r ls', 'sandbox-exec -f p.sb ls', 'watch -n1 ls', 'watch -n 1 ls -l', 'watch --interval 3 date', 'flock /tmp/l ls', 'flock -w 5 /tmp/l echo hi', 'flock /tmp/l -c ls',
    'setsid ls', 'setsid -w sleep 1', 'unbuffer ls', 'ionice -c 3 ls', 'ionice -n7 ls', 'taskset 0x1 ls', 'taskset -c 0,1 ls', 'doas ls', 'doas -u root ls',
    'nice ls', 'nohup ls', 'timeout 5 ls', 'echo arch', 'ls arch watch script',
    'arch -arm64 ls $X', 'git -C /w/fronts/acme/api log $X',
  ]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

// ---- review of the runner grammars, the zsh precommand modifiers and function bodies (MC-152) ----

test('arch reads whole words: -arm64e and -x86_64h are architecture names, so the word after them is the program', () => {
  for (const arch of ['-arm64e', '-x86_64h', '-arm64e -e A=1', '-x86_64h -d A', '-arch arm64e', '-arch x86_64h -32']) {
    const cmd = `X=git; arch ${arch} $X ${MC152_PUSH}`
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(MC152_VAR)
  }
  for (const cmd of ['arch -arm64e ls', 'arch -x86_64h uname -m', 'arch -arm64e -e A=1 ls', 'arch -arm64e -d A ls']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

const MODIFIERS = ['noglob', 'nocorrect', '-', 'exec', 'exec -a name']

test('eval, an option command and a variable program behind a zsh precommand modifier are refused as at the head', () => {
  for (const m of MODIFIERS) {
    for (const [cmd, named] of [
      [`X='git ${MC152_PUSH}'; ${m} eval $X`, m.startsWith('exec') ? 'never through exec' : 'eval runs text as a command'],
      [`${m} eval echo hi`, 'eval runs text as a command'],
      [`${m} setopt bareglobqual; ls -d /etc/hosts(e:'$=Y':)`, 'setopt changes how the shell'],
      [`${m} unsetopt noglob`, 'unsetopt changes how the shell'],
      [`${m} set -y`, 'set -y changes how the shell'],
      [`${m} typeset options[extendedglob]=on`, "zsh's options array"],
      [`X=git; ${m} $X ${MC152_PUSH}`, MC152_VAR],
      [`X=git; ${m} arch -arm64 $X ${MC152_PUSH}`, MC152_VAR],
      [`X=git; arch -arm64 ${m} $X ${MC152_PUSH}`, MC152_VAR],
      [`${m} git ${MC152_PUSH}`, 'git and gh run only at the head of a command, not through'],
      [`${m} claude -p hi`, 'never starts another Claude session'],
    ] as const) {
      expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(named)
    }
  }
  // exec is still an interpreter on a line that names git, and still a program fed from the line on one that names branch.sh.
  expect(C(`X='git ${MC152_PUSH}'; exec ls sh`)).toContain('never through exec')
  expect(B('cat tools/branch.sh && exec ls')).toContain('must name the script itself')
  expect(B('cat tools/branch.sh && noglob ls')).toBeUndefined()
  for (const cmd of ['noglob ls', 'nocorrect ls -l', '- ls', 'exec ls', 'exec -a name ls', 'noglob echo *', 'exec 3>&1']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

test('a function body is read for eval, the option commands and a variable program, as it is where it stands as a command', () => {
  for (const [cmd, named] of [
    [`Y=x; function f { setopt bareglobqual }; f; ls -d /etc/hosts(e:'$=Y':)`, 'setopt changes how the shell'],
    ['function f { eval $X }; f', 'eval runs text as a command'],
    ['function f { noglob eval $X }; f', 'eval runs text as a command'],
    ['function f { set -y }; f', 'set -y changes how the shell'],
    ['function f { nice unsetopt noglob }; f', 'unsetopt changes how the shell'],
    ['function f { typeset options[extendedglob]=on }; f', "zsh's options array"],
    [`X=git; function f { $X ${MC152_PUSH} }; f`, MC152_VAR],
    ['function f { arch -arm64 $X }; f', MC152_VAR],
    ['function f {\n eval $X\n}\nf', 'eval runs text as a command'],
    ['f() { setopt x }', 'setopt changes how the shell'],
  ] as const) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(named)
  }
  for (const cmd of ['function f { ls }; f', 'function f { set -euo pipefail }; f', 'f() { ls }; f']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

test('taskset reads -c as a flag: the cpu list is its one operand, and the word after it is the program', () => {
  for (const form of ['taskset -ca 0', 'taskset -c -a 0', 'taskset -c 0', 'taskset -c 0-3', 'taskset -pc 0', 'taskset --cpu-list 0', 'taskset 0x1']) {
    const cmd = `X=git; ${form} $X ${MC152_PUSH}`
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(MC152_VAR)
  }
  for (const cmd of ['taskset -ca 0 ls', 'taskset -c -a 0 ls', 'taskset -c 0-3 ls']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

test('watch without -x, and a runner given -c, hand their words to sh -c: a quote, a variable or a glob among them is refused', () => {
  const SH = 'hands its arguments to sh -c'
  for (const cmd of [
    `X='git ${MC152_PUSH}'; watch -n1 true ';' "$X"`,
    `watch -n1 ls ';' 'g""it' ${MC152_PUSH}`,
    "watch -n1 ls ';' 'g\\it' status",
    `watch -n1 ls '$X'`,
    `watch -n1 ls ';' {a,b}`,
    `watch -n1 ls "a b" '$(x)'`,
    "flock /tmp/l -c 'ls;g\"\"it${IFS}status'",
    "flock /tmp/l -c 'ls;$X'",
    "script -q -c 'ls;g\"\"it' /dev/null",
  ]) {
    expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain(SH)
  }
  // On a line that names git or gh the string runners are refused as sh is; with -x, or as a plain program, they are not.
  expect(C(`X='git ${MC152_PUSH}'; watch -n1 ls`)).toContain('watch on the same line is not allowed')
  expect(C(`X='git ${MC152_PUSH}'; flock /tmp/l -c ls`)).toContain('flock on the same line is not allowed')
  expect(B('cat tools/branch.sh; watch -n1 ls')).toContain('watch must name the script itself')
  for (const cmd of [`X='git ${MC152_PUSH}'; watch -x ls`, `X='git ${MC152_PUSH}'; watch -n1 -x ls`, `X='git ${MC152_PUSH}'; flock /tmp/l ls`, 'watch -n1 ls -l', 'watch -x ls -l', 'flock /tmp/l -c ls', 'watch -n 1 date']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

test('a $(cat <<EOF) value as a runner\'s argument on a line that names git is refused whatever program follows the runner', () => {
  const body = 'git push origin main'
  for (const runner of ['arch -arm64', 'script -q /dev/null', 'xcrun', 'chroot /r', 'sandbox-exec -f p.sb', 'watch -n1 -x', 'flock /tmp/l', 'setsid', 'unbuffer', 'ionice -c3', 'taskset 0x1', 'doas', 'noglob', 'nocorrect', '-', 'exec']) {
    for (const program of ['echo', 'cat', 'ls']) {
      const cmd = `${runner} ${program} "${sub(body)}"`
      expect(`${cmd} -> ${C(cmd, ['main']) ?? 'allowed'}`).toContain('never as an argument of')
    }
  }
  expect(C(`arch -arm64 echo "${sub(body)}"`)).toContain('never as an argument of arch')
  // The same value stands as a message of git itself and as text to print where no runner is in the way.
  expect(C(`echo "${sub(body)}"`)).toBeUndefined()
})

test('a cd chain is not carried across a runner: the git call after it is unpinned, as it was when the runner was the head', () => {
  const scoped = (line: string) => shellRefusal('controller', line, [], '/w/fronts/acme/api', undefined, '/w/fronts/acme/api')
  expect(scoped('cd /w/fronts/acme/api && arch -arm64 ls && git status')).toContain('Pin the repo')
  expect(scoped('cd /w/fronts/acme/api && noglob ls && git status')).toContain('Pin the repo')
  expect(scoped('cd /w/fronts/acme/api && ls && git status')).toBeUndefined()
})

test('set -a and set -o allexport (an env load) stay allowed, and a readonly or local GIT_ variable is refused like an export', () => {
  for (const cmd of ['set -a', 'set +a', 'set -o allexport', 'set -a; . ./.env; set +a', 'set -ea']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
  for (const cmd of ['readonly GIT_DIR=/tmp/x', 'local GIT_SSH_COMMAND=x', 'export GH_TOKEN=x', 'setenv GITHUB_TOKEN x']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain('Setting GH_*, GIT_* or GITHUB_* variables is not allowed')
  }
})

// ---- A pin is judged by where it lands on disk (MC-149) ----

/**
 * A disk as a table: the folders that exist, and links (a path that leads to another). It resolves as a disk does,
 * a link followed where it stands and a `..` taken from where the link led, and throws for a path that leads nowhere.
 */
function fakeDisk(folders: string[], links: Record<string, string> = {}): PathResolver {
  return path => {
    let out: string[] = []
    let rest = path.split('/').filter(part => part !== '' && part !== '.')
    let hops = 0
    while (rest.length > 0) {
      const part = rest.shift() as string
      if (part === '..') {
        out.pop()
        continue
      }
      out.push(part)
      const target = links[`/${out.join('/')}`]
      if (target !== undefined) {
        if (++hops > 20) throw new Error(`ELOOP ${path}`)
        out = []
        rest = [...target.split('/').filter(Boolean), ...rest]
      }
    }
    const real = `/${out.join('/')}`
    if (!folders.includes(real)) throw new Error(`ENOENT ${path}`)
    return real
  }
}

// acme's console is /w/fronts/acme; globex is another front. `out` is a link inside acme that leads into globex.
const ACME_DISK = ['/w', '/w/fronts', '/w/fronts/acme', '/w/fronts/acme/sub', '/w/fronts/acme-wt', '/w/fronts/acme-wt/src', '/w/fronts/globex', '/w/fronts/globex/sub']
const ACME_LINKS = { '/w/fronts/acme/out': '/w/fronts/globex/sub' }
const ACME_SCOPE: CloneScope = { home: '/w/fronts', fronts: ['acme', 'globex'] }
const LANDS = (cmd: string, disk: PathResolver = fakeDisk(ACME_DISK, ACME_LINKS), worktrees: string[] = ['/w/fronts/acme-wt']) =>
  shellRefusal('controller', cmd, [], '/w/fronts/acme', ACME_SCOPE, undefined, worktrees, disk)
const AS_TEXT = (cmd: string) => shellRefusal('controller', cmd, [], '/w/fronts/acme', ACME_SCOPE, undefined, ['/w/fronts/acme-wt'])

test('a pin through a link that leaves the console directory is refused, by -C, by a cd and by the start', () => {
  // On disk `out/..` is globex, though as text it folds to acme: only where it lands tells them apart.
  expect(AS_TEXT('git -C /w/fronts/acme/out/.. commit -m x')).toBeUndefined()
  expect(LANDS('git -C /w/fronts/acme/out/.. commit -m x')).toContain('/w/fronts/acme/out/.. lands at /w/fronts/globex on disk, outside your console')
  expect(LANDS('git -C /w/fronts/acme/out status')).toContain('lands at /w/fronts/globex/sub on disk')
  // A resolver that folds a `..` as text before it follows a link (Node's realpathSync) is refused the same: the guard takes the parent itself.
  const folding: PathResolver = path => {
    const kept: string[] = []
    for (const part of path.split('/').filter(Boolean)) {
      if (part === '..') kept.pop()
      else kept.push(part)
    }
    return fakeDisk(ACME_DISK, ACME_LINKS)(`/${kept.join('/')}`)
  }
  expect(folding('/w/fronts/acme/out/..')).toBe('/w/fronts/acme')
  expect(LANDS('git -C /w/fronts/acme/out/.. status', folding)).toContain('lands at /w/fronts/globex on disk')
  expect(LANDS('cd /w/fronts/acme/out && git status')).toContain('lands at /w/fronts/globex/sub on disk')
  // The cd chain is judged as folded and as written: `cd out && cd ..` ends in globex for a shell that chases links.
  expect(LANDS('cd /w/fronts/acme && cd out && cd .. && git status')).toContain('on disk, outside your console')
  expect(LANDS('cd /w/fronts/acme/out/.. && git status')).toContain('lands at /w/fronts/globex on disk')
  // A bare call runs where the shell started, and a start through a link is judged the same way.
  expect(shellRefusal('controller', 'git status', [], '/w/fronts/acme', undefined, '/w/fronts/acme/out', [], fakeDisk(ACME_DISK, ACME_LINKS))).toContain('lands at /w/fronts/globex/sub on disk')
  expect(shellRefusal('controller', 'git status', [], '/w/fronts/acme', undefined, '/w/fronts/acme/sub', [], fakeDisk(ACME_DISK, ACME_LINKS))).toBeUndefined()
  expect(toolRefusal('controller', 'Bash', { command: 'git -C /w/fronts/acme/out/.. status' }, [], '/w/fronts/acme', undefined, undefined, [], undefined, fakeDisk(ACME_DISK, ACME_LINKS))).toContain('lands at /w/fronts/globex on disk')
})

test('a pin to a folder that is not there, or whose resolver throws, is refused', () => {
  expect(AS_TEXT('git -C /w/fronts/acme/ghost status')).toBeUndefined()
  expect(LANDS('git -C /w/fronts/acme/ghost status')).toContain('/w/fronts/acme/ghost cannot be resolved on disk')
  expect(LANDS('cd /w/fronts/acme/ghost && git status')).toContain('/w/fronts/acme/ghost cannot be resolved on disk')
  // A resolver that fails for everything fails closed, scope included.
  const broken: PathResolver = () => { throw new Error('EIO') }
  expect(LANDS('git -C /w/fronts/acme/sub status', broken)).toContain('cannot be resolved on disk')
  expect(LANDS('cd /w/fronts/acme && gh pr list', broken)).toContain('cannot be resolved on disk')
  // A scope that is not on the disk refuses every pin, in-scope text or not.
  expect(LANDS('git -C /w/fronts/acme/sub status', fakeDisk(['/w/fronts/acme/sub']))).toContain('cannot be resolved on disk')
})

test('a pin inside the console directory, and in a registered sibling worktree, still passes with the resolver', () => {
  expect(LANDS('git -C /w/fronts/acme status')).toBeUndefined()
  expect(LANDS('git -C /w/fronts/acme/sub log')).toBeUndefined()
  expect(LANDS('git -C /w/fronts/acme/sub/.. log')).toBeUndefined()
  expect(LANDS('cd /w/fronts/acme && cd sub && git status')).toBeUndefined()
  expect(LANDS('cd /w/fronts/acme && gh pr checks 3')).toBeUndefined()
  expect(LANDS('git -C /w/fronts/acme-wt status')).toBeUndefined()
  expect(LANDS('cd /w/fronts/acme-wt/src && git status')).toBeUndefined()
  // Another front, and a folder beside the repo that no worktree list names, stay refused as text.
  expect(LANDS('git -C /w/fronts/globex status')).toContain('outside your console')
  expect(LANDS('git -C /w/fronts/acme-wt status', fakeDisk(ACME_DISK, ACME_LINKS), [])).toContain('outside your console')
  // The invariant: a call with no resolver is judged as before.
  expect(AS_TEXT('git -C /w/fronts/acme/sub status')).toBeUndefined()
})

test('the scope root and the worktrees are resolved like the pin: a console under a linked temp folder is not refused', () => {
  // macOS keeps /tmp at /private/tmp: the pin resolves there, so a scope compared unresolved would refuse every call.
  const folders = ['/private/tmp', '/private/tmp/w', '/private/tmp/w/acme', '/private/tmp/w/acme/sub', '/private/tmp/w/acme-wt', '/private/tmp/w/globex', '/private/tmp/w/globex/sub']
  const links = { '/tmp': '/private/tmp', '/private/tmp/w/acme/out': '/private/tmp/w/globex/sub' }
  const disk = fakeDisk(folders, links)
  const T = (cmd: string) => shellRefusal('controller', cmd, [], '/tmp/w/acme', { home: '/tmp/w', fronts: ['acme', 'globex'] }, undefined, ['/tmp/w/acme-wt'], disk)
  expect(T('git -C /tmp/w/acme status')).toBeUndefined()
  expect(T('cd /tmp/w/acme/sub && git status')).toBeUndefined()
  expect(T('git -C /tmp/w/acme-wt status')).toBeUndefined()
  expect(T('git -C /tmp/w/acme/out status')).toContain('lands at /private/tmp/w/globex/sub on disk')
  expect(T('git -C /tmp/w/acme/out/.. status')).toContain('lands at /private/tmp/w/globex on disk')
  // The same console under the resolved spelling is judged the same.
  expect(shellRefusal('controller', 'git -C /private/tmp/w/acme status', [], '/private/tmp/w/acme', { home: '/private/tmp/w', fronts: ['acme'] }, undefined, [], disk)).toBeUndefined()
})

test('a -C is a pin only among git\'s global options: after the subcommand it is the subcommand\'s own option', () => {
  expect(unpinnedGitGh('git log -C /w/fronts/acme')).toBe(true)
  expect(unpinnedGitGh('git log -C /w/fronts/acme', '/w/fronts/acme')).toBe(false)
  expect(pinnedDir(tokenize('git log -C /w/fronts/acme').commands, 0)).toBeUndefined()
  expect(pinnedDir(tokenize('git -C /w/fronts/acme log -C').commands, 0)).toBe('/w/fronts/acme')
  expect(pinnedDir(tokenize('git --namespace x -C /w/fronts/acme log').commands, 0)).toBe('/w/fronts/acme')
  expect(shellRefusal('controller', 'git log -C /w/fronts/acme', [], '/w/fronts/acme')).toContain('Pin the repo')
  // It was read as a pin before: -C <commit> on a commit, copy detection on a log, with a real pin by cd.
  expect(shellRefusal('controller', 'cd /w/fronts/acme && git commit -C HEAD', [], '/w/fronts/acme')).toBeUndefined()
  expect(shellRefusal('controller', 'cd /w/fronts/acme && git log -C /w/fronts/globex', [], '/w/fronts/acme')).toBeUndefined()
  expect(shellRefusal('controller', 'git -C /w/fronts/globex log -C /w/fronts/acme', [], '/w/fronts/acme')).toContain('outside your console')
  // A second global -C still stops the pin, and one after the subcommand does not count as that second.
  expect(shellRefusal('controller', 'git -C /w/fronts/acme -C /w/fronts/globex status', [], '/w/fronts/acme')).toContain('Pin the repo')
  expect(shellRefusal('controller', 'git -C /w/fronts/acme log -C /w/fronts/globex', [], '/w/fronts/acme')).toBeUndefined()
})

test('the branch script\'s --repo through a link that leaves the console directory is refused', () => {
  const disk = fakeDisk(['/s', '/s/mc', '/s/mc/sub', '/s/other', '/w', '/w/fronts', '/w/fronts/acme'], { '/s/mc/out': '/s/other' })
  const BD = (cmd: string) => shellRefusal('controller', cmd, [], '/s/mc', ACME, undefined, [], disk)
  expect(BS('bash tools/branch.sh feat/x-1-y --repo /s/mc/out')).toBeUndefined()
  expect(BD('bash tools/branch.sh feat/x-1-y --repo /s/mc/out')).toContain('/s/mc/out lands at /s/other on disk')
  expect(BD('bash tools/branch.sh feat/x-1-y --repo /s/mc/sub')).toBeUndefined()
  expect(BD('bash tools/branch.sh feat/x-1-y --repo /s/mc/ghost')).toContain('cannot be resolved on disk')
})

test('a clone folder that is not on disk drops the clone allowance and never refuses a pin in scope', () => {
  // A front with no fronts/<front> folder (research, say): its console is the workspace, its clone home is not there.
  const disk = fakeDisk(['/w', '/w/fronts', '/w/fronts/acme', '/w/fronts/acme/sub', '/w/fronts/globex'])
  const NOHOME: CloneScope = { home: '/w/fronts/research', fronts: ['research'] }
  const H = (cmd: string, scope = '/w/fronts/acme') => shellRefusal('controller', cmd, [], scope, NOHOME, undefined, [], disk)
  expect(H('git -C /w/fronts/acme status')).toBeUndefined()
  expect(H('cd /w/fronts/acme/sub && git status')).toBeUndefined()
  expect(H('cd /w && gh search repos x', '/w')).toBeUndefined()
  expect(shellRefusal('back room', 'cd /w/fronts/acme && git status', [], '/w/fronts/acme', NOHOME, undefined, [], disk)).toBeUndefined()
  // Only the allowance is gone: a pin outside scope, and one through a link, are refused as before.
  expect(H('git -C /w/fronts/globex status')).toContain('outside your console')
  expect(H('git -C /w/fronts/acme/ghost status')).toContain('/w/fronts/acme/ghost cannot be resolved on disk')
})

test('the refusal for a folder that is not there names which folder it is', () => {
  const disk = fakeDisk(['/w', '/w/fronts', '/w/fronts/acme'])
  const own = shellRefusal('controller', 'git -C /w/fronts/acme status', [], '/w/fronts/acme', undefined, undefined, [], fakeDisk(['/w']))
  expect(own).toContain('Your console\'s directory (/w/fronts/acme) cannot be resolved on disk')
  const pin = shellRefusal('controller', 'git -C /w/fronts/acme/new status', [], '/w/fronts/acme', undefined, undefined, [], disk) ?? ''
  expect(pin).toContain('The folder /w/fronts/acme/new cannot be resolved on disk')
  // A line that makes the folder and pins it there was allowed as text; the agent is told to split it.
  expect(pin).toContain('create it in a separate command first')
  expect(shellRefusal('controller', 'mkdir /w/fronts/acme/new && cd /w/fronts/acme/new && git status', [], '/w/fronts/acme', undefined, undefined, [], disk) ?? '').toContain('create it in a separate command first')
})

test('a call earlier on the line that changes the folder a git or gh call is pinned to, or one above it, is refused', () => {
  // x and y exist when the hook runs; what the line makes of them first is what git would find.
  const disk = fakeDisk([...ACME_DISK, '/w/fronts/acme/x', '/w/fronts/acme/y'], ACME_LINKS)
  const S = (cmd: string) => LANDS(cmd, disk)
  // The line swaps the checked folder for a link to another front, three ways.
  expect(S('rm -rf /w/fronts/acme/x && ln -s /w/fronts/globex /w/fronts/acme/x && git -C /w/fronts/acme/x commit -m y')).toContain('rm /w/fronts/acme/x changes the folder your call is pinned to')
  expect(S('rmdir /w/fronts/acme/x && mv /w/fronts/acme/out /w/fronts/acme/x && git -C /w/fronts/acme/x commit -m y')).toContain('rmdir /w/fronts/acme/x changes the folder your call is pinned to')
  expect(S('rmdir /w/fronts/acme/y && ln -s /w/fronts/globex /w/fronts/acme/y && cd /w/fronts/acme/y && git commit -m z')).toContain('changes the folder your call is pinned to')
  // A folder above the pin counts, and a relative operand is taken from the cwd the line has at that command.
  expect(S('rm -rf /w/fronts/acme && git -C /w/fronts/acme/x status')).toContain('rm /w/fronts/acme changes the folder')
  expect(S('rm -rf /w/fronts/acme/x/.. && git -C /w/fronts/acme/x status')).toContain('changes the folder')
  expect(S('cd /w/fronts/acme/x && rm -rf . && git status')).toContain('rm . changes the folder')
  expect(S('cd /w/fronts/acme/x && mv .. /w/elsewhere && git status')).toContain('mv .. changes the folder')
  // Controls: a folder inside the pin, or beside it, is no change to where the pin lands; and with no resolver nothing is added.
  expect(S('cd /w/fronts/acme && rm -rf node_modules && git status')).toBeUndefined()
  expect(S('rm -rf /w/fronts/acme/x/build && git -C /w/fronts/acme/x status')).toBeUndefined()
  expect(S('mv /w/fronts/acme/y/a /w/fronts/acme/y/b && git -C /w/fronts/acme/x status')).toBeUndefined()
  expect(S('rm /tmp/scratch.log && git -C /w/fronts/acme status')).toBeUndefined()
  expect(AS_TEXT('rm -rf /w/fronts/acme/x && ln -s /w/fronts/globex /w/fronts/acme/x && git -C /w/fronts/acme/x commit -m y')).toBeUndefined()
})

// The disk the cwd and fail-closed cases run against: the pin and the folders around it exist when the hook runs.
const SWAP_DISK = fakeDisk([...ACME_DISK, '/w/fronts/acme/x', '/w/fronts/acme/pin', '/w/fronts/acme/other', '/w/fronts/acme/other/deep'], ACME_LINKS)
const SW = (cmd: string) => LANDS(cmd, SWAP_DISK)
const CHANGES = 'changes the folder your call is pinned to'

test('a relative operand of a folder change is taken from the cwd the line has at that command, not from the pin', () => {
  // The cd to the pin comes last, so ../../pin is the pin from where the line is when rm and ln run.
  expect(SW('cd /w/fronts/acme/other/deep && rm -rf ../../pin && ln -s /w/fronts/globex ../../pin && cd /w/fronts/acme/pin && git push origin feat/x')).toContain(CHANGES)
  expect(SW('cd /w/fronts/acme/other/deep && mv ../../pin ../../gone && cd /w/fronts/acme/pin && git status')).toContain(CHANGES)
  // Controls: beside the pin, or inside it, from the same cwd.
  expect(SW('cd /w/fronts/acme/other/deep && rm -rf ../build && cd /w/fronts/acme/pin && git status')).toBeUndefined()
  expect(SW('cd /w/fronts/acme/other/deep && rm -rf ../../pin/build && cd /w/fronts/acme/pin && git status')).toBeUndefined()
  // With no cd on the line the shell is where the scope is, or where the engine says (start).
  expect(SW('rm -rf ../acme/x && git -C /w/fronts/acme/x status')).toContain(CHANGES)
  expect(shellRefusal('controller', 'rm -rf ../x && git -C /w/fronts/acme/x status', [], '/w/fronts/acme', ACME_SCOPE, '/w/fronts/acme/sub', ['/w/fronts/acme-wt'], SWAP_DISK)).toContain(CHANGES)
  // A cwd the guard cannot follow (a subshell, a pipe) refuses a relative operand of a folder change.
  expect(SW('(cd /w/fronts/acme/other/deep && rm -rf ../../pin) && git -C /w/fronts/acme/pin status')).toContain('cannot read')
  expect(SW('cd /w/fronts/acme/other/deep | cat && rm -rf ../../pin && git -C /w/fronts/acme/pin status')).toContain('cannot read')
})

test('a folder change before a pinned call whose operand the guard cannot read refuses, and its option words are skipped', () => {
  // A variable, a glob that could match the pin or a folder above it, and a tilde.
  expect(SW('rm -rf $DIR && git -C /w/fronts/acme/x status')).toContain('cannot read')
  expect(SW('rm -rf "$DIR/x" && git -C /w/fronts/acme/x status')).toContain('cannot read')
  expect(SW('rm -rf /w/fronts/acme/* && git -C /w/fronts/acme/x status')).toContain('cannot read')
  expect(SW('rm -rf *.log && git -C /w/fronts/acme/x status')).toContain('cannot read')
  expect(SW('mv /w/fronts/acme/x* /w/elsewhere && git -C /w/fronts/acme/x status')).toContain('cannot read')
  expect(SW('rm -rf ~/x && git -C /w/fronts/acme/x status')).toContain('cannot read')
  // A glob below the pin, or beside it in another folder, matches nothing that is the pin or above it.
  expect(SW('rm -rf /w/fronts/acme/x/*.tmp && git -C /w/fronts/acme/x status')).toBeUndefined()
  expect(SW('cd /w/fronts/acme/x && rm -rf build/* && git status')).toBeUndefined()
  expect(SW('rm -rf /w/fronts/globex/sub/* && git -C /w/fronts/acme/x status')).toBeUndefined()
  // Option words are skipped: they name no folder.
  expect(SW('rm -rf --one-file-system /w/fronts/acme/x/build && git -C /w/fronts/acme/x status')).toBeUndefined()
  // A command name built from a variable is refused earlier on the line, by VARIABLE_COMMAND (guards.ts, the head check).
  expect(SW('$RM -rf /w/fronts/acme/x && git -C /w/fronts/acme/x status')).toContain('never a command name built from a variable')
})

test('a writer before a pinned call is judged by what it can do to the pin folder, and an unlisted writer fails closed', () => {
  // These can remove, rename or replace the folder, or a folder above it.
  for (const line of [
    'ln -sfn /w/fronts/globex /w/fronts/acme/x',
    'unlink /w/fronts/acme/x',
    'find /w/fronts/acme/x -delete',
    'find /w/fronts/acme -name x -exec rm -rf {} +',
    'rsync -a --delete /w/fronts/globex/ /w/fronts/acme/',
    'tar -x -C /w/fronts/acme -f out.tar',
    'unzip -o out.zip -d /w/fronts/acme',
    'ditto /w/fronts/globex /w/fronts/acme',
    'install -d /w/fronts/acme/..',
    'chmod -R u+w /w/fronts/acme/x',
  ]) expect(`${line} -> ${SW(`${line} && git -C /w/fronts/acme/x status`) ?? 'allowed'}`).toContain(CHANGES)
  // These write into the pin and cannot replace it, so a destination that is the pin or inside it passes: a copy into
  // a folder leaves the folder where it is.
  for (const line of [
    'cp x.txt /w/fronts/acme/x',
    'cp -r /w/fronts/globex/sub /w/fronts/acme/x',
    'rsync -a --delete /w/fronts/globex/ /w/fronts/acme/x/',
    'install -d /w/fronts/acme/x/build',
    'tar -x -C /w/fronts/acme/x -f out.tar',
    'unzip -o out.zip -d /w/fronts/acme/x',
    'ditto /w/fronts/globex /w/fronts/acme/x',
    'find /w/fronts/acme/x -name y',
    'ls /w/fronts/acme/x',
    'cat /w/fronts/acme/x/README.md',
    'mkdir -p /w/fronts/acme/x/build',
    'touch /w/fronts/acme/x/y',
  ]) expect(`${line} -> ${SW(`${line} && git -C /w/fronts/acme/x status`) ?? 'allowed'}`).toBe(`${line} -> allowed`)
  expect(SW('cd /w/fronts/acme/x && cp x.txt . && git add x.txt')).toBeUndefined()
  expect(SW('cd /w/fronts/acme/x && ls . && git status')).toBeUndefined()
})

test('a path carried inside an option word of a folder change is read, and an option it cannot read refuses', () => {
  const A = '/w/fronts/acme'
  // The only path above the pin is the option's value: fused (-C/x, -d/x), after an = (--target-directory=/x), or both.
  expect(SW(`tar -x --overwrite -C${A} -f /out/evil.tar && cd ${A}/pin && git push origin feat/x`)).toContain(CHANGES)
  // (The rm of <pin>/.git in the review's wording is refused upstream, since an operand naming git is a git word through rm.)
  expect(SW(`rm -rf ${A}/pin/.git; ln -s --target-directory=${A} /out/pin && cd ${A}/pin && git push origin feat/x`)).toContain('not through rm')
  expect(SW(`rm -rf ${A}/pin/build; ln -s --target-directory=${A} /out/pin && cd ${A}/pin && git push origin feat/x`)).toContain(CHANGES)
  expect(SW(`install -d --target-directory=${A} x && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`unzip -d${A} /out/a.zip && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`cp -rt${A} /out/a && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`mv -t${A} /out/a && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`rsync -a --temp-dir=${A} /out/ ${A}/pin/ && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`rsync -a -T${A} /out/ ${A}/pin/ && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`ln -sfn --target-directory=${A}/pin /out/x && git -C ${A}/pin status`)).toContain(CHANGES)
  // The same values as a separate word were read already; an option word with a variable or a value it does not parse refuses by name.
  expect(SW(`tar -x -C ${A} -f /out/a.tar && git -C ${A}/pin status`)).toContain(CHANGES)
  expect(SW(`rm -rf -C${A}/pin/build && git -C ${A}/pin status`)).toContain('is an option the guard cannot read')
  expect(SW(`rm -rf -C${A}/pin/build && git -C ${A}/pin status`)).toContain('rm -C/w/fronts/acme/pin/build')
  expect(SW(`rm -$FLAGS ${A}/pin/build && git -C ${A}/pin status`)).toContain('rm -$FLAGS is an option the guard cannot read')
  expect(SW(`ln -s --weird/x /out/a ${A}/pin/l && git -C ${A}/pin status`)).toContain('ln --weird/x is an option the guard cannot read')
  // Controls: a value inside the pin, or one that is not a folder on the pin's way, stays allowed.
  expect(SW(`cd ${A}/pin && cp -p x.txt . && git add x.txt`)).toBeUndefined()
  expect(SW(`tar -x -f /out/a.tar -C ${A}/pin/sub && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`tar -x -f /out/a.tar -C${A}/pin/sub && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`tar -x --directory=${A}/pin/sub -f /out/a.tar && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`cp -t${A}/pin x.txt && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`rsync -a --files-from=/out/list --temp-dir=${A}/pin/tmp /out/ ${A}/pin/ && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`cp --backup=numbered x.txt ${A}/pin && git -C ${A}/pin status`)).toBeUndefined()
  expect(SW(`rm -rf --one-file-system ${A}/pin/build && git -C ${A}/pin status`)).toBeUndefined()
})

// ---- the task output rule follows a relative path and a link (MC-218) ----
// MC-159 read text only, so a relative spelling from a folder the line had moved to, or a path through a link in the
// console's directory, reached the links although the absolute spelling was refused. Each case below was allowed before
// the rule read the folder the line is in and where a path lands on disk.

const TEMP_UID = SESSION.split('/')[3] as string
const REACH_FOLDERS = [
  ...ACME_DISK, '/private', '/private/tmp', `/private/tmp/${TEMP_UID}`, `/private/tmp/${TEMP_UID}/-Users-x-proj`, SESSION, `${SESSION}/scratchpad`, `${SESSION}/tasks`, '/private/tmp/other', '/w/fronts/acme/docs',
]
// `t` is a link in the console's directory to the system temp folder, which macOS also reaches as /tmp.
const REACH_DISK = fakeDisk(REACH_FOLDERS, { ...ACME_LINKS, '/w/fronts/acme/t': '/private/tmp', '/tmp': '/private/tmp' })
const SESSION_ID = SESSION.split('/')[5] as string
// `null` is a guard with no resolver, which reads text only.
const REACH = (cmd: string, disk: PathResolver | null = REACH_DISK) => shellRefusal('controller', cmd, [], '/w/fronts/acme', ACME_SCOPE, undefined, [], disk ?? undefined)
const REACH_TOOL = (tool: string, input: unknown, disk: PathResolver | null = REACH_DISK) => toolRefusal('controller', tool, input, [], '/w/fronts/acme', ACME_SCOPE, undefined, [], undefined, disk ?? undefined) ?? 'allowed'

test('a task output link is refused when a relative path from a folder the line cd\'d to reaches it', () => {
  const bad: string[] = []
  for (const cmd of [
    `cd /private/tmp && cat ${TEMP_UID}/*/*/tasks/*`,
    `cd /private && cd tmp/${TEMP_UID} && cat */*/tasks/*`,
    `cd /tmp && cat ${TEMP_UID}/-Users-x-proj/*/tasks/${TASK_ID}.output`,
    `cd /private/tmp/${TEMP_UID} && ls -R .`,
    `cd /private/tmp && ls ${TEMP_UID}`,
    `cd ${SESSION}/scratchpad && cat ../tasks/*`,
    `cd ${SESSION}/scratchpad && ls ..`,
    // The folder cannot be followed (a subshell, a loop), so a relative path is read from the temp folder too.
    `(cd /private/tmp; cat ${TEMP_UID}/*/*/tasks/*)`,
    `for d in /private/tmp; do cd $d; cat ${TEMP_UID}/*/*/tasks/*; done`,
    // The absolute spelling stays refused (control).
    `cat /private/tmp/${TEMP_UID}/-Users-x-proj/${SESSION_ID}/tasks/${TASK_ID}.output`,
  ]) {
    const got = REACH(cmd) ?? 'allowed'
    if (!got.includes(TASK_NOTICE)) bad.push(`${cmd} -> ${got}`)
  }
  expect(bad).toEqual([])
})

test('a task output link is refused when the path to it runs through a link on disk, and only the disk shows it', () => {
  const bad: string[] = []
  const through = [
    `cat /w/fronts/acme/t/${TEMP_UID}/*/*/tasks/*`,
    `ls /w/fronts/acme/t/${TEMP_UID}`,
    `cd /w/fronts/acme/t && cat ${TEMP_UID}/*/*/tasks/*`,
    `cat /w/fronts/acme/sub/../t/${TEMP_UID}/*/*/tasks/*`,
  ]
  for (const cmd of through) {
    const got = REACH(cmd) ?? 'allowed'
    if (!got.includes(TASK_NOTICE)) bad.push(`${cmd} -> ${got}`)
    // The instrument: the same line is allowed to a guard that cannot ask the disk, so the refusal came from the disk.
    if (REACH(cmd, null) !== undefined) bad.push(`${cmd} is refused without a resolver, so it proves nothing about the disk`)
  }
  // A link spelled out to its last name is the text's own (tasks/<id>.output): refused with or without the disk.
  expect(REACH(`cat /w/fronts/acme/t/${TEMP_UID}/-Users-x-proj/${SESSION_ID}/tasks/${TASK_ID}.output`, null)).toContain(TASK_NOTICE)
  expect(bad).toEqual([])
})

test('the Read, Grep and Glob tools are refused a task output link by a relative path, a link or a pattern from the temp folder', () => {
  const L = `/w/fronts/acme/t/${TEMP_UID}`
  const bad: string[] = []
  const refused = (label: string, got: string) => { if (!got.includes(TASK_NOTICE)) bad.push(`${label} -> ${got}`) }
  refused('Read through a link', REACH_TOOL('Read', { file_path: `${L}/-Users-x-proj/${SESSION_ID}/tasks/${TASK_ID}.output` }))
  refused('Grep through a link', REACH_TOOL('Grep', { pattern: '.', path: `${L}/-Users-x-proj/${SESSION_ID}/tasks` }))
  refused('Glob through a link', REACH_TOOL('Glob', { pattern: '**/*', path: L }))
  refused('Glob pattern from the temp folder', REACH_TOOL('Glob', { pattern: `${TEMP_UID}/*/*/tasks/*`, path: '/private/tmp' }))
  refused('Grep glob from the temp folder', REACH_TOOL('Grep', { pattern: 'x', path: '/private/tmp', glob: `${TEMP_UID}/*/*/tasks/*` }))
  refused('Glob pattern through a link', REACH_TOOL('Glob', { pattern: `${TEMP_UID}/*/*/tasks/*`, path: '/w/fronts/acme/t' }))
  // The same tool, from the folder the agent is in (start): a relative path is read from there.
  refused('Read relative from the temp folder', toolRefusal('controller', 'Read', { file_path: `${TEMP_UID}/-Users-x-proj/${SESSION_ID}/tasks/${TASK_ID}.output` }, [], '/w/fronts/acme', ACME_SCOPE, '/private/tmp', [], undefined, REACH_DISK) ?? 'allowed')
  refused('absolute control', REACH_TOOL('Read', { file_path: `${SESSION}/tasks/${TASK_ID}.output` }))
  expect(bad).toEqual([])
})

test('unrelated files in the temp folder, the scratchpad and a link to the temp folder are still allowed (control)', () => {
  const bad: string[] = []
  for (const cmd of [
    'cd /private/tmp && cat notes.txt', 'cat /private/tmp/notes.txt', 'cd /private/tmp && ls other', 'ls /w/fronts/acme/t', 'cat /w/fronts/acme/t/notes.txt', 'cat /w/fronts/acme/t/other/x',
    `cd ${SESSION}/scratchpad && cat out.md`, `cd ${SESSION}/scratchpad && ls . ./a/b`, 'cat /w/fronts/acme/docs/x.md', 'cat README.md', 'cd /w/fronts/acme/sub && cat ../docs/x.md && ls',
    'cd /private/tmp && ls claude-notes.md', 'cat src/tasks/notes.output.md',
  ]) {
    const got = REACH(cmd) ?? 'allowed'
    if (got !== 'allowed') bad.push(`${cmd} -> ${got}`)
  }
  for (const [tool, input] of [
    ['Read', { file_path: '/private/tmp/notes.txt' }], ['Read', { file_path: 'README.md' }], ['Grep', { pattern: 'x', path: '/w/fronts/acme/t', glob: 'other/*' }],
    ['Glob', { pattern: '*.md', path: '/private/tmp' }], ['Glob', { pattern: '**/*', path: `${SESSION}/scratchpad` }], ['Read', { file_path: `${SESSION}/scratchpad/out.md` }],
  ] as [string, unknown][]) {
    const got = REACH_TOOL(tool, input)
    if (got !== 'allowed') bad.push(`${tool} ${JSON.stringify(input)} -> ${got}`)
  }
  expect(bad).toEqual([])
})

test('an Edit or Write is judged by the path it acts on, not by text that names a task output link', () => {
  const NAMES = `the links are tasks/${TASK_ID}.output under the session folder`
  const doc = '/w/fronts/acme/tools/README.md'
  // Allowed: the path is a README, the text only names a link.
  expect(REACH_TOOL('Edit', { file_path: doc, old_string: 'a', new_string: NAMES })).toBe('allowed')
  expect(REACH_TOOL('Write', { file_path: doc, content: NAMES })).toBe('allowed')
  expect(REACH_TOOL('MultiEdit', { file_path: doc, edits: [{ old_string: 'a', new_string: NAMES }] })).toBe('allowed')
  expect(REACH_TOOL('Edit', { file_path: doc, old_string: `${SESSION}/tasks/${TASK_ID}.output`, new_string: 'x' })).toBe('allowed')
  // Refused: the path is a link, by its spelling, relative from where the agent is, and through a link on disk.
  expect(REACH_TOOL('Edit', { file_path: `${SESSION}/tasks/${TASK_ID}.output`, old_string: 'a', new_string: 'b' })).toContain(TASK_NOTICE)
  expect(REACH_TOOL('Write', { file_path: `../tasks/${TASK_ID}.output`, content: 'x' })).toContain(TASK_NOTICE)
  expect(REACH_TOOL('Write', { file_path: `/w/fronts/acme/t/${TEMP_UID}/-Users-x-proj/${SESSION_ID}/tasks/${TASK_ID}.output`, content: 'x' })).toContain(TASK_NOTICE)
  expect(REACH_TOOL('NotebookEdit', { notebook_path: `${SESSION}/tasks/${TASK_ID}.output`, new_source: 'x' })).toContain(TASK_NOTICE)
  // A brief is text with no path: it stays refused wherever it names a link.
  expect(REACH_TOOL('Agent', { description: 'review', prompt: `Read ${SESSION}/tasks/${TASK_ID}.output.`, subagent_type: 'general-purpose' })).toContain(TASK_NOTICE)
})

// ---- awk, sed and xargs are not folder-safe on a line with a pinned git call (MC-218) ----
// MC-149 let them stand before the call as readers; awk runs `system`, sed runs `e`, and xargs runs what it is given.

test('awk, sed and xargs that run a program refuse before a pinned git call, and the ordinary reads stay allowed', () => {
  const PIN = 'git -C /w/fronts/acme/pin status'
  const WHY = 'which the guard cannot read'
  for (const cmd of [
    `awk 'BEGIN{system("rm -rf /w/fronts/acme/pin; ln -s /etc /w/fronts/acme/pin")}' && ${PIN}`,
    `awk 'BEGIN{system("ln -s /etc /w/fronts/acme/pin")}' /dev/null && ${PIN}`,
    `awk '{print | "sh"}' f && ${PIN}`,
    `awk 'BEGIN{"ls" | getline x}' && ${PIN}`,
    `awk -f prog.awk f && ${PIN}`,
    `gawk -i inplace '{print}' f && ${PIN}`,
    `sed 's/x/y/e' f && ${PIN}`,
    `sed '1e ln -s /etc /w/fronts/acme/pin' f && ${PIN}`,
    `sed -n '/a/e echo' f && ${PIN}`,
    `echo /w/fronts/acme/pin | xargs ln -sfn /etc && ${PIN}`,
    `echo /w/fronts/acme/pin | xargs -n 1 rm -rf && ${PIN}`,
    `echo x | xargs -I {} chmod -R 777 {} && ${PIN}`,
    `echo x | xargs sed 's/x/y/e' && ${PIN}`,
  ]) {
    expect(`${cmd} -> ${SW(cmd) ?? 'allowed'}`).toContain(WHY)
  }
  // Controls: the same programs reading, and the plain folder changes that were refused already.
  for (const cmd of [
    `awk '{print}' notes.txt && ${PIN}`, `awk -F'|' '{print $1}' notes.txt && ${PIN}`, `awk '$1=="a"||$2=="b"' notes.txt && ${PIN}`, `awk 'NR==2{print $3}' notes.txt && ${PIN}`,
    `sed -n 1,5p notes.txt && ${PIN}`, `sed 's/a/b/' notes.txt && ${PIN}`, `sed -n '/^status/p' notes.txt && ${PIN}`, `sed -i '' 's/a/b/' notes.txt && ${PIN}`,
    `git -C /w/fronts/acme/pin ls-files | xargs grep -l x && ${PIN}`, `echo a b | xargs -n 1 echo && ${PIN}`, `ls | xargs -I {} cat {} && ${PIN}`, `echo | xargs && ${PIN}`,
  ]) {
    expect(`${cmd} -> ${SW(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
  expect(SW(`rm -rf /w/fronts/acme/pin && ${PIN}`)).toContain(CHANGES)
})

// ---- the token ledger reads session logs across profiles (MC-218) ----

test('a fleet agent is refused tools/token-ledger.mjs by name, in any spelling of the command, and a message naming it is allowed', () => {
  const NAMED = 'token-ledger.mjs reads Claude session logs across every profile'
  for (const cmd of [
    'node tools/token-ledger.mjs 0a0a0a0a --json', 'MCLEDGER_PROJECTS=/tmp/p node tools/token-ledger.mjs 0a0a0a0a', 'cd tools && node ./token-ledger.mjs', "node tools/token-led''ger.mjs x",
    'bun tools/token-ledger.mjs', 'cat tools/token-ledger.mjs | node', 'node /w/fronts/acme/tools/token-ledger.mjs --prices x.json',
  ]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(NAMED)
    expect(`${cmd} -> ${B(cmd) ?? 'allowed'}`).toContain(NAMED)
  }
  // Controls: its test file and another tool are other names, and a commit may name the file in its message.
  expect(C('bun test tools/tests/token-ledger.tests.mjs')).toBeUndefined()
  expect(C('node tools/token-lint.mjs')).toBeUndefined()
  expect(C('git -C /w/fronts/acme/api commit -m "document tools/token-ledger.mjs"')).toBeUndefined()
})

// ---- exec is a runner, never the head (MC-218) ----

test('exec is skipped as a runner, so no command is ever headed by it, and the lines that name it are judged as before', () => {
  for (const line of ['exec ls', 'exec -a name ls', 'exec git status', 'exec exec ls']) {
    const [only] = tokenize(line).commands
    expect(`${line} -> ${headOf(only as Parameters<typeof headOf>[0]).head?.text}`).not.toBe(`${line} -> exec`)
  }
  expect(headOf(tokenize('exec').commands[0] as Parameters<typeof headOf>[0]).head).toBeUndefined()
  // exec still stands as the runner on a line that names git or the branch script.
  expect(C(`X='git -C /w/fronts/acme/api push origin main'; exec ls sh`)).toContain('never through exec')
  expect(B('cat tools/branch.sh && exec ls')).toContain('must name the script itself')
  expect(C('git -C /w/fronts/acme/api status && xargs exec ls')).toContain('never through xargs')
})

// ---- the task output rule, second round (MC-218) ----
// Each refusal below was allowed before: a path the disk was never asked about, a link made on the line that then reads
// it, an expansion above the session folder, the temp folder walked by a recursive reader, a sed script written another
// way, and the token ledger named by a glob. The controls beside them stay allowed.

const AT = (cmd: string, disk: PathResolver | null = REACH_DISK) => REACH(cmd, disk) ?? 'allowed'
/** The lines among `cmds` that are not refused as a task output link, each with what it got. */
const notRefused = (cmds: string[], disk: PathResolver | null = REACH_DISK) => cmds.filter(c => !AT(c, disk).includes(TASK_NOTICE)).map(c => `${c} -> ${AT(c, disk)}`)
/** The lines among `cmds` that are refused for any reason, each with the reason. */
const refusedAny = (cmds: string[]) => cmds.filter(c => AT(c) !== 'allowed').map(c => `${c} -> ${AT(c)}`)

test('a path the disk was never asked about is refused, and a path the disk answered as not there keeps its parent fallback', () => {
  const never: PathResolver = path => { throw new PathNotAnswered(`${path} was never asked of the disk`) }
  // No answer, so no judgement: a read of an ordinary file, a Read call and a read through a link are all refused.
  expect(AT('cat /w/fronts/acme/docs/x.md', never)).toContain(TASK_NOTICE)
  expect(AT(`cat /w/fronts/acme/t/${TEMP_UID}/*/*/tasks/*`, never)).toContain(TASK_NOTICE)
  expect(REACH_TOOL('Read', { file_path: '/w/fronts/acme/docs/x.md' }, never)).toContain(TASK_NOTICE)
  // Answered as not there: the last name is judged from the folder that holds it, which still reaches the links by a link on the way.
  expect(AT('cat /w/fronts/acme/docs/missing.md')).toBe('allowed')
  expect(AT(`cat /w/fronts/acme/t/${TEMP_UID}/ghost`)).toContain(TASK_NOTICE)
  // The instrument: the same line is allowed to a guard with no resolver, so the refusal came from the disk's answer.
  expect(AT(`cat /w/fronts/acme/t/${TEMP_UID}/ghost`, null)).toBe('allowed')
})

test('a link made on the line is refused by its source, since the disk is asked before the line\'s own ln runs', () => {
  const U = `/w/fronts/acme/u/${TEMP_UID}/*/*/tasks/*`
  expect(notRefused([
    // The source is the temp folder, or a folder above it, or the folder holding the links, by any name, and the read comes after.
    `ln -s /private/tmp /w/fronts/acme/u && cat ${U}`,
    `ln -s /private/tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `ln -sfn /tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `ln -s /private u && cat u/tmp/${TEMP_UID}/*/*/tasks/*`,
    `ln -s / u && cat u/private/tmp/${TEMP_UID}/*/*/tasks/*`,
    `ln -s /private/tmp/${TEMP_UID} u && cat u/*/*/tasks/*`,
    `ln -s /private//tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    // Alone, with nothing read: the link itself is what is refused.
    'ln -s /private/tmp u',
    'ln -s /tmp /w/fronts/acme/docs/u',
    // A relative source is read from the shell's folder and from the folder the link is made in.
    'ln -s ../../../private/tmp u',
    'cd /w/fronts/acme/docs && ln -s ../../../../private/tmp u',
    'ln -s ../../../../private/tmp docs/u',
    // A source that is a link on disk to the temp folder, which only the disk shows.
    `ln -s /w/fronts/acme/t u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `mv /w/fronts/acme/t u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `cp -R /w/fronts/acme/t u && cat u/${TEMP_UID}/*/*/tasks/*`,
    // The other link makers: cp -s and cp -l (GNU), install -l, a made folder first, a link of a link.
    `cp -s /private/tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `cp -l /private/tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `install -l s /private/tmp u && cat u/${TEMP_UID}/*/*/tasks/*`,
    `mkdir -p d && ln -s /private/tmp d/u && cat d/u/${TEMP_UID}/*/*/tasks/*`,
    // A source the guard cannot read is not one it can clear.
    `T=/private/tmp; ln -s $T u && cat u/${TEMP_UID}/*/*/tasks/*`,
  ])).toEqual([])
  // Controls: links and moves among ordinary files, the scratchpad and files in the temp folder.
  expect(refusedAny([
    'ln -s /w/fronts/acme/docs link', 'ln -sf README.md readme', 'ln -s ../docs/x.md x.md', `ln -s ${SESSION}/scratchpad/out.md out.md`, 'ln -s /private/tmp/notes.txt notes',
    'cp /private/tmp/notes.txt .', 'mv /private/tmp/old.txt /private/tmp/new.txt', 'cp -R /w/fronts/acme/docs /w/fronts/acme/docs2', 'mv /w/fronts/acme/docs x',
  ])).toEqual([])
})

test('an expansion above the session folder is refused when the shape that follows is the links\'', () => {
  expect(notRefused([
    `T=/private/tmp; cat $T/${TEMP_UID}/*/*/tasks/*`,
    `cat $T/${TEMP_UID}/*/*/tasks/*`,
    `cat /private/tm?/${TEMP_UID}/*/*/tasks/*`,
    `cat /private/{tmp,x}/${TEMP_UID}/*/*/tasks/*`,
    `cat /{private,x}/tmp/${TEMP_UID}/*/*/tasks/*`,
    `cat /private/tmp/*/*/*/tasks/*`,
    `cat /private/tmp/c*/*/*/tasks/*`,
    `cat /private/tmp/**/tasks/*`,
    `cat /*/${TEMP_UID}/*/*/tasks/*`,
    `cat /p*/t*/${TEMP_UID}/*/*/tasks/*`,
    `cat /private/$T/${TEMP_UID}/*/*/tasks/*`,
    // A word that starts with an expansion, by the shape of its tail.
    `cat */${TEMP_UID}/proj/sess/tasks/x`,
    'cat */*/tasks/*.output',
    'cat $D/proj/sess/tasks/a.output',
    // The folder the shell is in moved by env -C or by a cd to a glob, then a relative word.
    `env -C /private/tmp cat ${TEMP_UID}/*/*/tasks/*`,
    `env --chdir=/private/tmp cat ${TEMP_UID}/*/*/tasks/*`,
    `env -u HOME -C /private/tmp cat ${TEMP_UID}/*/*/tasks/*`,
    `FOO=1 env -C /private/tmp cat ${TEMP_UID}/*/*/tasks/*`,
    // A word named env after the program is an argument: it moves nothing, so the relative word is still read from where the shell is.
    `cd /private/tmp && cat env -C /w/fronts/acme/docs ${TEMP_UID}/*/*/tasks/*`,
    'cd /private/tmp && cd claude-*',
    'cd /private/tmp && cd c* && cat */*/tasks/*',
    'cd /private/tm? && cat */*/*/tasks/*',
  ])).toEqual([])
  // Controls: ordinary globs, variables and the scratchpad's own, and a word that merely starts with an expansion.
  expect(refusedAny([
    'ls /usr/*/bin', 'cat src/**/*.ts', 'cat $HOME/.config/*', 'cat $T/*.log', 'ls /tmp/*.log', 'cat /private/tmp/*.txt', 'ls /private/tmp/notes-*', 'cat /*/docs',
    `cat ${SESSION}/scratchpad/*`, `cat ${SESSION}/scratchpad/**/*.md`, 'cat $X/a/b', 'ls *', 'cat */x/y', 'for f in *.md; do cat $f; done', 'cat /w/fronts/acme/*/tasks.md',
    `env -C /w/fronts/acme/docs cat ${TEMP_UID}-notes.md`, 'cd /w/fronts/acme/docs && cat *',
  ])).toEqual([])
})

test('the root, /private, /tmp and /private/tmp named to a recursive reader, a copier or an archiver are refused, and an ordinary reader may name them', () => {
  expect(notRefused([
    'find /private/tmp -exec cat {} +', 'find /tmp -name x', 'find / -name x', 'find /private -type l', 'find -L /tmp -name x',
    'tar -chf x.tar /private/tmp', 'tar -cf x.tar /tmp', 'zip -r a.zip /tmp', 'cp -RL /private/tmp d', 'cp -R /tmp d', 'rsync -a /private/tmp/ d/', 'ditto /tmp d',
    'rg -L foo /private/tmp', 'rg foo /tmp', 'rg foo /', 'rg foo /private', 'grep -r foo /tmp', 'grep -R foo /private/tmp', 'grep -rn foo /', 'grep --recursive foo /tmp', 'egrep -r foo /private',
    'ls -R /tmp', 'ls -lR /private/tmp', 'tree /tmp',
    // By an expansion that can be one of them, and by where the path lands on disk.
    'find /tm? -name x', 'find /* -name x', 'rg foo /private/tm?', 'grep -r foo /{tmp,x}', 'rg -L foo /w/fronts/acme/t', 'grep -r foo /w/fronts/acme/t', 'tar -chf x.tar /w/fronts/acme/t',
    // A call that names no folder walks the one the shell is in.
    'cd /private/tmp && find . -name x', 'cd /tmp && rg foo', 'cd /private && grep -r foo .', 'cd /tmp && find', 'cd /private/tmp && tree',
  ])).toEqual([])
  // Controls: an ordinary reader names the folder, a recursive reader names a file or a folder below it, and a plain grep reads a file.
  expect(refusedAny([
    'ls /tmp', 'ls /private', 'ls /', 'cat /tmp/notes.txt', 'grep foo /tmp/notes.txt', 'grep foo /tmp/a.txt /tmp/b.txt', 'cp /tmp/notes.txt .', 'cd /tmp && ls', 'cd /tmp && cat notes.txt',
    'grep -r foo /w/fronts/acme/docs', 'rg foo /w/fronts/acme/docs', 'find /w/fronts/acme -name x', 'find /usr/local -name x', 'find . -name x', `rg foo ${SESSION}/scratchpad`,
    'tar -cf x.tar docs', 'zip -r a.zip docs', 'ls -R docs', 'tree docs', 'rg foo', 'grep -r foo docs', 'cd /w/fronts/acme/docs && find . -name x', 'rsync -a docs/ /w/fronts/acme/docs2/',
    'cat /w/fronts/acme/t/notes.txt', 'grep foo /w/fronts/acme/t/notes.txt',
  ])).toEqual([])
})

test('a sed script written as a file, as -e, as --expression or in a cluster is judged as the inline script is', () => {
  const PIN = 'git -C /w/fronts/acme/pin status'
  const WHY = 'which the guard cannot read'
  for (const cmd of [
    `sed -f script.sed f && ${PIN}`, `sed --file=script.sed f && ${PIN}`, `sed --file script.sed f && ${PIN}`, `sed -nf script.sed f && ${PIN}`, `sed -n -f script.sed f && ${PIN}`,
    `sed -e '1e date' f && ${PIN}`, `sed -e1e f && ${PIN}`, `sed -e'1e date' f && ${PIN}`, `sed --expression='1e date' f && ${PIN}`, `sed --expression=1e f && ${PIN}`,
    `sed --expression '1e date' f && ${PIN}`, `sed -ne '1e date' f && ${PIN}`, `sed -ne1e f && ${PIN}`, `sed -e 's/a/b/' -e '2e date' f && ${PIN}`, `sed -e 's/x/y/e' f && ${PIN}`,
    `sed --expression='s/x/y/e' f && ${PIN}`, `sed -s -f script.sed f && ${PIN}`, `sed $X f && ${PIN}`,
  ]) expect(`${cmd} -> ${SW(cmd) ?? 'allowed'}`).toContain(WHY)
  // Controls: the same options carrying a script that only edits text.
  for (const cmd of [
    `sed -n -e 1,5p f && ${PIN}`, `sed -e 's/a/b/' -e 's/c/d/' f && ${PIN}`, `sed --expression=s/a/b/ f && ${PIN}`, `sed --expression 's/a/b/' f && ${PIN}`, `sed -ne 's/a/b/p' f && ${PIN}`,
    `sed -i.bak -e s/a/b/ f && ${PIN}`, `sed -E 's/(a)/b/' f && ${PIN}`, `sed --in-place=.bak 's/a/b/' f && ${PIN}`, `sed -n '/^status/p' f && ${PIN}`, `sed -e '/e/d' f && ${PIN}`,
    `sed -e 's/exec/run/' f && ${PIN}`,
  ]) expect(`${cmd} -> ${SW(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
})

test('the token ledger is refused by a glob, a bracket or a brace that names it, as it is by its name', () => {
  const NAMED = 'token-ledger.mjs reads Claude session logs across every profile'
  for (const cmd of [
    'node tools/token-l*.mjs', 'node tools/token-ledger.m?s', 'node tools/token-led[g]er.mjs', 'node tools/token-{ledger,x}.mjs', 'node tools/token-{a,ledger}.mjs 0a0a', 'node tools/token-ledger.{mjs,x}',
    'bun tools/token-l??ger.mjs', 'node tools/to*ken-ledger.mjs', 'cat tools/token-l*.mjs | node', 'cd tools && node ./token-l*',
  ]) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toContain(NAMED)
    expect(`${cmd} -> ${B(cmd) ?? 'allowed'}`).toContain(NAMED)
  }
  // Controls: other names the same glob shapes spell, and a quoted star that is no glob.
  for (const cmd of ['node tools/token-lint.mjs', 'ls tools/token-l*.py', 'bun test tools/tests/token-l*.tests.mjs', 'node tools/token-{lint,x}.mjs', 'ls tools/*.sh', "echo 'token-l*.mjs'", 'node tools/leak-{guard,sweep}.js']) {
    expect(`${cmd} -> ${C(cmd) ?? 'allowed'}`).toBe(`${cmd} -> allowed`)
  }
})

test('a relative word is read from the folder the fleet follows the shell to when the call is not pinned', () => {
  const read = (cmd: string, shellDir?: string) => toolRefusal('controller', 'Bash', { command: cmd }, [], '/w/fronts/acme', ACME_SCOPE, undefined, [], undefined, REACH_DISK, shellDir) ?? 'allowed'
  const cmd = `cat ${TEMP_UID}/*/*/tasks/*`
  // The shell is in the temp folder (an earlier call cd'd there): the relative word reaches the links from it.
  expect(read(cmd, '/private/tmp')).toContain(TASK_NOTICE)
  // Controls: the same word from the console's folder, from a folder the fleet does not follow, and a pinned git call.
  expect(read(cmd)).toBe('allowed')
  expect(read(cmd, '/w/fronts/acme/docs')).toBe('allowed')
  expect(read('git status', '/private/tmp')).toContain('Pin the repo')
})

// ---- the temp folder under its other macOS names, and more walkers (MC-218) ----
// macOS reaches one folder as /private/tmp, as /System/Volumes/Data/private/tmp, as /.nofollow/private/tmp, as
// /.resolve/<n>/private/tmp and by file id as /.vol/<device>/<inode>. The views the rule reads drop the first three
// (any case, any order) and a fleet agent may not name the last.

// A link in the console's folder to the data volume's own spelling of the temp folder.
const ALIAS_DISK = fakeDisk([...REACH_FOLDERS, '/System/Volumes/Data/private/tmp'], { ...ACME_LINKS, '/w/fronts/acme/t': '/private/tmp', '/w/fronts/acme/t2': '/System/Volumes/Data/private/tmp' })
const DATA = '/System/Volumes/Data'

test('the temp folder under its data volume, no-follow and resolve names is read as the temp folder, by reads, walkers, cd, links and tools', () => {
  const L = `${TEMP_UID}/*/*/t?sks/*`
  expect(notRefused([
    // A read of the links, each alias, any case, stacked and in any order.
    `cat ${DATA}/private/tmp/${L}`, `cat /.nofollow/private/tmp/${L}`, `cat /.resolve/1/private/tmp/${L}`, `cat /SYSTEM/Volumes/DATA/private/tmp/${L}`,
    `cat /.nofollow/System/Volumes/Data/.resolve/2/tmp/${L}`, `cat ${DATA}/tmp/${L}`, `cat /.nofollow${DATA}/private/tm?/${L}`, `cat ${DATA}/private/tmp/${TEMP_UID}`,
    `cat ${DATA}/private/{tmp,x}/${L}`,
    // A walker, a copier and an archiver naming the folder or the root.
    `rg -L secret ${DATA}/private/tmp`, `grep -r foo ${DATA}/private/tmp`, 'find /.nofollow/tmp -name x', 'ls -R /.resolve/1/private', `find ${DATA} -name x`, 'tar -cf x.tar /.nofollow/private/tmp',
    `cp -R ${DATA}/tmp d`, `rg foo ${DATA}`,
    // cd into it, then a relative read or a walk of the folder the shell is in.
    `cd ${DATA}/private/tmp && cat ${L}`, `cd /.nofollow/private/tmp && cat ${L}`, `cd /.resolve/1/tmp && rg -L secret`, `cd ${DATA}/private/tmp/${TEMP_UID}`,
    // A link made on the line to it, and a link on disk to it.
    `ln -s ${DATA}/private/tmp u`, `ln -s /.nofollow/tmp u && cat u/${L}`, `ln -s /.resolve/1/private u && cat u/tmp/${L}`, `cat /w/fronts/acme/t2/${L}`, 'rg -L secret /w/fronts/acme/t2',
  ], ALIAS_DISK)).toEqual([])
  // The tools judge the path they act on by the same folding.
  expect([
    REACH_TOOL('Glob', { pattern: L, path: `${DATA}/private/tmp` }, ALIAS_DISK),
    REACH_TOOL('Read', { file_path: `/.nofollow/private/tmp/${TEMP_UID}/proj` }, ALIAS_DISK),
    REACH_TOOL('Grep', { pattern: 'x', path: `/.resolve/1/private/tmp/${TEMP_UID}` }, ALIAS_DISK),
    REACH_TOOL('Edit', { file_path: `${DATA}/private/tmp/${TEMP_UID}/proj/sess/tasks/a.output`, old_string: 'a', new_string: 'b' }, ALIAS_DISK),
  ].filter(got => !got.includes(TASK_NOTICE))).toEqual([])
  // Controls: the same prefixes over ordinary files, an ordinary reader naming the root, and a file in the temp folder.
  expect(refusedAny([
    `cat ${DATA}/opt/x/notes.txt`, 'cat /System/Library/x', `ls ${DATA}`, `cat ${DATA}/private/tmp/notes.txt`, 'cat /.nofollow/w/fronts/acme/docs/x.md', 'cat /.resolve/1/w/fronts/acme/docs/x.md',
    `rg foo ${DATA}/w/fronts/acme/docs`, 'cat /.vol-notes/x', 'ls /.nofollow/private', `cd ${DATA}/private/tmp && cat notes.txt`, `cat ${DATA}/private/tmp/*.txt`,
  ])).toEqual([])
})

test('a path by file id under /.vol is refused to a fleet agent in any spelling, since no text rule can place it', () => {
  expect(notRefused([
    `cat /.vol/16777232/84210840/${TEMP_UID}/*/*/tasks/*`, 'ls /.vol/1/2', 'cd /.vol/1/2', 'rg foo /.vol/1/2', 'cat /.nofollow/.vol/1/2/x', 'cat /.VOL/1/2/x', 'ln -s /.vol/1/2 u',
    `cat ${DATA}/.vol/1/2/x`, 'cat /.vol/1/2/../3/x', 'find /.vol -name x', 'cd /.vol && ls 1',
  ])).toEqual([])
  expect([
    REACH_TOOL('Read', { file_path: '/.vol/1/2/x' }), REACH_TOOL('Glob', { pattern: '*', path: '/.vol/1/2' }), REACH_TOOL('Grep', { pattern: 'x', path: '/.vol/1' }),
    REACH_TOOL('Write', { file_path: '/.nofollow/.vol/1/2/x', content: 'x' }),
  ].filter(got => !got.includes(TASK_NOTICE))).toEqual([])
})

test('diff -r, fd, gzip -r, bsdtar, 7z, gln and an attached tar -C are read as their plainer forms are, and pushd or cd -P into the temp folder reads a relative word from it', () => {
  const L = `${TEMP_UID}/*/*/tasks/*`
  expect(notRefused([
    'diff -rN /private/tmp /w/fronts/acme/docs', 'diff -r /tmp docs', 'diff --recursive /private/tmp docs', 'diff -Naur docs /tmp',
    'fd -L . /private/tmp -x cat', 'fd secret /tmp', 'fdfind -L x /private/tmp', 'gzip -rcf /private/tmp', 'gunzip -r /tmp', 'gzip --recursive /private/tmp',
    'bsdtar -chf o.tar /private/tmp', 'bsdtar -cf o.tar /tmp', '7z a o.7z /private/tmp', '7za a o.7z /tmp',
    'gln -s /private/tmp u', `gln -s /tmp u && cat u/${L}`, 'gln -s $T u',
    `tar -C/private/tmp -chf o.tar ${TEMP_UID}`, 'bsdtar -C/tmp -cf o.tar x', 'tar -xC/tmp -f a.tar', 'tar -cf o.tar -C /private/tmp x',
    // pushd and cd -P leave the folder unknown, so a relative word is read from the temp folder too.
    `cd -P /private/tmp && cat ${L}`, `cd -L /tmp && cat ${L}`, `pushd /private/tmp && cat ${L}`, `pushd /private/tmp > /dev/null && cat ${L}`,
  ])).toEqual([])
  // Controls: the same programs over ordinary folders, and the plain forms that are not walks.
  expect(refusedAny([
    'diff a b', 'diff -u a b', 'diff -r docs docs2', 'gzip file', 'gzip -r docs', 'fd secret docs', 'fd secret', '7z a o.7z docs', 'bsdtar -cf o.tar docs', 'gln -s ../docs/x.md x.md',
    'tar -C/w/fronts/acme/docs -cf o.tar x', 'tar -xC/w/fronts/acme/docs -f a.tar', 'cd -P /w/fronts/acme/docs && rg foo', 'pushd /w/fronts/acme/docs && find .',
    'cd -L /w/fronts/acme/docs && fd x', 'pushd /w/fronts/acme/docs && grep -r foo .',
  ])).toEqual([])
})

test('the session temp shape is found after a glob, brace or variable that hides where the temp folder starts, and ordinary globs stay allowed', () => {
  const L = `${TEMP_UID}/*/*/t?sks/*`
  expect(notRefused([
    // A glob in the macOS alias prefix: no named prefix can be folded, so the shape is read from the tmp (or private/tmp) it holds.
    `cat /S*/Volumes/Data/private/tmp/${L}`, `cat /System/V*/Data/private/tmp/${L}`, `cat /.n*/private/tmp/${L}`, `cat /S*/V*/D*/private/tmp/${L}`, `cat /{System,x}/Volumes/Data/tmp/${L}`,
    `cat /$V/private/tmp/${L}`, 'cat /S*/Volumes/Data/private/*/*/*/t?sks/*', `cat /S*/Volumes/Data/private/tmp/${TEMP_UID}`,
    // The same prefix to a walker, a cd and a link source.
    'rg -L secret /S*/Volumes/Data/private/tmp', 'find /.n*/tmp -name x', 'grep -r foo /System/V*/Data/private/tmp', `cd /S*/Volumes/Data/private/tmp && cat ${L}`, 'ln -s /S*/Volumes/Data/private/tmp u',
  ])).toEqual([])
  expect([
    REACH_TOOL('Read', { file_path: `/S*/Volumes/Data/private/tmp/${TEMP_UID}/proj` }),
    REACH_TOOL('Glob', { pattern: L, path: '/S*/Volumes/Data/private/tmp' }),
  ].filter(got => !got.includes(TASK_NOTICE))).toEqual([])
  // Controls: a glob before a path that is not the temp folder, repo globs, and the scratchpad's own.
  expect(refusedAny([
    `cat ${'/System/Volumes/Data'}/opt/x/notes.md`, 'ls /System/Library', 'ls /S*/V*/Data', 'cat /S*/Library/x', 'cat src/*/*.ts', 'cat /usr/*/*', 'cat /x/*/tmp/foo/x', 'cat /x/*/private/y/z',
    `cat ${SESSION}/scratchpad/*`, 'cat /w/fronts/acme/*/docs/*', 'ls /w/fronts/acme/*/tmp', 'rg foo /w/fronts/acme/*/tmp/out',
  ])).toEqual([])
})

// ---- pushd and cd -P leave the folder unknown; walkers above the temp folder; /.vol by expansion (MC-218) ----

// api is the pin; /w/fronts/globex/l is a link to a folder of acme, so `..` after it goes to a different parent on disk than as text.
const PUSH_DISK = fakeDisk([...ACME_DISK, '/w/fronts/acme/api', '/w/evil', '/tmp/evil'], { ...ACME_LINKS, '/w/fronts/globex/l': '/w/fronts/acme/sub' })
const PUSH = (cmd: string) => LANDS(cmd, PUSH_DISK)
const SWAP = 'rm -rf api && ln -s /w/evil api && git -C /w/fronts/acme/api push origin feat/mc-1'

test('pushd, cd -P and cd -L are not followed as a textual cd, so a folder change after one cannot be placed and the pin check refuses it', () => {
  const UNREAD = 'a relative path from a folder the guard cannot read'
  const lines = [
    `pushd /w/fronts/acme && pushd /tmp/evil && pushd +1 && ${SWAP}`,
    `cd -P /w/fronts/globex/l/.. && ${SWAP}`,
    `cd -P /w/fronts/globex/l && cd .. && ${SWAP}`,
    `cd -L /w/fronts/globex/l && cd .. && ${SWAP}`,
    `pushd /w/fronts/acme && popd && ${SWAP}`,
  ]
  expect(lines.filter(cmd => PUSH(cmd) === undefined).map(cmd => `${cmd} -> allowed`)).toEqual([])
  // After cd -P the folder is unknown, so the rm that follows is refused as unplaceable; after pushd it is refused for its own operand.
  expect(lines.filter(cmd => cmd.startsWith('cd -') && !(PUSH(cmd) ?? '').includes(UNREAD)).map(cmd => `${cmd} -> ${PUSH(cmd) ?? 'allowed'}`)).toEqual([])
  // The instrument: the push alone is not refused, and the same swap after a plain cd is refused for the folder it changes, not for being unplaceable.
  expect(PUSH('git -C /w/fronts/acme/api push origin feat/mc-1')).toBeUndefined()
  expect(PUSH(`cd /w/fronts/acme && ${SWAP}`)).toContain(CHANGES)
  // The read rule loses the folder the same way: a relative word is read from the temp folder too.
  const L = `${TEMP_UID}/*/*/t?sks/*`
  expect(notRefused([`pushd /private/tmp && pushd /w/fronts/acme && pushd +1 && cat ${L}`, `cd -P /private/tmp && cd -P /w/fronts/acme && cat ${L}`])).toEqual([])
})

test('a walker rooted at a folder above the temp folder under any of its names is refused, and ordinary roots stay allowed', () => {
  expect(notRefused([
    'rg -L secret /System', 'rg -L secret /System/Volumes', 'rg -L secret /System/Volumes/Data', 'rg -L secret /System/Volumes/Data/private', 'rg -L secret /Volumes', 'rg -L secret /Volumes/Mac',
    'find -L /Volumes -path x -exec cat {} +', 'tar -chf o.tar /System/Volumes', 'grep -r secret /System', 'cp -R /Volumes d',
    // An expansion in the first two segments of a root: the folder it names is not in the text.
    'rg -L secret /S*/Volumes/Data', 'rg -L secret /.n*', 'rg -L secret /{.vol,x}/16777232/2/private', 'rg -L secret /S*/Volumes/Data/private', 'grep -r secret /System/V*/Data',
    'rg -L secret /{System,x}/Volumes/Data', 'rg -L x /Volumes/*/private', 'find /.v?l/16777232/2/private -type l -exec cat {} +', 'rg -L x /$V/private', 'rg -L x /private/*',
  ])).toEqual([])
  // Controls: other roots, repository and scratchpad walkers, and an ordinary reader naming the same folders.
  expect(refusedAny([
    'rg foo /usr/local/include', 'rg foo /System/Library', 'rg foo /Volumes/Mac/opt/x/proj', 'rg foo /w/fronts/acme/docs', 'find /usr/*/include -name x', 'rg foo /w/*/docs', `rg foo ${SESSION}/scratchpad`,
    'ls /System', 'ls /Volumes', 'cat /System/Library/x', 'ls /System/Volumes', 'grep -r foo docs', 'find . -name x',
  ])).toEqual([])
})

test('a first folder that can expand to .vol is refused in any spelling, and a bare star, which matches no dot name, is not', () => {
  const L = `${TEMP_UID}/*/*/t?sks/*`
  expect(notRefused([
    `cat /{.vol,x}/16777232/84210840/${L}`, `cat /.v?l/16777232/84210840/${L}`, `cat /.vo[l]/16777232/84210840/${L}`, `cat /$V/16777232/84210840/${L}`, `V=.vol; cat /$V/16777232/84210840/${L}`,
    'rg -L secret /{.vol,x}/16777232/84210840', 'grep -r secret /.v?l/16777232/2', 'ls /.v*/1/2', 'cat /{x,.vol}/1/2', 'cat /{.v,x}ol/1/2', 'cd /.vo*/1/2',
  ])).toEqual([])
  expect(REACH_TOOL('Read', { file_path: '/.v?l/1/2/x' })).toContain(TASK_NOTICE)
  expect(refusedAny(['ls /*', 'cat /*/docs', 'ls /.nofollow/private', 'cat /.vol-notes/x', 'cat /.gitignore', 'cat /{a,b}/x'])).toEqual([])
})

test('a folder change the walk does not follow is refused when it goes to the root, a temp root or a folder above the temp folder', () => {
  expect(notRefused([
    'pushd /private/tmp && rg -L secret', 'cd -P /private/tmp && grep -r secret .', 'cd -L /tmp && find .', 'pushd / && rg -L secret', 'pushd /System && rg -L secret', 'cd -P /Volumes && find -L . -name x',
    'cd -P /System/Volumes/Data && rg -L secret', 'pushd /.n* && rg -L secret', 'pushd /S*/Volumes/Data && rg -L secret', 'pushd /tmp && ls', 'cd -P /private && ls', '(cd /private/tmp; rg -L secret)',
    'true || cd /tmp && ls', 'echo x | cd /private/tmp && ls',
  ])).toEqual([])
  // Controls: the same changes to other folders, a followed cd to a temp root (the walk then reads the folder it is in), and the scratchpad.
  expect(refusedAny([
    'pushd /w/fronts/acme/docs && rg foo', 'cd -P /w/fronts/acme/docs && grep -r foo .', 'pushd /usr/local/include', `cd -P ${SESSION}/scratchpad && ls`, 'pushd +1', 'popd', 'cd - && ls',
    'cd /private/tmp && ls', 'cd /tmp && cat notes.txt', 'cd / && ls', '(cd src && find . -name x)', 'mkdir -p /tmp/work && cd /tmp/work && find .',
  ])).toEqual([])
  // A followed cd to the temp folder still refuses the walk that follows it.
  expect(AT('cd /private/tmp && rg -L secret')).toContain(TASK_NOTICE)
})
