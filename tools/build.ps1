param([ValidateSet('v11', 'v12', 'all')][string]$Target = 'all')
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$targets = if ($Target -eq 'all') { @('v11', 'v12') } else { @($Target) }
foreach ($generation in $targets) {
    $sourceRoot = if ($generation -eq 'v12') { Join-Path $project 'v12' } else { $project }
    $output = Join-Path $project "dist\pf1-$generation"
    New-Item -ItemType Directory -Force -Path $output | Out-Null
    $manifest = Get-Content -Raw -LiteralPath (Join-Path $sourceRoot 'module.json') | ConvertFrom-Json
    # Keep the original v11 source manifest intact. Constrain its packaged copy.
    if ($generation -eq 'v11') {
        $manifest.compatibility | Add-Member -NotePropertyName maximum -NotePropertyValue '13' -Force
        $manifest.relationships.systems[0].compatibility | Add-Member -NotePropertyName maximum -NotePropertyValue '11.999.999' -Force
    }
    $manifestPath = Join-Path $output 'module.json'
    $manifestText = ($manifest | ConvertTo-Json -Depth 20) + "`n"
    [System.IO.File]::WriteAllText($manifestPath, $manifestText, [System.Text.UTF8Encoding]::new($false))
    $stage = Join-Path ([System.IO.Path]::GetTempPath()) ("pf1-roll-data-build-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    try {
        Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $stage 'module.json')
        Copy-Item -LiteralPath (Join-Path $sourceRoot 'pf1-additional-roll-data.mjs') -Destination $stage
        Copy-Item -LiteralPath (Join-Path $project 'README.md') -Destination $stage
        if ($generation -eq 'v12') { Copy-Item -LiteralPath (Join-Path $sourceRoot 'MIGRATION.md') -Destination $stage }
        $archive = Join-Path $output "pf1-additional-roll-data-$($manifest.version).zip"
        Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $archive -Force
        Write-Output $archive
    }
    finally {
        $stageFull = [System.IO.Path]::GetFullPath($stage)
        $tempFull = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
        if (-not $stageFull.StartsWith($tempFull, [System.StringComparison]::OrdinalIgnoreCase) -or
            -not ([System.IO.Path]::GetFileName($stageFull)).StartsWith('pf1-roll-data-build-')) {
            throw "Unexpected build staging directory: $stageFull"
        }
        Remove-Item -LiteralPath $stageFull -Recurse -Force
    }
}
