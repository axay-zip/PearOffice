; PearOffice Windows Installer (Inno Setup 6)
; Produces a self-contained per-user installer bundling the Tauri v2 shell,
; offline ONLYOFFICE sdkjs (word/slide/cell/common), self-built x2t.exe,
; bundled Node.js runtime, original templates, and licence notices.

#ifndef AppVersion
  #define AppVersion "0.2.0"
#endif
#ifndef StageDir
  #define StageDir "..\dist\stage"
#endif
#ifndef OutputDir
  #define OutputDir "..\dist"
#endif

[Setup]
AppId={{8E3F7B12-4A9C-4D25-9B61-3C8E2F4A7D10}
AppName=PearOffice
AppVersion={#AppVersion}
AppVerName=PearOffice {#AppVersion}
VersionInfoVersion={#AppVersion}
VersionInfoProductName=PearOffice
VersionInfoProductVersion={#AppVersion}
AppPublisher=PearOffice
AppPublisherURL=https://github.com/axay-zip/PearOffice
AppSupportURL=https://github.com/axay-zip/PearOffice
DefaultDirName={localappdata}\Programs\PearOffice
DefaultGroupName=PearOffice
UsePreviousAppDir=yes
UsePreviousTasks=yes
AllowNoIcons=yes
LicenseFile={#StageDir}\LICENSE-COMBINED.txt
OutputDir={#OutputDir}
OutputBaseFilename=PearOffice-Setup-{#AppVersion}-win-x64
SetupIconFile={#StageDir}\icon.ico
UninstallDisplayName=PearOffice {#AppVersion}
UninstallDisplayIcon={app}\pearoffice-tauri.exe
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DisableProgramGroupPage=yes
CloseApplications=yes
CloseApplicationsFilter=pearoffice-tauri.exe
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; Remove obsolete files from previous versions before unpacking the new version.
Type: filesandordirs; Name: "{app}\src"
Type: filesandordirs; Name: "{app}\packages"
Type: filesandordirs; Name: "{app}\licenses"
Type: filesandordirs; Name: "{app}\vendor\sdkjs"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\PearOffice"; Filename: "{app}\pearoffice-tauri.exe"; WorkingDir: "{app}"; IconFilename: "{app}\pearoffice-tauri.exe"
Name: "{group}\Uninstall PearOffice"; Filename: "{uninstallexe}"
Name: "{autodesktop}\PearOffice"; Filename: "{app}\pearoffice-tauri.exe"; WorkingDir: "{app}"; IconFilename: "{app}\pearoffice-tauri.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\pearoffice-tauri.exe"; Description: "{cm:LaunchProgram,PearOffice}"; Flags: nowait postinstall skipifsilent

[Code]
const
  UninstallRegKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E3F7B12-4A9C-4D25-9B61-3C8E2F4A7D10}_is1';

function GetInstalledVersion(): String;
var
  Ver: String;
begin
  Result := '';
  if RegQueryStringValue(HKCU, UninstallRegKey, 'DisplayVersion', Ver) then
    Result := Ver
  else if RegQueryStringValue(HKLM, UninstallRegKey, 'DisplayVersion', Ver) then
    Result := Ver;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  PrevVer: String;
  ResultCode: Integer;
begin
  Result := '';
  PrevVer := GetInstalledVersion();
  if PrevVer <> '' then
  begin
    Log(Format('Updating PearOffice from %s to %s', [PrevVer, '{#AppVersion}']));
    // Ensure any running shell binary is stopped before overwriting files during silent/interactive updates.
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM pearoffice-tauri.exe /F', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;

procedure InitializeWizard();
var
  PrevVer: String;
begin
  PrevVer := GetInstalledVersion();
  if PrevVer <> '' then
  begin
    WizardForm.WelcomeLabel1.Caption := 'Update PearOffice to ' + '{#AppVersion}';
    WizardForm.WelcomeLabel2.Caption :=
      'Setup detected PearOffice ' + PrevVer + ' installed on this computer.' + #13#10 + #13#10 +
      'Continuing will update it in place to version ' + '{#AppVersion}' +
      ' while preserving your preferences.';
  end;
end;
