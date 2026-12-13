# Sblocca PDF

Applicazione desktop per i PDF che si aprono ma vietano la copia del testo.
Li sblocca appena li apri e ne ricava il testo pulito, pronto da incollare dove ti serve.
Funziona senza internet: i documenti non lasciano mai il computer.

## Cosa fa

- **Riconosce il tipo di PDF** appena lo aggiungi:
  - *Sbloccato*: si apriva senza password ma vietava copia e modifica. Il blocco è solo un'impostazione del file:
    il programma lo supera subito e il testo c'è tutto.
  - *Nessun blocco*: il PDF è già libero.
  - *Serve la password*: non si apre senza password, quindi non si può sbloccare.
  - *Scansione*: contiene solo le immagini delle pagine. Si può sbloccare, ma il testo va riconosciuto con un
    programma di OCR.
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
- **Togli righe vuote**: toglie le righe vuote tra titoli e paragrafi (restano gli a capo). Vale per l'anteprima,
  la copia, il Word e il testo, e viene ricordato alla riapertura.
- **Grafica a fumetto** in azzurro, con lo Scassinatore: gira la rotella della cassaforte e ascolta gli ingranaggi
  con lo stetoscopio; quando il PDF è sbloccato apre la cassaforte e grida «SBLOCCATO!», e prima che il programma
  si chiuda saluta con la mano.
- Le opzioni di pulizia vengono ricordate alla riapertura.

### Come riconosce intestazioni e piè di pagina

Il testo viene letto con la posizione di ogni parola. Una riga viene tolta solo se sta nella parte alta o bassa della
pagina **e** ha la forma di un'intestazione nota oppure si ripete in almeno metà delle pagine. Una riga uguale che si
trova nel corpo del testo resta. Le annotazioni a margine sono i tratti di testo che stanno fuori dalla colonna
principale della pagina.

## Installazione

Scarica l'ultima versione dalla pagina **Releases** del repository
(<https://github.com/coniame/sblocca-pdf/releases/latest>) e scegli il file per il tuo sistema:

- **Windows**: `Sblocca-PDF-Setup-x.y.z.exe` (installazione classica) oppure
  `Sblocca-PDF-Portable-x.y.z.exe` (si avvia senza installare).
- **Mac**: `Sblocca-PDF-x.y.z-mac.dmg`.
- **Linux**: `Sblocca-PDF-x.y.z-linux.AppImage`.

Al primo avvio Windows mostra «Windows ha protetto il PC», perché l'app non è firmata: scegli *Ulteriori
informazioni* e poi *Esegui comunque*.

Per pubblicare una nuova versione: aggiorna `version` in `package.json`, poi in **Actions** apri il workflow
**Installer** e premi **Run workflow**. Gli installer vengono creati e pubblicati in una nuova Release.

## Sviluppo

Requisiti: Node.js 22 o successivo.

```bash
npm install
npm start          # compila e avvia l'app
npm run check      # controllo tipi, lint e test
npm run dist       # crea l'installer per il sistema in uso (cartella release/)
```

Struttura del codice:

| Percorso | Contenuto |
| --- | --- |
| `src/core/layout.ts` | Righe e tratti di testo dalle posizioni delle parole, colonna del testo principale |
| `src/core/clean.ts` | Pulizia del testo: intestazioni e piè di pagina, copertina, note a margine, paragrafi, articoli (funzioni pure, testate) |
| `src/core/names.ts` | Nomi proposti per i file prodotti, senza sovrascrivere quelli esistenti |
| `src/main/pdf.ts` | Lettura del PDF con `unpdf`: protezione, scansione, testo con le posizioni |
| `src/main/unlock.ts` | Sblocco con qpdf (WebAssembly, `@neslinesli93/qpdf-wasm`) |
| `src/main/word.ts` | Esportazione in Word con `docx` |
| `src/main/main.ts` | Finestra Electron, menu e canali IPC |
| `src/renderer/` | Interfaccia (HTML, CSS, TypeScript) |
| `test/` | Test con pagine di esempio costruite nei test, senza documenti reali |

L'interfaccia gira isolata (`contextIsolation` e `sandbox` attivi) e comunica con il processo principale
solo tramite le funzioni esposte in `src/main/preload.ts`. Il processo principale agisce solo sui PDF che l'utente
ha aggiunto e sui file che il programma stesso ha creato.
