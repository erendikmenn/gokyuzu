# card-clock.ps1 <file.csv> [seconds between two readings, 2] [readings, 0: until stopped]: the AMD card's own sensors (the driver's atiadlxx.dll, reading only) beside a measurement.
# One row: epoch ms, then sensor=value of every sensor the card reports (ADLSensorType: 1 graphics clock MHz, 2 memory clock MHz, 8 temperature, 19 load %, 23 power W ...).
param([string]$file, [int]$every = 2, [int]$count = 0)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Adl {
  delegate IntPtr Alloc(int n); static readonly Alloc A = n => Marshal.AllocHGlobal(n); static IntPtr ctx;
  [DllImport("atiadlxx.dll")] static extern int ADL2_Main_Control_Create(Alloc a, int connected, out IntPtr ctx);
  [DllImport("atiadlxx.dll")] static extern int ADL2_Adapter_NumberOfAdapters_Get(IntPtr ctx, out int n);
  [DllImport("atiadlxx.dll")] static extern int ADL2_New_QueryPMLogData_Get(IntPtr ctx, int adapter, IntPtr data);
  public static int Open() { return ADL2_Main_Control_Create(A, 1, out ctx); }
  public static string Read() { int n; ADL2_Adapter_NumberOfAdapters_Get(ctx, out n); IntPtr p = Marshal.AllocHGlobal(8192);
    try { for (int i = 0; i < n; i++) { for (int k = 0; k < 8192; k += 4) Marshal.WriteInt32(p, k, 0); Marshal.WriteInt32(p, 2052); int r = ADL2_New_QueryPMLogData_Get(ctx, i, p); if (r != 0) { if (i == n - 1) return "error=" + r; continue; }
      var s = new StringBuilder(); for (int k = 0; k < 256; k++) if (Marshal.ReadInt32(p, 4 + k * 8) != 0) s.Append(',').Append(k).Append('=').Append(Marshal.ReadInt32(p, 8 + k * 8)); return s.ToString(1, Math.Max(0, s.Length - 1)); } return "none"; } finally { Marshal.FreeHGlobal(p); } }
}
'@
$r = [Adl]::Open(); if ($r -ne 0) { "0,open=$r" | Out-File $file -Encoding ascii; exit 1 }
for ($i = 0; $count -eq 0 -or $i -lt $count; $i++) { "$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()),$([Adl]::Read())" | Out-File $file -Append -Encoding ascii; Start-Sleep -Seconds $every }
