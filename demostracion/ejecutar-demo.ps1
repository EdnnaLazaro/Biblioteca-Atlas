$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
try {
  $env:ATLAS_ADMIN_EMAIL = Read-Host 'Correo administrador'
  $env:ATLAS_OPERATOR_EMAIL = Read-Host 'Correo operador'
  foreach ($rol in @('ADMIN','OPERATOR')) {
    $s = Read-Host "Contrasena $rol" -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Environment]::SetEnvironmentVariable("ATLAS_${rol}_PASSWORD", [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr), 'Process') } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  }
  npm run test:demo
  if ($LASTEXITCODE -ne 0) { throw 'La suite de demostración no finalizó correctamente.' }
} finally {
  foreach ($k in @('ATLAS_ADMIN_EMAIL','ATLAS_OPERATOR_EMAIL','ATLAS_ADMIN_PASSWORD','ATLAS_OPERATOR_PASSWORD','ATLAS_DEMO_PROJECT','ATLAS_DEMO_TASK')) { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
}
