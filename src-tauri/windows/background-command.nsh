; Quoted executable path, including spaces, for Windows Run and Exec.
!macro PlayframeBackgroundCommand output
  StrCpy ${output} '"$INSTDIR\Playframe.exe" --startup'
!macroend
