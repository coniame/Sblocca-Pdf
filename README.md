# Sblocca PDF

Applicazione desktop per i PDF che si aprono ma vietano la copia del testo.
Li sblocca appena li apri e ne ricava il testo pulito, pronto da incollare dove ti serve.
Funziona senza internet: i documenti non lasciano mai il computer.

## Cosa fa

- **Riconosce il tipo di PDF** appena lo aggiungi:
  - *Sbloccato*: si apriva senza password ma vietava copia e modifica. Il blocco è solo un'impostazione del file:
    il programma lo supera subito e il testo c'è tutto.
  - *Nessun blocco*: il PDF è già libero.
  - *Serve la password*: non si apre senza password. Se la conosci, la scrivi nella scheda: il programma lo apre,
    ne mostra il testo e ne salva una copia che non la chiede più.
  - *Scansione*: contiene solo le immagini delle pagine. Si può sbloccare, e **Riconosci il testo** lo legge con
    l'OCR ([Tesseract](https://github.com/naptha/tesseract.js), lingua italiana inclusa, senza internet).
- **Aggiungi i PDF** con *Scegli PDF* (<kbd>Ctrl</kbd>+<kbd>O</kbd>) o trascinandoli nella finestra; trascinando una
  cartella vengono aggiunti tutti i PDF che contiene, anche nelle sottocartelle. Durante la lettura la scheda mostra
  a che pagina è arrivato.
- **Salva PDF sbloccato**: salva una copia identica senza restrizioni (con [qpdf](https://qpdf.sourceforge.io/)), con
  il nome `… - sbloccato.pdf` nella cartella dell'originale. L'originale non viene toccato.
  Con più PDF in elenco, *Salva tutti sbloccati* li salva tutti accanto agli originali senza chiedere nulla.
- **Testo pulito**, pronto da incollare:
  - toglie intestazioni e piè di pagina ripetuti in testa e in fondo a ogni pagina (numeri di pagina come «2 di 17»,
    date di aggiornamento, codici e denominazioni ripetuti);
  - a scelta toglie anche la copertina di riepilogo con dati e indice, le annotazioni a margine e l'attestazione
    finale di conformità della copia;
  - ricuce le righe in paragrafi e riunisce le parole spezzate col trattino a fine riga, anche a cavallo di due pagine;
  - conserva la numerazione degli articoli e ne riconosce il titolo (es. «15) DURATA - …»), distinguendolo dalle voci
    numerate degli elenchi.
- **Copia tutto** mette il testo negli appunti; *Salva in Word…* crea un `.docx` con i titoli in grassetto e il testo
  giustificato; *Salva in testo…* crea un `.txt`.
- **Testo così com'è**: se la pulizia non va bene per un documento (testo su due colonne, tabelle), dà le righe del
  PDF senza alcuna modifica.
- **Pagine**: sopra l'anteprima si sceglie quali pagine tenere (`3`, `2-5`, `4-`); copia e salvataggi seguono la scelta.
- **Cerca** (<kbd>Ctrl</kbd>+<kbd>F</kbd>) evidenzia nel testo pulito tutte le occorrenze; <kbd>Invio</kbd> passa alla
  successiva, <kbd>Maiusc</kbd>+<kbd>Invio</kbd> alla precedente.
- **Togli righe vuote**: toglie le righe vuote tra titoli e paragrafi (restano gli a capo). Vale per l'anteprima,
  la copia, il Word e il testo, e viene ricordato alla riapertura.
- **Grafica a fumetto** in azzurro, con lo Scassinatore: gira la rotella della cassaforte e ascolta gli ingranaggi
  con lo stetoscopio; quando il PDF è sbloccato apre la cassaforte e grida «SBLOCCATO!», e prima che il programma
  si chiuda saluta con la mano (se nel sistema è attivo «riduci movimento», il programma si chiude subito).
  Le sue frasi vengono lette anche dagli screen reader.
- Le opzioni di pulizia, la dimensione e la posizione della finestra vengono ricordate alla riapertura.

### Come riconosce intestazioni e piè di pagina

Il testo viene letto con la posizione di ogni parola. Una riga viene tolta solo se sta nella parte alta o bassa della
pagina **e** ha la forma di un'intestazione nota oppure si ripete in almeno metà delle pagine. Una riga uguale che si
trova nel corpo del testo resta. Le annotazioni a margine sono i tratti di testo che stanno fuori dalla colonna
principale della pagina.

## Installazione

Scarica l'ultima versione dalla pagina **Releases** del repository
(<https://github.com/coniame/sblocca-pdf/releases/latest>) e scegli il file per il tuo sistema:

- **Windows**: `Sblocca-PDF-Setup-x.y.z.exe`: un setup guidato in italiano che permette di scegliere il disco e la
  cartella (proposta: `%LOCALAPPDATA%\Programs\Sblocca PDF`). Si installa solo per l'utente, senza chiedere i
  permessi di amministratore. In alternativa `Sblocca-PDF-Portable-x.y.z-win.zip`, che si estrae in una cartella e si
  avvia senza installare.
- **Mac**: `Sblocca-PDF-x.y.z-mac.dmg`.
- **Linux**: `Sblocca-PDF-x.y.z-linux.AppImage`.

Al primo avvio Windows mostra «Windows ha protetto il PC», perché l'app non è firmata: scegli *Ulteriori
informazioni* e poi *Esegui comunque*.

### Windows Defender

Il programma non contiene nulla di dannoso, ma Defender a volte segnala gli eseguibili **non firmati** e poco
scaricati, soprattutto se fanno cose che somigliano a quelle dei malware: un eseguibile «portatile» che si estrae da
solo in una cartella temporanea, o un programma che toglie protezioni ai PDF. Cosa è stato fatto per ridurre le
segnalazioni:

- la versione portatile non è più un `.exe` che si auto-estrae (il formato più segnalato), ma un archivio `.zip`
  con il programma già pronto;
- l'eseguibile porta nome del prodotto, autore e versione nei dettagli del file;
- dal pacchetto sono stati tolti i moduli che non servono: meno file da analizzare;
- il workflow **Installer** firma gli eseguibili Windows con
  [Azure Artifact Signing](https://azure.microsoft.com/products/artifact-signing) (ex Trusted Signing), appena il
  repository ne ha le credenziali.

Per eliminare del tutto le segnalazioni servono due passi che solo il proprietario del programma può fare:

1. **Firma del codice.** Crea un account Artifact Signing su Azure (piano Basic, a pagamento mensile; verifica che sia
   disponibile per il tuo paese e per i singoli sviluppatori) e un profilo di certificato *Public Trust*. Poi, nelle
   impostazioni del repository:
   - in *Secrets*: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` (di un'app Entra ID a cui hai dato il ruolo
     *Certificate Profile Signer* sul profilo);
   - in *Variables*: `AZURE_SIGN_ENDPOINT` (es. `https://weu.codesigning.azure.net`), `AZURE_SIGN_ACCOUNT`,
     `AZURE_SIGN_PROFILE`, `AZURE_SIGN_PUBLISHER` (il nome che compare nel certificato).

   Dalla Release successiva gli `.exe` escono firmati.
2. **Segnalazione a Microsoft.** Se un file viene comunque bloccato, invialo come falso positivo dal
   [portale di invio file di Microsoft](https://www.microsoft.com/wdsi/filesubmission), scegliendo *Software
   developer*. Di solito l'analisi toglie la segnalazione per quella versione in pochi giorni.

Per pubblicare una nuova versione: aggiorna `version` in `package.json`, poi in **Actions** apri il workflow
**Installer** e premi **Run workflow**. Gli installer vengono creati e pubblicati in una nuova Release.

## Sviluppo

Requisiti: Node.js 22 o successivo.

```bash
npm install
npm start          # compila e avvia l'app
npm run check      # controllo tipi, lint e test
npm run dist       # crea l'installer per il sistema in uso (cartella release/)
npm run dist:portable  # solo Windows: crea anche l'eseguibile portatile in un unico .exe
npm run art        # rigenera icone e immagini del setup da build/icon.svg, build/icon-small.svg e build/art/
```

L'icona (`build/icon.svg`, con una versione semplificata per 16-24 pixel in `build/icon-small.svg`) è la stessa
per programma, setup e disinstallazione. La barra laterale del setup riusa lo scassinatore disegnato in
`src/renderer/index.html`: dopo averlo modificato, lancia `npm run art` e includi i file generati in `build/`.
L'`.exe` portatile non viene pubblicato nelle Release perché è il formato che Defender segnala di più (vedi sopra).

Struttura del codice:

| Percorso | Contenuto |
| --- | --- |
| `src/core/layout.ts` | Righe e tratti di testo dalle posizioni delle parole, colonna del testo principale |
| `src/core/clean.ts` | Pulizia del testo: intestazioni e piè di pagina, copertina, note a margine, paragrafi, articoli (funzioni pure, testate) |
| `src/core/pages.ts` | Intervallo di pagine e conversione del risultato dell'OCR in testo con le posizioni |
| `src/core/names.ts` | Nomi proposti per i file prodotti, senza sovrascrivere quelli esistenti |
| `src/core/limits.ts` | Limiti di sicurezza condivisi per i dati scambiati via IPC |
| `src/main/pdf.ts` | Lettura del PDF con `unpdf`: protezione, password, scansione, testo con le posizioni |
| `src/main/unlock.ts` | Sblocco con qpdf (WebAssembly, `@neslinesli93/qpdf-wasm`), anche dei PDF con password |
| `src/main/ocr.ts` | OCR con Tesseract (WebAssembly) e lingua italiana inclusa |
| `src/main/files.ts` | Ricerca dei PDF nelle cartelle trascinate |
| `src/main/window-state.ts` | Dimensione e posizione della finestra ricordate |
| `src/main/word.ts` | Esportazione in Word con `docx` |
| `src/main/main.ts` | Finestra Electron, menu e canali IPC |
| `src/renderer/app.ts` | Interfaccia: elenco, scheda del PDF, azioni |
| `src/renderer/` | Moduli dell'interfaccia (`dom`, `entry`, `messages`, `inspector`, `find`, `ocr`, `prefs`) e stili in `styles/` |
| `test/` | Test con pagine e PDF di esempio costruiti nei test, senza documenti reali |

L'interfaccia gira isolata (`contextIsolation` e `sandbox` attivi) e comunica con il processo principale
solo tramite le funzioni esposte in `src/main/preload.ts`. Il processo principale legge solo i PDF che l'utente ha
scelto nel dialogo o trascinato nella finestra, e apre solo i file che il programma stesso ha creato.
