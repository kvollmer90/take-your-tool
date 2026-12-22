# Hilfsdatei fuer pc-fernsteuerung-einrichten.ps1 und -entfernen.ps1 (nicht einzeln starten).
# Vergibt oder entzieht einem Konto genau ein Windows-Benutzerrecht (lokale Sicherheitsrichtlinie).
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Principal;
public static class PcRecht {
  [StructLayout(LayoutKind.Sequential)] struct LSA_UNICODE_STRING { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
  [StructLayout(LayoutKind.Sequential)] struct LSA_OBJECT_ATTRIBUTES { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
  [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr systemName, ref LSA_OBJECT_ATTRIBUTES oa, uint access, out IntPtr handle);
  [DllImport("advapi32.dll")] static extern uint LsaAddAccountRights(IntPtr handle, byte[] sid, LSA_UNICODE_STRING[] rights, uint count);
  [DllImport("advapi32.dll")] static extern uint LsaRemoveAccountRights(IntPtr handle, byte[] sid, bool all, LSA_UNICODE_STRING[] rights, uint count);
  [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr handle);
  [DllImport("advapi32.dll")] static extern int LsaNtStatusToWinError(uint status);
  public static void Set(string sidText, string right, bool add) {
    SecurityIdentifier sid = new SecurityIdentifier(sidText);
    byte[] raw = new byte[sid.BinaryLength]; sid.GetBinaryForm(raw, 0);
    LSA_OBJECT_ATTRIBUTES oa = new LSA_OBJECT_ATTRIBUTES(); oa.Length = Marshal.SizeOf(typeof(LSA_OBJECT_ATTRIBUTES));
    IntPtr handle;
    uint st = LsaOpenPolicy(IntPtr.Zero, ref oa, 0x000F0FFF, out handle);
    if (st != 0) throw new Win32Exception(LsaNtStatusToWinError(st));
    LSA_UNICODE_STRING[] us = new LSA_UNICODE_STRING[1];
    us[0].Buffer = Marshal.StringToHGlobalUni(right);
    us[0].Length = (ushort)(right.Length * 2);
    us[0].MaximumLength = (ushort)(right.Length * 2 + 2);
    try { st = add ? LsaAddAccountRights(handle, raw, us, 1) : LsaRemoveAccountRights(handle, raw, false, us, 1); }
    finally { Marshal.FreeHGlobal(us[0].Buffer); LsaClose(handle); }
    // Beim Entziehen ist "hatte das Recht gar nicht" (0xC0000034) kein Fehler
    if (st != 0 && !(!add && st == 0xC0000034)) throw new Win32Exception(LsaNtStatusToWinError(st));
  }
}
'@
