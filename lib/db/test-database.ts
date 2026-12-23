import { execFileSync } from "node:child_process";
import { parse as parsePostgresConnectionString } from "pg-connection-string";

const allowedLoopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const connectionOverrideParameters = ["host", "hostaddr", "service", "port"];

const windowsPostgresListenerCheck = String.raw`
$ErrorActionPreference = 'Stop'
try {
  $service = Get-CimInstance -ClassName Win32_Service -Filter "Name = 'postgresql-x64-17'"
  if ($null -eq $service -or $service.State -ne 'Running' -or $service.ProcessId -le 0) { exit 1 }

  $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 5432 -ErrorAction Stop)
  if ($listeners.Count -eq 0) { exit 2 }

  $processes = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop)
  $processById = @{}
  foreach ($process in $processes) {
    $processById[[int]$process.ProcessId] = $process
  }

  $serviceProcessId = [int]$service.ProcessId
  $serviceProcess = $processById[$serviceProcessId]
  if ($null -eq $serviceProcess -or $serviceProcess.Name -ne 'pg_ctl.exe') { exit 3 }

  foreach ($listener in $listeners) {
    if ($listener.LocalAddress -notin @('127.0.0.1', '::1')) { exit 4 }

    $listenerProcessId = [int]$listener.OwningProcess
    $listenerProcess = $processById[$listenerProcessId]
    if ($null -eq $listenerProcess -or $listenerProcess.Name -ne 'postgres.exe') { exit 5 }

    $currentProcessId = $listenerProcessId
    $seenProcessIds = @{}
    $ownedByExpectedService = $false
    for ($depth = 0; $depth -lt 32; $depth++) {
      if ($currentProcessId -eq $serviceProcessId) {
        $ownedByExpectedService = $true
        break
      }
      if ($seenProcessIds.ContainsKey($currentProcessId)) { break }
      $seenProcessIds[$currentProcessId] = $true
      $currentProcess = $processById[$currentProcessId]
      if ($null -eq $currentProcess) { break }
      $currentProcessId = [int]$currentProcess.ParentProcessId
      if ($currentProcessId -le 0) { break }
    }

    if (-not $ownedByExpectedService) { exit 6 }
  }

  [Console]::Out.Write('VERIFIED')
} catch {
  exit 7
}
`;

type PowerShellScriptRunner = (script: string) => string;

function runWindowsPowerShellCheck(script: string): string {
  return execFileSync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", timeout: 10_000, windowsHide: true },
  );
}

export function assertWindowsLocalPostgresServiceListener(
  runScript: PowerShellScriptRunner = runWindowsPowerShellCheck,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== "win32") {
    throw new Error("Local PostgreSQL service ownership can only be verified on Windows.");
  }

  let output: string;
  try {
    output = runScript(windowsPostgresListenerCheck);
  } catch {
    throw new Error(
      "Unable to verify that the PostgreSQL 17 service owns the loopback listener on port 5432.",
    );
  }

  if (output.trim() !== "VERIFIED") {
    throw new Error(
      "Unable to verify that the PostgreSQL 17 service owns the loopback listener on port 5432.",
    );
  }
}

export function getSafeLocalTestDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new Error("TEST_DATABASE_URL must be explicitly configured.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("TEST_DATABASE_URL must use PostgreSQL.");
  }

  if (connectionOverrideParameters.some((parameter) => url.searchParams.has(parameter))) {
    throw new Error("TEST_DATABASE_URL must not override the PostgreSQL connection target.");
  }

  let connection: ReturnType<typeof parsePostgresConnectionString>;
  try {
    connection = parsePostgresConnectionString(value);
  } catch {
    throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const normalizeHost = (hostname: string) =>
    hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const urlHost = normalizeHost(url.hostname);
  const driverHost =
    typeof connection.host === "string" ? normalizeHost(connection.host) : "";

  if (
    !allowedLoopbackHosts.has(urlHost) ||
    !allowedLoopbackHosts.has(driverHost)
  ) {
    throw new Error("Integration tests are restricted to local loopback PostgreSQL hosts.");
  }

  if (url.port !== "5432" || connection.port !== "5432") {
    throw new Error("The local integration database must use PostgreSQL port 5432.");
  }

  if (connection.database !== "coy_discover_test") {
    throw new Error("The local integration database must be named coy_discover_test.");
  }

  return value;
}
