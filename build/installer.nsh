; Personalizzazioni del setup di Sblocca PDF (incluse da electron-builder, vedi "nsis.include" in package.json).

!macro customHeader
  ; Testo in basso a sinistra in ogni schermata del setup.
  BrandingText "${PRODUCT_NAME} ${VERSION} · di Pasquale Barone"
  ; Finestre nitide sugli schermi ad alta densità (le immagini sono disegnate a 2×).
  ManifestDPIAware true
!macroend

; Installazione sempre per l'utente corrente: niente richiesta dei permessi di amministratore
; e niente schermata «per tutti gli utenti / solo per me».
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Benvenuto nell'installazione di ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT "${PRODUCT_NAME} è il programma di Pasquale Barone che sblocca la copia dei PDF protetti e ne ricava il testo pulito, pronto da incollare.$\r$\n$\r$\nNella prossima schermata potrai scegliere il disco e la cartella in cui installarlo. Non servono i permessi di amministratore.$\r$\n$\r$\nFai clic su Avanti per continuare."
  !insertmacro MUI_PAGE_WELCOME

  ; Testi delle schermate successive: MUI li legge quando le crea.
  !define MUI_DIRECTORYPAGE_TEXT_TOP "${PRODUCT_NAME} verrà installato nella cartella qui sotto. Per usare un'altra cartella o un altro disco (per esempio D: o E:), fai clic su Sfoglia e sceglila. Fai clic su Installa per iniziare."
  !define MUI_FINISHPAGE_TITLE "${PRODUCT_NAME} è pronto"
  !define MUI_FINISHPAGE_TEXT "L'installazione è terminata. Trovi ${PRODUCT_NAME} nel menu Start e sul desktop.$\r$\n$\r$\nLe impostazioni che avevi già sono state conservate."
  !define MUI_FINISHPAGE_RUN_TEXT "Avvia ${PRODUCT_NAME}"
!macroend
