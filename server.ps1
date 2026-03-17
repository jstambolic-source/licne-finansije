param(
  [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

$port = $Port
$prefix = "http://localhost:$port/"
$root = (Resolve-Path ".").Path

function Get-ContentType([string]$path) {
  switch -Regex ([IO.Path]::GetExtension($path).ToLowerInvariant()) {
    "\.html?$" { return "text/html; charset=utf-8" }
    "\.css$" { return "text/css; charset=utf-8" }
    "\.js$" { return "text/javascript; charset=utf-8" }
    "\.json$" { return "application/json; charset=utf-8" }
    "\.png$" { return "image/png" }
    "\.jpe?g$" { return "image/jpeg" }
    "\.gif$" { return "image/gif" }
    "\.svg$" { return "image/svg+xml" }
    "\.ico$" { return "image/x-icon" }
    default { return "application/octet-stream" }
  }
}

function Get-SafeFilePath([string]$urlPath) {
  $p = $urlPath -replace "\\", "/"
  if ([string]::IsNullOrWhiteSpace($p) -or $p -eq "/") { $p = "/index.html" }
  $p = [Uri]::UnescapeDataString($p)
  if ($p.StartsWith("/")) { $p = $p.Substring(1) }

  $candidate = Join-Path $root $p
  $full = (Resolve-Path -LiteralPath $candidate -ErrorAction SilentlyContinue)
  if (-not $full) { return $null }

  $fullPath = $full.Path
  if (-not $fullPath.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { return $null }
  return $fullPath
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add($prefix)

try {
  $listener.Start()
} catch {
  Write-Host "Ne mogu da pokrenem server na $prefix"
  Write-Host "Probaj da zatvoriš drugi server ili promeni port u server.ps1."
  throw
}

Write-Host "Server radi: $prefix"
Write-Host "Folder: $root"
Write-Host "Za gašenje: Ctrl+C"

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $req = $context.Request
    $res = $context.Response
    try {
      $path = Get-SafeFilePath $req.Url.AbsolutePath
      if (-not $path -or -not (Test-Path -LiteralPath $path -PathType Leaf)) {
        $res.StatusCode = 404
        $bytes = [Text.Encoding]::UTF8.GetBytes("404 - Not Found")
        $res.ContentType = "text/plain; charset=utf-8"
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
        $res.OutputStream.Close()
        continue
      }

      $bytes = [IO.File]::ReadAllBytes($path)
      $res.StatusCode = 200
      $res.ContentType = Get-ContentType $path
      $res.Headers["Cache-Control"] = "no-store"
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
      $res.OutputStream.Close()
    } catch {
      try {
        $res.StatusCode = 500
        $bytes = [Text.Encoding]::UTF8.GetBytes("500 - Server error")
        $res.ContentType = "text/plain; charset=utf-8"
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
        $res.OutputStream.Close()
      } catch { }
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}

