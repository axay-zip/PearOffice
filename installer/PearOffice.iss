; PearOffice Windows Installer (Inno Setup 6)
; Produces a self-contained per-user installer bundling the Tauri v2 shell,
; offline ONLYOFFICE sdkjs (word/slide/cell/common), self-built x2t.exe,
; bundled Node.js runtime, original templates, and licence notices.

#ifndef AppVersion
  #define AppVersion "0.1.0"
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
AppPublisher=PearOffice
AppPublisherURL=https://github.com/axay-zip/PearOffice
AppSupportURL=https://github.com/axay-zip/PearOffice
DefaultDirName={localappdata}\Programs\PearOffice
DefaultGroupName=PearOffice
AllowNoIcons=yes
LicenseFile={#StageDir}\LICENSE-COMBINED.txt
OutputDir={#OutputDir}
OutputBaseFilename=PearOffice-Setup-{#AppVersion}-win-x64
SetupIconFile={#StageDir}\icon.ico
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
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\PearOffice"; Filename: "{app}\pearoffice-tauri.exe"; WorkingDir: "{app}"; IconFilename: "{app}\pearoffice-tauri.exe"
Name: "{group}\Uninstall PearOffice"; Filename: "{uninstallexe}"
Name: "{autodesktop}\PearOffice"; Filename: "{app}\pearoffice-tauri.exe"; WorkingDir: "{app}"; IconFilename: "{app}\pearoffice-tauri.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\pearoffice-tauri.exe"; Description: "{cm:LaunchProgram,PearOffice}"; Flags: nowait postinstall skipifsilent
