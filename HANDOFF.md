# Cantiere – riepilogo per riprendere il progetto (5 novembre 2026)

Chat web personale (PWA) per parlare con **Claude Code installato sul NAS** e fargli sviluppare app direttamente lì. Stessa impostazione della Dispensa: solo libreria standard Python, niente Docker/pip, Tailscale per l'HTTPS. La usa solo Mattia (abbonamento Claude Max via token `claude setup-token`).

## Architettura
| File | Ruolo |
|---|---|
| `server.py` | server HTTP + API JSON + SQLite (`cantiere.db`); per ogni messaggio avvia `claude -p --output-format stream-json --verbose --include-partial-messages --permission-mode <modo> [--model] [--resume <sessione>]` nella cartella della conversazione, prompt via stdin; trasforma il flusso in eventi semplici (`text_start`, `text`, `tool`, `result`, `done`) e li manda al telefono con Server-Sent Events. La risposta continua anche se il telefono si disconnette; a fine risposta viene salvata nel db |
| `app/index.html`, `app/app.js`, `app/sw.js` | PWA: elenco conversazioni, chat con Markdown, strumenti usati (comandi, file letti/scritti) richiudibili, allegati, scelta modo/modello, impostazioni |
| `imposta-password.py` | password PBKDF2 in `auth.json` (`esci-tutti` scollega tutti i dispositivi) |
| `team.py` | "postino" dei team: i membri lo lanciano (`invia <ruolo>`, `membri`); parla col server su 127.0.0.1 con la chiave `CANTIERE_KEY` che vale solo durante la risposta |
| `update.py` | aggiornamento da GitHub (`main` di metpao99/cantiere) o da zip (`--zip`): backup db in `backups/`, sostituisce solo il codice, riavvia |
| `start.sh` | avvio in background (porta 8766, ROOT = home) |
| `tailscale-https.sh` | usa il Tailscale della Dispensa: `serve --bg --https=8443 http://127.0.0.1:8766` |

Dati/segreti mai toccati dagli aggiornamenti: `cantiere.db`, `auth.json`, `claude-token.json`, `istruzioni.md`, `backups/`.

## Decisioni
- `claude -p` + `--resume` invece dell'Agent SDK: niente Node/npm da installare, usa il Claude Code già presente e l'abbonamento (richieste solo del proprietario).
- Tre modi di permesso: `plan`, `acceptEdits` (default; blocca programmi/installazioni e la chat lo segnala), `bypassPermissions` ("Autonomo"). Nessuna richiesta di permesso interattiva (in `-p` non esiste senza un server MCP apposito).
- Massimo 2 risposte contemporanee (4 GB di RAM), timeout 45 min per risposta.
- Le cartelle si scelgono solo sotto la home (`--root`); cartelle nascoste non mostrate.
- Protezione: password + cookie HttpOnly/SameSite=Strict 90 gg, blocco 1 min dopo 5 tentativi errati, richieste di modifica solo con JSON (anti-CSRF).

## Idee successive
- Approvare i singoli comandi dal telefono (`--permission-prompt-tool` con un piccolo server MCP).
- Notifica Web Push a fine risposta (riusare `webpush.py` della Dispensa).
- Anteprima delle app create (link alla porta dell'app in sviluppo).
- Pubblicazione su GitHub come per la Dispensa.

## Team (v1.0)
- Scheda **Team** nella barra laterale; le chat singole restano per il botta e risposta.
- Un team = 2–6 conversazioni (`convs.team_id`, `convs.role`) in una cartella base o in sottocartelle.
  Le chat dei membri non compaiono nella lista Chat ma si aprono toccando il membro (pulsante "← Team" per tornare).
- I membri ricevono nelle istruzioni di sistema chi sono e come scrivere agli altri (`team_prompt`), e il
  permesso `--allowedTools "Bash(python3 …/team.py:*)"` anche in modo "Modifica file".
- Messaggi: tabella `inbox` → `dispatch()` li consegna quando il membro è fermo e c'è un posto (MAX_RUNS);
  più messaggi in coda diventano un solo turno. `dispatch()` gira anche a fine di ogni risposta e all'avvio.
- Anti-ciclo: `teams.hops` conta gli scambi automatici; oltre `max_hops` (default 8) `team.py` rifiuta;
  si azzera quando scrive l'utente (vista team o chat del membro).
- La vista team è una cronologia unica (messaggi tra membri + testo finale di ogni turno), aggiornata ogni 2,5 s
  mentre qualcuno lavora.
- Permessi dei membri (v1.3): toccando un membro si apre la sua scheda (modo, modello, effort, **cartelle in più**
  → `--add-dir`, colonna `convs.dirs`). I membri ricevono sempre anche la cartella del team. I blocchi
  (`meta.denied`) compaiono nella cronologia del team con il pulsante per aprire la scheda; "Salva e fai riprovare"
  manda al membro un messaggio con i nuovi permessi. Le approvazioni una per una non esistono (`claude -p`).
  La stessa scheda si apre dai "…" delle chat singole (rinomina, cartelle in più, elimina).

## Grafica v2.0 (stile iOS 26)
Blocco CSS "v2" in fondo allo `<style>` di `index.html` (sovrascrive le regole vecchie):
barre in vetro (`backdrop-filter`) con i messaggi che scorrono sotto (`--toph`/`--compoh` misurate con
ResizeObserver), animazioni a molla (`--spring`, CSS `linear()`), finestre come fogli dal basso sul telefono,
passaggio tra schermate con View Transitions (`go()`), comparsa animata solo degli elementi nuovi (`animNew`),
indicatore a puntini e cursore durante la scrittura, evidenziatore del codice `highlight()` senza librerie
(colori con contrasto ≥ 4,5:1 su tutti i temi). `prefers-reduced-motion` spegne le animazioni.
- Vista Ufficio (v3.0): interruttore Cronologia/Ufficio nella riga dei membri (`S.teamView`, salvato sul
  dispositivo). Il server aggiunge a ogni membro `activity` (`run_activity`: ultimo blocco della risposta in
  corso → pensa / scrive / strumento / messaggio a un collega). `renderOffice` aggiorna le scrivanie senza
  ridisegnarle (le animazioni CSS non ripartono); stati: idle, think, write, read, edit, command, web, plan,
  message (aeroplanino, la scrivania del destinatario si illumina), queued, blocked.
- Ufficio in pixel art (v3.2): canvas 176×132 ingrandito con `image-rendering:pixelated`, stanza in
  assonometria (`isoP`, `isoBox`), fino a 6 postazioni (`SLOTS`), personaggi di spalle davanti al monitor;
  contenuto dello schermo e oggetti sopra la testa secondo lo stato (`deskState`); aeroplanino tra le teste.
  Animazione a ~8 fps solo con la vista aperta e l'app visibile (`officeLoop`). Nomi in HTML sopra la canvas.
- Utilizzo dell'abbonamento (v3.7): ogni risposta di `claude -p` in stream-json contiene un `rate_limit_event`
  con `unifiedWindows.five_hour/seven_day` (utilization 0–1, resetsAt). Il server lo salva in `usage.json`
  (protetto, non nel repo) e lo espone su `/api/usage`; "Aggiorna ora" fa una micro-domanda a Haiku
  (`refresh_usage`). Il token di `setup-token` non può usare `/api/oauth/usage` (manca lo scope user:profile).
- Ufficio (v3.10): `team_prompt` aggiunge il regolamento `~/modello-webapp/UFFICIO.md` (variabile `CANTIERE_UFFICIO`,
  riletto se cambia) e lo stato del budget. Budget a fasce (`budget_state`): lun–ven 8–18 stop al 40% della finestra
  di 5 ore, altrimenti 85%; settimana 90%. Oltre soglia `/api/agent/send` rifiuta i messaggi tra membri (i messaggi
  dell'utente passano). `MAX_HOPS` di default 25 per i nuovi team.
- «Team collaborativo» (v3.11): colonna `teams.collab` (0 di default, anche per i team esistenti). Solo se è attivo
  `team_prompt` aggiunge regolamento e budget, `/api/agent/send` applica il budget e il limite di scambi parte da 25
  (`OFFICE_HOPS`); i team normali restano come prima (8 scambi). Interruttore in «Nuovo team» e nelle opzioni del team.
- Ufficio vivo (v3.12, solo team collaborativi): `team_phase` legge la fase dalla lavagna (`ufficio/ATTIVITA.md`
  più recente tra cartella del team, dei membri e un livello sotto) → testo in cima all'ufficio; con
  brainstorming/riunione/piano chi è in pausa va alla lavagna. `officeEvents` confronta la cronologia: un messaggio
  tra membri fa alzare il mittente che va dal collega (`startWalk`, percorsi per corridoi `walkRoute`), i messaggi
  dell'utente fanno cadere una busta. Chi è in pausa ogni tanto va al caffè o alla finestra (`officeLife`).
- v3.13: la v3.12 chiamava `route` anche la funzione dei percorsi e sovrascriveva la navigazione (chat non si aprivano).
  Attenzione ai nomi di funzione già usati in app.js: non ci sono moduli, tutto è globale.
- Velocità (v3.17): le chat arrivano a pezzi (`/api/convs/<id>?limit=30`, "Mostra messaggi precedenti") e senza i
  dettagli degli strumenti (`slim_blocks`; si caricano aprendo lo strumento con `/api/tool`). Il team manda una firma
  (`sig` = numero e ultimo id dei messaggi): se il telefono ce l'ha già, risposta senza cronologia (`same`).
  Cronologia del team: ultimi 80 elementi. Misure su Gioco politico: chat 3,5 MB → 142 KB, controllo team 710 → 0,8 KB.
- «Palazzo» (v3.18, sostituisce la stanza in assonometria v3.2–v3.12): sezione di un palazzo con una stanza per attività
  (Studio ragiona/scrive, Posta messaggi, Archivio legge/web, Officina modifica/salva, Laboratorio prove/comandi, Salotto
  pausa); i personaggi si spostano per la scala centrale, le stanze vuote sono in penombra. Tutto dentro `renderOffice`
  (funzione chiusa: nessun nome globale nuovo). Un tocco apre la scheda: frase, incarico, passi per stanza, chat, impostazioni.
  Server: quasi tutto passa da Bash, quindi `step_kind`/`step_label` ricavano attività e oggetto dal comando (~97% dei passi
  veri riconosciuti); `run_activity(full)` aggiunge `phrase` (ultimo testo), `steps`, `errors`; `mission` = ultimo messaggio
  ricevuto; `energy` = quanto resta della finestra di 5 ore. `STAY` tiene il personaggio nella stanza 8 s dopo lo strumento.
  Team collaborativi: con brainstorming/piano chi è in pausa va nello Studio; chi manda un messaggio passa dalla Posta.
- Per modificare il Cantiere usare un clone a parte (es. `~/.cache/cantiere-lavoro`), mai la cartella in uso: i file di
  `app/` sono serviti subito, mentre `server.py` cambia solo al riavvio. Si installa da Impostazioni → Aggiorna.
- Menu «Link» (v3.19): icona a catena nella barra in alto → link comparsi nelle chat, di questa chat/team o tutti. `links.py`
  legge solo i messaggi nuovi (elenco in memoria), riunisce gli indirizzi della stessa app (l'IP di casa cambia; mappa HTTPS
  letta da `tailscale serve status --json`, sola lettura), prende il titolo dalla pagina e controlla se risponde (porte
  8765–8799 su 127.0.0.1, valido 90 s). Quelle che non rispondono stanno in un gruppo chiuso in fondo.
