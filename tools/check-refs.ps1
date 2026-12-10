param(
  [string]$Root = (Split-Path $PSScriptRoot -Parent)
)
# check-refs: every framework/, .claude/skills/, kit/ path named in a shipped
# doc must exist on disk. Prevention infrastructure for the "prose references
# a removed artifact" defect family. Exit 0 clean / 1 with file: ref lines.
$ErrorActionPreference = "Stop"
$targets = @("framework", ".claude\skills", "README.md", "LIFTOFF.md", "CLAUDE.md", "CHANGELOG.md")
$pattern = '(?<![\w/-])((?:framework|\.claude/skills|kit)/[A-Za-z0-9_./-]+\.(?:md|ps1|sh|template))'
# A template named bare (no kit/templates/ prefix) is read too: it must exist in the kit's templates folder,
# the kit folder or beside the doc. The kit README's table cells name files in their section's folder.
$bare = '(?<![\w/.-])(_[A-Za-z0-9_-]+\.(?:template\.md|md\.template))(?![\w-])'
$kitReadme = 'framework/kit/README.md'
$kitDir = Join-Path $Root 'framework\kit'
$broken = New-Object System.Collections.Generic.List[string]
$files = foreach ($t in $targets) {
  $full = Join-Path $Root $t
  if (Test-Path $full -PathType Container) { Get-ChildItem $full -Recurse -File -Filter *.md }
  elseif (Test-Path $full) { Get-Item $full }
}
$checked = 0
foreach ($f in @($files)) {
  $rel = $f.FullName.Substring($Root.Length).TrimStart('\')
  $fileDir = Split-Path $f.FullName -Parent
  foreach ($m in ([regex]::Matches([System.IO.File]::ReadAllText($f.FullName), $pattern))) {
    $ref = $m.Groups[1].Value
    if ($ref -match '<|>') { continue }
    $checked++
    # a kit/ path ships only as framework/kit/: it resolves under framework/ or beside the doc, never as a root path
    # (a doc at the repository root is beside the root, so there the doc's own folder is the one tried)
    $candidates = $(if ($ref.StartsWith('kit/')) { @((Join-Path $Root ("framework\" + ($ref -replace '/', '\'))), (Join-Path $fileDir ($ref -replace '/', '\'))) } else { @((Join-Path $Root ($ref -replace '/', '\'))) })
    if (-not ($candidates | Where-Object { Test-Path $_ })) { $broken.Add("${rel}: $ref") }
  }
  foreach ($m in ([regex]::Matches([System.IO.File]::ReadAllText($f.FullName), $bare))) {
    $name = $m.Groups[1].Value
    $checked++
    $homes = @((Join-Path $kitDir 'templates'), $kitDir, $fileDir)
    if (-not ($homes | Where-Object { Test-Path (Join-Path $_ $name) })) { $broken.Add("${rel}: $name") }
  }
  if (($rel -replace '\\', '/') -eq $kitReadme) {
    # table rows of the kit README, outside a code fence: the first backticked cell is a file of the section's folder
    $fence = $null; $folder = $null
    foreach ($line in [System.IO.File]::ReadAllLines($f.FullName)) {
      if ($fence) {
        if ($line -match ('^ {0,3}' + [regex]::Escape($fence.Char) + '{' + $fence.Len + ',}[ \t]*$')) { $fence = $null }
        continue
      }
      if ($line -match '^ {0,3}(`{3,}|~{3,})') { $fence = @{ Char = $Matches[1].Substring(0, 1); Len = $Matches[1].Length }; continue }
      # any '## ' heading ends the section before it: a folder heading sets the folder, any other clears it
      if ($line -match '^## ') { $folder = $null; if ($line -cmatch '^## ([a-z0-9-]+)/') { $folder = $Matches[1] } }
      if ($folder -and $line -match '^\|\s*`([^`|]+)`\s*\|') {
        $cell = $Matches[1]
        if ($cell -match $bare -and $Matches[0] -eq $cell) { continue }   # a bare template name: read above
        $checked++
        if ($cell -notmatch '[<>*{}$]' -and -not (Test-Path (Join-Path (Join-Path $kitDir $folder) $cell))) { $broken.Add("${rel}: $cell") }
      }
    }
  }
}
if ($broken.Count -gt 0) {
  $broken | Sort-Object -Unique | ForEach-Object { Write-Output $_ }
  Write-Output ("CHECK-REFS FAILED: {0} broken reference(s), {1} checked." -f $broken.Count, $checked)
  exit 1
}
Write-Output ("CHECK-REFS CLEAN: {0} references checked, all resolve." -f $checked)
exit 0
