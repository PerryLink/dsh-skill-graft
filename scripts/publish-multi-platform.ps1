<#
.SYNOPSIS
  Multi-platform release script for dsh-skill-graft (GitHub + npm + DSH auto-indexed markets).
  Strictly honors PerryLink's no-phone-verification / no-Gitee constraint.
#>
param(
  [string]$Owner = 'PerryLink',
  [string]$Repo = 'dsh-skill-graft',
  [switch]$SkipNpm,
  [switch]$SkipGitHub,
  [switch]$SkipMarketIndex
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $RepoRoot

$ghProto = 'https://'
$ghHost = 'github.com'
$repoUrl = "$ghProto$ghHost/$Owner/$Repo"

Write-Host "==> [1/6] Ensuring repository/homepage/bugs metadata in package.json..." -ForegroundColor Cyan
node -e @"
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const base = '$repoUrl';
pkg.homepage = base + '#readme';
pkg.repository = { type: 'git', url: 'git+' + base + '.git' };
pkg.bugs = { url: base + '/issues' };
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n', 'utf8');
for (const name of ['README.md', 'README.en.md', 'README.es.md', 'README.pt.md', 'README.hi.md']) {
  if (fs.existsSync(name)) {
    const raw = fs.readFileSync(name, 'utf8');
    const next = raw.replaceAll('](package.json)', '](LICENSE)');
    if (next !== raw) fs.writeFileSync(name, next, 'utf8');
  }
}
"@

$version = (node -p "require('./package.json').version").Trim()
$tag = "v$version"

Write-Host "==> [2/6] Running test & pack gate..." -ForegroundColor Cyan
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "npm test failed" }
npm.cmd pack --dry-run
if ($LASTEXITCODE -ne 0) { throw "npm pack --dry-run failed" }

Write-Host "==> [3/6] Committing release-ready tree on main..." -ForegroundColor Cyan
$status = git status --porcelain
if ($status) {
  git add -A
  git commit -m "chore(release): prepare $Repo $tag for multi-platform launch"
}

if (-not $SkipGitHub) {
  Write-Host "==> [4/6] Publishing to GitHub ($Owner/$Repo) + Topics + Release $tag..." -ForegroundColor Cyan
  $exists = $false
  try {
    gh repo view "$Owner/$Repo" --json name *> $null
    if ($LASTEXITCODE -eq 0) { $exists = $true }
  } catch { $exists = $false }

  if (-not $exists) {
    gh repo create "$Owner/$Repo" --public --source . --remote origin --description "DSH 0.4.x native runtime to safely graft external Agent Skills (SKILL.md, skills.sh, ClawHub, Claude/Cursor) with PTC adaptation, section chunking, supply-chain security gates, and native plugin graduation." --push
  } else {
    $hasOrigin = (git remote) -contains 'origin'
    if (-not $hasOrigin) {
      git remote add origin "$repoUrl.git"
    }
    git push -u origin main
  }

  $topics = @('dsh-plugin', 'deepseek-harness', 'cordis-plugin', 'agent-skills', 'ptc')
  foreach ($t in $topics) {
    gh repo edit "$Owner/$Repo" --add-topic $t | Out-Null
  }

  $existingTag = git tag -l $tag
  if (-not $existingTag) {
    git tag -a $tag -m "$Repo $tag"
  }
  git push origin $tag

  try {
    gh release view $tag --repo "$Owner/$Repo" *> $null
    if ($LASTEXITCODE -ne 0) {
      gh release create $tag --repo "$Owner/$Repo" --title "$Repo $tag" --generate-notes
    }
  } catch {
    gh release create $tag --repo "$Owner/$Repo" --title "$Repo $tag" --generate-notes
  }
}

if (-not $SkipNpm) {
  Write-Host "==> [5/6] Publishing $Repo@$version to npm..." -ForegroundColor Cyan
  $already = $false
  try {
    npm.cmd view "$Repo@$version" version *> $null
    if ($LASTEXITCODE -eq 0) { $already = $true }
  } catch { $already = $false }

  if ($already) {
    Write-Host "    $Repo@$version is already on npm; skipping." -ForegroundColor Yellow
  } else {
    npm.cmd publish --access public
    if ($LASTEXITCODE -ne 0) { throw "npm publish failed (check npm login / 2FA or configure npm OIDC Trusted Publishing for release.yml)" }
  }
}

Write-Host "==> [6/6] Generating awesome-dsh-plugin YAML entry & refreshing local index..." -ForegroundColor Cyan
$yamlPath = Join-Path $PSScriptRoot 'awesome-dsh-plugin-entry.yml'
$yamlContent = @"
name: dsh-skill-graft
repo: $Owner/$Repo
npm: dsh-skill-graft
description: Safely graft external Agent Skills (SKILL.md, skills.sh, ClawHub, Claude plugins, Cursor .mdc) into DSH 0.4.x with PTC adaptation, anti-truncation chunking, supply-chain security gates, and native bundle graduation.
description_zh: 面向 DSH 0.4.x 的外部 Skill 安全嫁接运行时：支持多源安全审计入库、PTC 适配、超长防截断分片、硬权限护栏与高频原生插件毕业。
tags:
  - skills
  - security
  - ptc
  - workflow
"@
Set-Content -Path $yamlPath -Value $yamlContent -Encoding UTF8

if (-not $SkipMarketIndex) {
  $indexScript = 'D:\DSHproject\scripts\build-dsh-index.mjs'
  if (Test-Path $indexScript) {
    Write-Host "    Detected $indexScript - you can run: node $indexScript" -ForegroundColor Gray
  }
}

Write-Host ""
Write-Host "Done! Automatic indexing will pick up $Repo via GitHub topic (dsh-plugin) + npm + dsh.bundle on:" -ForegroundColor Green
Write-Host "  - LivXue/dsh-plugin-shop, dsh.so, dshbase.com, dsh-plugin.org, dshplugin.org, dshfind.com, DSHub.cc, Oh! dsh"
Write-Host "Optional manual boost (all phone-free):" -ForegroundColor Green
Write-Host "  1. PR $yamlPath -> awesome-dsh-plugin/awesome-dsh-plugin (data/plugins/dsh-skill-graft.yml)"
Write-Host "  2. Submit $Repo on dsh.so/submit and LibHunt"
Write-Host "  3. Refresh PerryLink/dsh-market index: node D:\DSHproject\scripts\build-dsh-index.mjs"
