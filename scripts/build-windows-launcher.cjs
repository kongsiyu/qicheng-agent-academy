'use strict';

/* Development source for the visible inline PowerShell fallback in Install.cmd.
 * This builder is not shipped in the four-file installer payload. */
const fs=require('node:fs');
const path=require('node:path');
const fallback=String.raw`
$ErrorActionPreference='Stop';
$exe=$null;
function Candidate([string]$p) {
  if($p -and [IO.Path]::IsPathRooted($p) -and [IO.Path]::GetFileName($p) -ieq 'DeepSeek Harness.exe' -and (Test-Path -LiteralPath $p -PathType Leaf)) { return $p };
  return $null;
};
function Executable([string]$value) {
  if([string]::IsNullOrWhiteSpace($value)) { return $null };
  $s=[Environment]::ExpandEnvironmentVariables($value.Trim());
  if($s.StartsWith([string][char]34)) { $end=$s.IndexOf([char]34,1); if($end -gt 1) { return $s.Substring(1,$end-1) }; return $null };
  if($s -match '(?i)^(.+?\.exe)(?:\s*,\s*-?\d+|\s+.*)?$') { return $matches[1].Trim() };
  return $null;
};
foreach($hive in @([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryHive]::LocalMachine)) {
  foreach($view in @([Microsoft.Win32.RegistryView]::Registry64,[Microsoft.Win32.RegistryView]::Registry32)) {
    $base=$null; $app=$null; $uninstall=$null;
    try {
      $base=[Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,$view);
      $app=$base.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\App Paths\DeepSeek Harness.exe');
      if($app) { $exe=Candidate (Executable ([string]$app.GetValue($null))) };
      if(-not $exe) {
        $uninstall=$base.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Uninstall');
        if($uninstall) {
          foreach($name in $uninstall.GetSubKeyNames()) {
            $entry=$null;
            try {
              $entry=$uninstall.OpenSubKey($name);
              if($entry -and ([string]$entry.GetValue('DisplayName')).Trim() -ieq 'DeepSeek Harness') {
                $location=[Environment]::ExpandEnvironmentVariables(([string]$entry.GetValue('InstallLocation')).Trim().Trim([char]34));
                if($location) { $exe=Candidate (Join-Path $location 'DeepSeek Harness.exe') };
                if(-not $exe) { $exe=Candidate (Executable ([string]$entry.GetValue('DisplayIcon'))) };
                if(-not $exe) {
                  $uninstaller=Executable ([string]$entry.GetValue('UninstallString'));
                  if($uninstaller) { $exe=Candidate (Join-Path ([IO.Path]::GetDirectoryName($uninstaller)) 'DeepSeek Harness.exe') };
                };
              };
            } catch {} finally { if($entry) { $entry.Dispose() } };
            if($exe) { break };
          };
        };
      };
    } catch {} finally { if($app) { $app.Dispose() }; if($uninstall) { $uninstall.Dispose() }; if($base) { $base.Dispose() } };
    if($exe) { break };
  };
  if($exe) { break };
};
if(-not $exe) {
  try {
    Add-Type -AssemblyName System.Windows.Forms;
    $picker=New-Object System.Windows.Forms.OpenFileDialog;
    $picker.Title='Select the installed DeepSeek Harness.exe';
    $picker.Filter='DeepSeek Harness.exe|DeepSeek Harness.exe';
    $picker.CheckFileExists=$true;
    $picker.Multiselect=$false;
    try { if($picker.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { Write-Host 'Selection cancelled. No changes were made.'; exit 1 }; $exe=Candidate $picker.FileName } finally { $picker.Dispose() };
  } catch { Write-Host 'The app selector could not open. No changes were made. Please keep this window for support.'; exit 1 };
};
if(-not $exe) { Write-Host 'Please select the installed DeepSeek Harness.exe. No changes were made.'; exit 1 };
$academyEncoding=[Console]::OutputEncoding;
try {
  [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);
  $env:ELECTRON_RUN_AS_NODE='1';
  $script=Join-Path $env:academyKit 'install.cjs';
  & $exe '--expose-internals' $script '--app' $exe '--kit' $env:academyKit | Out-Host;
  $academyExit=[int]$LASTEXITCODE;
} catch { Write-Host 'The installed app could not start the installer. No runtime was downloaded.'; $academyExit=1 } finally { [Console]::OutputEncoding=$academyEncoding };
exit $academyExit;
`;

function inlinePowerShell(){
  const script=fallback.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).join(' ');
  if(!/^[\x20-\x7e]+$/.test(script)||/["%\r\n]/.test(script)||script.length>7000)throw Error('Windows inline fallback contains unsafe CMD syntax or is too long.');
  return script;
}
function buildLauncher(){return [
  '@echo off',
  'setlocal DisableDelayedExpansion',
  'rem Keep this bootstrap ASCII-only with CRLF line endings.',
  'if not exist "%~dp0install.cjs" goto incomplete',
  'set "academyKit=%~dp0."',
  'set "academyApp=%QICHENG_HARNESS_APP%"',
  'if defined academyApp if exist "%academyApp%" goto found',
  'if exist "%LOCALAPPDATA%\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe"',
  'if defined academyApp if exist "%academyApp%" goto found',
  'if exist "%LOCALAPPDATA%\\DeepSeek Harness\\DeepSeek Harness.exe" set "academyApp=%LOCALAPPDATA%\\DeepSeek Harness\\DeepSeek Harness.exe"',
  'if defined academyApp if exist "%academyApp%" goto found',
  'if exist "%PROGRAMFILES%\\DeepSeek Harness\\DeepSeek Harness.exe" set "academyApp=%PROGRAMFILES%\\DeepSeek Harness\\DeepSeek Harness.exe"',
  'if defined academyApp if exist "%academyApp%" goto found',
  'if exist "%PROGRAMFILES(X86)%\\DeepSeek Harness\\DeepSeek Harness.exe" set "academyApp=%PROGRAMFILES(X86)%\\DeepSeek Harness\\DeepSeek Harness.exe"',
  'if defined academyApp if exist "%academyApp%" goto found',
  'if not exist "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" goto missingpowershell',
  '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -STA -Command "'+inlinePowerShell()+'"',
  'set "academyExit=%errorlevel%"',
  'goto done',
  ':found',
  'set "ELECTRON_RUN_AS_NODE=1"',
  '"%academyApp%" --expose-internals "%~dp0install.cjs" --app "%academyApp%" --kit "%~dp0."',
  'set "academyExit=%errorlevel%"',
  'goto done',
  ':missingpowershell',
  'echo Windows PowerShell was not found. No changes were made.',
  'echo Please keep this window for support. Do not reinstall the app or disable security.',
  'set "academyExit=1"',
  'goto done',
  ':incomplete',
  'echo The Academy ZIP is incomplete. Extract all files before running Install.cmd.',
  'set "academyExit=1"',
  ':done',
  'echo.',
  'echo Press any key to close this window.',
  'pause',
  'exit /b %academyExit%',
  '',
].join('\r\n');}
if(require.main===module)fs.writeFileSync(path.join(__dirname,'../harness/distribution/Install.cmd'),buildLauncher(),'ascii');
module.exports={inlinePowerShell,buildLauncher};
