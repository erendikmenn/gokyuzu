# Sensors beside a measurement on Windows (tools/perf/win/agent.mjs starts it): one JSON line every few seconds. Counter classes are read through
# CIM because Get-Counter's names are translated on a Turkish Windows. idle: seconds since the player last touched mouse or keyboard.
param([string]$Out, [int]$Every = 4)
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Idle { [StructLayout(LayoutKind.Sequential)] struct L { public uint s; public uint t; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  public static double Seconds() { L l = new L(); l.s = 8; GetLastInputInfo(ref l); return unchecked((uint)Environment.TickCount - l.t) / 1000.0; } }
'@
if ((Get-Item $Out).Length -gt 20MB) { Move-Item -Force $Out "$Out.old" }
while ($true) {
  $o = [ordered]@{ t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); idle = [math]::Round([Idle]::Seconds(), 1); locked = [bool](Get-Process LogonUI) }
  $c = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  $o.cpu = $c.PercentProcessorUtility; $o.clock = $c.PercentProcessorPerformance   # clock: % of the base clock
  $z = Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | Sort-Object Temperature -Descending | Select-Object -First 1
  if ($z) { $o.temp = $z.Temperature - 273 }
  $b = Get-CimInstance Win32_Battery; if ($b) { $o.battery = $b.EstimatedChargeRemaining; $o.mains = $b.BatteryStatus -ne 1 }
  $o.freeMB = [int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
  $g = @{}   # busy share per card (LUID) and engine, summed over the processes
  foreach ($e in Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "UtilizationPercentage > 0") {
    if ($e.Name -match 'luid_(0x\w+_0x\w+)_phys_\d+_eng_\d+_engtype_(\w+)') { $k = $Matches[1].Substring(11) + ' ' + $Matches[2]; $g[$k] = [int]$g[$k] + [int]$e.UtilizationPercentage } }
  $o.gpu = $g
  $m = @{}; foreach ($e in Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory) { if ($e.Name -match 'luid_(0x\w+_0x\w+)') { $m[$Matches[1].Substring(11)] = @([int]($e.DedicatedUsage / 1MB), [int]($e.SharedUsage / 1MB)) } }
  $o.gpuMB = $m
  Add-Content -Path $Out -Value ($o | ConvertTo-Json -Compress -Depth 4) -Encoding UTF8
  Start-Sleep -Seconds $Every
}
