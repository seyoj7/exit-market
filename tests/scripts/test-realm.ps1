param(
    [string]$GnoPath = "$PSScriptRoot/../../.tools/gno.exe",
    [string]$GnoRoot = "$PSScriptRoot/../../.tools/gno-b3901a5cd4bfd611b9e4716bad7010c1942e700f"
)

$ErrorActionPreference = 'Stop'
$runnerPath = (Resolve-Path -LiteralPath $GnoPath).Path
$sourceRoot = (Resolve-Path -LiteralPath $GnoRoot).Path
$previousGnoRoot = $env:GNOROOT
try {
    $env:GNOROOT = $sourceRoot
    $previousGnoBinary = $env:GNO_BINARY
    try {
        $env:GNO_BINARY = $runnerPath
        node "$PSScriptRoot/test-realm.mjs"
        if ($LASTEXITCODE -ne 0) { throw "Gno tests failed (exit $LASTEXITCODE)." }
    } finally {
        $env:GNO_BINARY = $previousGnoBinary
    }
} finally {
    $env:GNOROOT = $previousGnoRoot
}
