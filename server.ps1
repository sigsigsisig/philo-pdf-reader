param(
  [int]$Port = 8765,
  [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$rootWithSep = if ($root.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
  $root
} else {
  $root + [System.IO.Path]::DirectorySeparatorChar
}
$url = "http://127.0.0.1:$Port/"

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.mjs'  = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.pdf'  = 'application/pdf'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
  '.txt'  = 'text/plain; charset=utf-8'
  '.md'   = 'text/markdown; charset=utf-8'
}

function Send-HttpResponse {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$Reason,
    [string]$ContentType,
    [byte[]]$Body,
    [bool]$HeadOnly = $false
  )
  if ($null -eq $Body) { $Body = [byte[]]::new(0) }
  $header = "HTTP/1.1 $StatusCode $Reason`r`n" +
            "Content-Type: $ContentType`r`n" +
            "Content-Length: $($Body.Length)`r`n" +
            "Cache-Control: no-cache`r`n" +
            "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $HeadOnly -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)

$started = $false
try {
  try {
    $listener.Start()
    $started = $true
  } catch [System.Net.Sockets.SocketException] {
    Write-Host "Port $Port is already in use. PhiloPDF Reader may already be running at $url" -ForegroundColor Yellow
    if (-not $NoOpen) {
      try {
        Start-Process $url | Out-Null
      } catch {
        Write-Host "Could not open browser automatically. Please open $url in your browser." -ForegroundColor Yellow
      }
    }
    return
  }

  Write-Host "PhiloPDF Reader server running at $url" -ForegroundColor Green
  Write-Host "Serving directory: $root"
  Write-Host "Press Ctrl+C to stop."

  if (-not $NoOpen) {
    try {
      Start-Process $url | Out-Null
    } catch {
      Write-Host "Could not open browser automatically. Please open $url in your browser." -ForegroundColor Yellow
    }
  }

  $buf = New-Object byte[] 4096

  while ($true) {
    if (-not $listener.Pending()) {
      Start-Sleep -Milliseconds 15
      continue
    }

    $client = $listener.AcceptTcpClient()
    $stream = $null
    try {
      $client.ReceiveTimeout = 3000
      $client.SendTimeout = 3000
      $stream = $client.GetStream()

      $sb = New-Object System.Text.StringBuilder
      $headerDone = $false
      while (-not $headerDone -and $sb.Length -lt 65536) {
        $read = $stream.Read($buf, 0, $buf.Length)
        if ($read -le 0) { break }
        [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buf, 0, $read))
        if ($sb.ToString().Contains("`r`n`r`n")) {
          $headerDone = $true
        }
      }

      $rawReq = $sb.ToString()
      if ([string]::IsNullOrWhiteSpace($rawReq)) { continue }

      $firstLine = ($rawReq -split "`r`n", 2)[0]
      $parts = $firstLine -split ' '
      if ($parts.Length -lt 2) {
        $msg = [System.Text.Encoding]::UTF8.GetBytes('400 Bad Request')
        Send-HttpResponse -Stream $stream -StatusCode 400 -Reason 'Bad Request' -ContentType 'text/plain; charset=utf-8' -Body $msg
        continue
      }

      $method = $parts[0].ToUpperInvariant()
      if ($method -ne 'GET' -and $method -ne 'HEAD') {
        $msg = [System.Text.Encoding]::UTF8.GetBytes('405 Method Not Allowed')
        Send-HttpResponse -Stream $stream -StatusCode 405 -Reason 'Method Not Allowed' -ContentType 'text/plain; charset=utf-8' -Body $msg
        continue
      }
      $headOnly = ($method -eq 'HEAD')

      $rawTarget = $parts[1]
      $qIdx = $rawTarget.IndexOf('?')
      if ($qIdx -ge 0) {
        $rawTarget = $rawTarget.Substring(0, $qIdx)
      }
      $urlPath = [System.Uri]::UnescapeDataString($rawTarget)
      if ($urlPath -eq '/' -or [string]::IsNullOrEmpty($urlPath)) {
        $urlPath = '/index.html'
      }

      # Reject null bytes and resolve absolute path safely
      if ($urlPath.Contains("`0")) {
        $msg = [System.Text.Encoding]::UTF8.GetBytes('400 Bad Request')
        Send-HttpResponse -Stream $stream -StatusCode 400 -Reason 'Bad Request' -ContentType 'text/plain; charset=utf-8' -Body $msg -HeadOnly $headOnly
        continue
      }

      $relative = $urlPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relative))

      if (-not ($fullPath.Equals($root, [System.StringComparison]::OrdinalIgnoreCase) -or
                $fullPath.StartsWith($rootWithSep, [System.StringComparison]::OrdinalIgnoreCase))) {
        $msg = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
        Send-HttpResponse -Stream $stream -StatusCode 403 -Reason 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $msg -HeadOnly $headOnly
      } elseif (Test-Path -LiteralPath $fullPath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        Send-HttpResponse -Stream $stream -StatusCode 200 -Reason 'OK' -ContentType $contentType -Body $bytes -HeadOnly $headOnly
      } else {
        $msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $urlPath")
        Send-HttpResponse -Stream $stream -StatusCode 404 -Reason 'Not Found' -ContentType 'text/plain; charset=utf-8' -Body $msg -HeadOnly $headOnly
      }
    } catch {
      # Ignore aborted client connections gracefully
    } finally {
      if ($stream) { try { $stream.Dispose() } catch {} }
      if ($client) { try { $client.Close() } catch {} }
    }
  }
} finally {
  if ($started) { try { $listener.Stop() } catch {} }
}
