; Larger compression dictionary reduces download size; runtime memory is unchanged.
SetCompressorDictSize 64
; Current-user startup; preserve an explicit opt-out across upgrades.
!include "${__FILEDIR__}\background-command.nsh"
!macro NSIS_HOOK_POSTINSTALL
  Delete "$DESKTOP\Console Deck.lnk"
  Delete "$SMPROGRAMS\Console Deck.lnk"
  Delete "$INSTDIR\console-deck.exe"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ConsoleDeck"
  ClearErrors
  ReadRegDWORD $0 HKCU "Software\ConsoleDeck" "StartupEnabled"
  ${If} ${Errors}
    StrCpy $0 0
  ${EndIf}
  ${If} $0 != 0
    WriteRegDWORD HKCU "Software\ConsoleDeck" "StartupEnabled" 1
    !insertmacro PlayframeBackgroundCommand $1
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Playframe" $1
  ${EndIf}
  !insertmacro PlayframeBackgroundCommand $1
  ReadEnvStr $2 "PLAYFRAME_NO_AUTORUN"
  ${If} $2 != "1"
    Exec $1
  ${EndIf}
!macroend
!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Playframe"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ConsoleDeck"
  ; Keep the explicit startup preference for a later reinstall/upgrade.
!macroend
