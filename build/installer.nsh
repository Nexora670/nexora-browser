; Register Nexora Browser as a browser candidate for Windows "Default apps".
; Windows still requires the user to pick it as the default browser there.
; SHELL_CONTEXT is HKCU for a per-user install and HKLM for an all-users install.

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser" "" "Nexora Browser"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser" "LocalizedString" "Nexora Browser"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\shell\open\command" "" '"$appExe"'
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities" "ApplicationName" "Nexora Browser"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities" "ApplicationDescription" "Nexora Browser - Browser im Nexora-Stil mit Werbeblocker"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities" "ApplicationIcon" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities\Startmenu" "StartMenuInternet" "Nexora Browser"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities\URLAssociations" "http" "NexoraBrowserHTML"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities\URLAssociations" "https" "NexoraBrowserHTML"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML" "" "Nexora Browser Webseite"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\Application" "ApplicationName" "Nexora Browser"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\Application" "ApplicationDescription" "Nexora Browser - Browser im Nexora-Stil mit Werbeblocker"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\Application" "ApplicationIcon" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\Application" "ApplicationCompany" "Nexora670"
  WriteRegStr SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML\shell\open\command" "" '"$appExe" "%1"'
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "Nexora Browser" "Software\Clients\StartMenuInternet\Nexora Browser\Capabilities"
  ; HKCU\Software\Classes wins over HKLM in the merged HKCR view; remove stale
  ; per-user entries from an earlier portable/current-user run on an all-users install.
  ${If} $installMode == "all"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Nexora Browser"
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Nexora Browser"
    DeleteRegKey HKCU "Software\Classes\NexoraBrowserHTML"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend

!macro customUnInstall
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "Nexora Browser"
  DeleteRegKey SHELL_CONTEXT "Software\Clients\StartMenuInternet\Nexora Browser"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\NexoraBrowserHTML"
  ${If} $installMode == "all"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Nexora Browser"
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Nexora Browser"
    DeleteRegKey HKCU "Software\Classes\NexoraBrowserHTML"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend
