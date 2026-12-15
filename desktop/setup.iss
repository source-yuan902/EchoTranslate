[Setup]
AppId=EchoTranslate.source-yuan902
AppName=EchoTranslate
AppVersion=2.0.0
AppPublisher=source-yuan902
AppPublisherURL=https://github.com/source-yuan902/EchoTranslate
DefaultDirName={localappdata}\Programs\EchoTranslate
UninstallDisplayIcon={app}\EchoTranslate.exe
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
WizardStyle=modern
SetupIconFile=..\.desktop-build\echo.ico
OutputDir=..\dist
OutputBaseFilename=EchoTranslate-2.0.0-Setup-x64
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=no

[Languages]
Name: "zh"; MessagesFile: "..\.desktop-build\ChineseSimplified.isl"

[Files]
Source: "..\dist\EchoTranslate-win-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Icons]
Name: "{autoprograms}\EchoTranslate"; Filename: "{app}\EchoTranslate.exe"
Name: "{autodesktop}\EchoTranslate"; Filename: "{app}\EchoTranslate.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\EchoTranslate.exe"; Description: "{cm:LaunchProgram,EchoTranslate}"; Flags: nowait postinstall skipifsilent
