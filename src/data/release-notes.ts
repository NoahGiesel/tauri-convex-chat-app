/** Novità per versione, dalla più recente. Le lingue senza testo proprio usano l'inglese. */
export interface ReleaseNote {
  /** Numero di versione, oppure "next" per ciò che è già pronto ma non ancora rilasciato. */
  version: string;
  items: { en: string[]; it?: string[] };
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "next",
    items: { en: [], it: [] },
  },
  {
    version: "0.1.52",
    items: {
      en: [
        "New /partite command in direct chats: it lists today's and tomorrow's football matches (top leagues, European cups, national cups and national teams) so you can pin the ones you want to follow. A pinned match shows live in the chat with goal alerts and details, and goes away by itself the morning after",
      ],
      it: [
        "Nuovo comando /partite nelle chat dirette: mostra le partite di calcio di oggi e domani (campionati principali, coppe europee, coppe nazionali e nazionali) per pinnare quelle che vuoi seguire. Una partita pinnata si segue dal vivo nella chat, con gli avvisi dei gol e i dettagli, e sparisce da sola la mattina dopo",
      ],
    },
  },
  {
    version: "0.1.51",
    items: {
      en: [
        "The goal toast now appears inside the chat it belongs to, as a card with both crests and the score. It stays 6 seconds (paused while you hover it or the window is in the background), merges quick goals of the same match, can be closed with X, and opens the match when clicked",
      ],
      it: [
        "Il toast del gol ora compare dentro la chat a cui appartiene, come una card con gli stemmi di entrambe le squadre e il punteggio. Resta 6 secondi (in pausa mentre ci passi sopra o la finestra è in secondo piano), unisce i gol ravvicinati della stessa partita, si chiude con la X e apre la partita al clic",
      ],
    },
  },
  {
    version: "0.1.50",
    items: {
      en: [
        "Goal alerts for pinned football teams now show as a temporary toast above the chat instead of adding a line to the chat, and they also arrive when the opposing team scores",
      ],
      it: [
        "Gli avvisi dei gol delle squadre pinnate ora compaiono come toast temporaneo sopra la chat invece di aggiungere una riga alla chat, e arrivano anche quando segna la squadra avversaria",
      ],
    },
  },
  {
    version: "0.1.49",
    items: {
      en: [
        "Football match pins are more compact: teams and score on the first line, time or match status on the second, so each pin takes much less width",
        "You can now pin up to 5 teams in a chat (it was 3)",
        "Hovering a match pin shows a card with the full team names, the score, the match status and the full date and time",
        "When a pinned team scores, a goal line appears in the chat with the score, the minute and the scorer. A goal that arrives while the chat is open lights up with a colourful glow running around its border for 20 seconds",
      ],
      it: [
        "I pin delle partite di calcio sono più compatti: squadre e punteggio sulla prima riga, orario o stato della partita sulla seconda, così ogni pin occupa molto meno spazio in larghezza",
        "Ora puoi pinnare fino a 5 squadre in una chat (prima erano 3)",
        "Passando col mouse su un pin di una partita compare una card con i nomi interi delle squadre, il punteggio, lo stato della partita e la data e l'ora complete",
        "Quando una squadra pinnata segna, nella chat compare una riga del gol con il punteggio, il minuto e il marcatore. Un gol che arriva a chat aperta si illumina con un alone colorato che gira lungo il bordo per 20 secondi",
      ],
    },
  },
  {
    version: "0.1.48",
    items: {
      en: [
        "Text settings: in Settings › Appearance you can switch the app's typeface between Manrope, DM Sans, Ubuntu, Karla, Caveat, Agrave Pro, Varela Round, Crimson Pro and Josefin Slab, choose the text size (from extra small to extra large) and add space between letters, with a preview of how the text looks",
        "Shared links: when a link has a preview card, the link text above it is hidden, so link and preview are one thing instead of two. A link in the middle of a sentence stays",
        "Images that arrive in a chat you have open now appear with a light glow and shine",
      ],
      it: [
        "Impostazioni del testo: in Impostazioni › Aspetto puoi cambiare il font dell'app tra Manrope, DM Sans, Ubuntu, Karla, Caveat, Agrave Pro, Varela Round, Crimson Pro e Josefin Slab, scegliere la dimensione del testo (da molto piccolo a molto grande) e aggiungere spazio tra le lettere, con un'anteprima di come appare il testo",
        "Link condivisi: quando un link ha la card di anteprima, il testo del link sopra sparisce, così link e anteprima sono una cosa sola invece di due. Un link in mezzo a una frase resta",
        "Le immagini che arrivano in una chat aperta ora compaiono con un leggero bagliore",
      ],
    },
  },
  {
    version: "0.1.46",
    items: {
      en: [
        "New look for YouTube and Spotify previews: frosted-glass cards with rounded corners, a label showing where the content comes from, and the title and Summarize button floating over the video thumbnail (they move below the player while the video plays, so they don't cover its controls)",
      ],
      it: [
        "Nuovo aspetto per le anteprime di YouTube e Spotify: card in vetro smerigliato con angoli arrotondati, un'etichetta che dice da dove viene il contenuto, e titolo e pulsante Riassumi sospesi sulla miniatura del video (passano sotto il player mentre il video gira, così non ne coprono i controlli)",
      ],
    },
  },
  {
    version: "0.1.45",
    items: {
      en: [
        "Custom emoji editor: when you add an emoji (or with the new crop button in “Manage”) you can crop the image, round its corners up to a circle and choose how big it shows in messages, with a live preview of the emoji on its own and inside a sentence. GIFs stay animated",
      ],
      it: [
        "Editor delle emoji personalizzate: quando aggiungi un'emoji (o col nuovo pulsante di ritaglio in «Gestisci») puoi ritagliare l'immagine, arrotondarne gli angoli fino al cerchio e scegliere quanto grande si vede nei messaggi, con l'anteprima dell'emoji da sola e dentro una frase. Le GIF restano animate",
      ],
    },
  },
  {
    version: "0.1.44",
    items: {
      en: [
        "Custom emoji: in the emoji picker, the new “Mine” tab lets you add your own images or GIFs and choose the command for each one. Type :name: in a message (or react with them) and everyone sees the image. Hover over an emoji to see its command, click a friend's emoji to copy it into your set under the name you want, and use “Manage” to rename or remove yours",
      ],
      it: [
        "Emoji personalizzate: nel selettore emoji la nuova scheda «Le mie» ti fa aggiungere immagini o GIF tue e scegliere il comando di ognuna. Scrivi :nome: in un messaggio (o reagisci con esse) e tutti vedono l'immagine. Passa il mouse su un'emoji per vederne il comando, clicca quella di un amico per copiarla nel tuo set col nome che vuoi, e usa «Gestisci» per rinominare o togliere le tue",
      ],
    },
  },
  {
    version: "0.1.43",
    items: {
      en: [
        "New game: /coro (“Fuori dal coro”, Italian only for now) — the AI gives 5 open prompts like “A fruit”, you both type an answer against the clock, and the AI judges them: the rarer a valid answer, the more points it scores (up to 100)",
      ],
      it: [
        "Nuovo gioco: /coro («Fuori dal coro», per ora solo in italiano) — l'AI dà 5 richieste aperte come «Un frutto», rispondete a tempo e l'AI giudica: più una risposta valida è rara, più punti vale (fino a 100)",
      ],
    },
  },
  {
    version: "0.1.42",
    items: {
      en: [
        "Click the photo of a chat's tab, or the tab of the chat already open, to open a panel on the right of the chat: who the person is (or the group, with its info and members), then the chat's photos and videos, starting with the 4 most recent. The arrows page through the older ones, and “Full page” opens them all. In chats with pinned football teams, the media button now sits at the start of the team bar",
      ],
      it: [
        "Clicca la foto nella scheda di una chat, o la scheda della chat già aperta, per aprire un pannello a destra della chat: chi è la persona (o il gruppo, con le sue informazioni e i membri), poi le foto e i video della chat, a partire dai 4 più recenti. Le frecce sfogliano quelli più vecchi e «A tutta pagina» li apre tutti. Nelle chat con squadre di calcio pinnate il pulsante dei media ora sta all'inizio della fila delle squadre",
      ],
    },
  },
  {
    version: "0.1.41",
    items: {
      en: [
        "Wordle Duel: you choose where to play your Run (chat sidebar or separate window) only the first time; after that every Run opens there right away. You can change it in Settings › Preferences",
        "Reply to a message: hover over it and press the arrow. Above your reply everyone sees who wrote the original and how it starts, and clicking it scrolls back to that message. Esc cancels the reply while you type",
        "Besides photos and videos you can now attach documents (up to 50 MB): PDF, ZIP, TXT, CSV, Markdown, JSON, Word, Excel and PowerPoint. In chat they show as a card with name and size; one click opens or downloads them with their real name",
        "Mute a chat or a group: hover over it in the list and press the bell, then pick 1 hour, 8 hours, 24 hours, 1 week or until you turn it back on. A muted chat sends no notifications or sounds and does not count towards the badge on the app icon; its unread messages stay in the list, in grey",
        "Schedule a message: write it and press the clock next to Send, then pick in 1 hour, tonight at 8 PM, tomorrow at 9 AM or any date and time. The message appears in the chat only when it goes out; until then, above the message box you see how many messages you have scheduled. Click there, or open the new “Scheduled” tab in the chat's media, to change their text and time, send them right away or cancel them",
      ],
      it: [
        "Wordle Duel: scegli dove giocare la tua Run (sidebar della chat o finestra esterna) solo la prima volta; dopo ogni Run si apre subito lì. Puoi cambiarlo in Impostazioni › Preferenze",
        "Rispondi a un messaggio: passaci sopra col mouse e premi la freccia. Sopra la tua risposta tutti vedono chi ha scritto l'originale e come inizia, e cliccandola si torna a quel messaggio. Esc annulla la risposta mentre scrivi",
        "Oltre a foto e video ora puoi allegare documenti (fino a 50 MB): PDF, ZIP, TXT, CSV, Markdown, JSON, Word, Excel e PowerPoint. In chat compaiono come una scheda con nome e dimensione; un clic li apre o li scarica con il loro nome vero",
        "Silenzia una chat o un gruppo: passaci sopra nella lista e premi la campanella, poi scegli 1 ora, 8 ore, 24 ore, 1 settimana o finché non la riattivi. Una chat silenziata non manda notifiche né suoni e non conta nel numero sull'icona dell'app; i suoi non letti restano nella lista, in grigio",
        "Programma un messaggio: scrivilo e premi l'orologio accanto a Invia, poi scegli tra 1 ora, stasera alle 20, domani alle 9 o una data e ora qualsiasi. Il messaggio compare in chat solo quando parte; fino ad allora sopra il campo di scrittura vedi quanti messaggi hai programmato. Cliccandoci, o aprendo la nuova scheda «Programmati» nei media della chat, puoi cambiarne testo e ora, mandarli subito o annullarli",
      ],
    },
  },
  {
    version: "0.1.40",
    items: {
      en: [
        "Wordle Duel: when you start your Run you choose where to play it, in the chat sidebar or in a separate window. In the sidebar the Run sits on the right of that chat only, and you can drag its edge to make it wider or narrower; one button moves it to a separate window and, from there, another puts it back in the chat sidebar",
      ],
      it: [
        "Wordle Duel: quando inizi la tua Run scegli dove giocarla, nella sidebar della chat o in una finestra esterna. Nella sidebar la Run sta a destra solo di quella chat e puoi trascinarne il bordo per allargarla o restringerla; un pulsante la sposta in una finestra esterna e, da lì, un altro la rimette nella sidebar della chat",
      ],
    },
  },
  {
    version: "0.1.39",
    items: {
      en: [
        "New /idea-validator command: write a business idea after it and the AI helper analyzes it like a strategy consultant, in chapters: originality and competitors, risks, target audience, what competitors are not covering, market entry, saturation and demand, monetization, and a final verdict with a score for the idea's chances of standing out. In chat you see a dashboard with the key numbers and a score chart; “Open full analysis” shows everything, with tables, and lets you copy the text or the statistics. Add --skeptic for a harsher analysis",
        "Commands such as /ask or /idea-validator are highlighted, both while you type them in the message box and in the message sent in chat",
      ],
      it: [
        "Nuovo comando /idea-validator: scrivi dopo un'idea di business e l'AI helper la analizza come un consulente strategico, in capitoli: originalità e competitor, rischi, target audience, cosa non coprono i competitor, difficoltà di entrare nel mercato, saturazione e domanda, monetizzazione e un verdetto finale con un voto sulle possibilità dell'idea di emergere. In chat vedi una dashboard con i numeri chiave e un grafico dei punteggi; «Apri analisi completa» mostra tutto, con tabelle, e permette di copiare il testo o le statistiche. Aggiungi --skeptic per un'analisi più severa",
        "I comandi come /ask o /idea-validator sono evidenziati, sia mentre li scrivi nel campo del messaggio sia nel messaggio inviato in chat",
      ],
    },
  },
  {
    version: "0.1.38",
    items: {
      en: ["When you switch back to the Chat window, the cursor is already in the message box of the open chat, so you can start typing right away"],
      it: ["Tornando sulla finestra di Chat il cursore è già nel campo di scrittura della chat aperta, così puoi iniziare a scrivere subito"],
    },
  },
  {
    version: "0.1.37",
    items: {
      en: [
        "Italian Wordle Duel accepts about 220 more words as guesses, such as ghiro, eremo, alici and ebano",
        "When you hover over a message sent right after another, its time now shows at the end of the text instead of on the left",
        "Windows: opening Chat again while it is already running in the notification area now brings back the open window instead of starting a second copy, so notifications no longer arrive twice",
        "New “Desktop notifications” switch in Settings › Notifications: turn it off to stop the alerts, the sound and the flashing icon for new messages",
      ],
      it: [
        "Il Wordle Duel in italiano accetta circa 220 parole in più come tentativi, come ghiro, eremo, alici ed ebano",
        "Passando il mouse su un messaggio inviato subito dopo un altro, l'ora ora compare in fondo al testo invece che a sinistra",
        "Windows: riaprire Chat mentre è già attiva nell'area di notifica ora riporta la finestra aperta invece di avviarne una seconda copia, così le notifiche non arrivano più doppie",
        "Nuovo interruttore «Notifiche desktop» in Impostazioni › Notifiche: spegnilo per non ricevere più avvisi, suono e lampeggio dell'icona per i nuovi messaggi",
      ],
    },
  },
  {
    version: "0.1.36",
    items: {
      en: [
        "Geo Duel: type /geo in a direct chat, pick Italy, Europe or World and 3 or 5 Rounds, and challenge a friend on the same places. Each of you plays a Run whenever you like within 24 hours: in every Round the name of a place appears and you have 60 seconds to click where it is on a map with no names. The closer you click, the more points; the result shows up in the chat and in the Games tab. You can also choose a photo instead of the name as the clue: guess where the photo was taken",
      ],
      it: [
        "Geo Duel: scrivi /geo in una chat diretta, scegli Italia, Europa o Mondo e 3 o 5 round, e sfida un amico sugli stessi posti. Ognuno gioca la sua Run quando vuole, entro 24 ore: a ogni round compare il nome di un posto e hai 60 secondi per cliccare dov'è su una mappa senza nomi. Più clicchi vicino, più punti; il risultato arriva in chat e nella scheda Giochi. Come indizio puoi scegliere anche una foto al posto del nome: indovina dove è stata scattata",
      ],
    },
  },
  {
    version: "0.1.35",
    items: {
      en: [
        "A team pinned while it is playing shows that match even when it is not in the team's own league, such as a national team in the Nations League or a club in a cup",
        "New “Start at login” switch in Preferences, off by default: Chat starts by itself when you sign in to your computer; on Windows it starts hidden in the notification area",
      ],
      it: [
        "Una squadra pinnata mentre sta giocando mostra quella partita anche quando non è del suo campionato, come una nazionale in Nations League o un club in una coppa",
        "Nuovo interruttore «Avvia all'accesso» nelle Preferenze, spento di default: Chat si avvia da sola quando accedi al computer; su Windows parte nascosta nell'area di notifica",
      ],
    },
  },
  {
    version: "0.1.34",
    items: {
      en: [
        "The match drawer opens beside the chat, which narrows so messages and the message box stay visible; it stays open until you close it, follows the team to its next match, and each chat remembers its own drawer",
        "The Match tab of the drawer draws both lineups on one pitch, with each player's goals, cards and substitutions, the bench with whoever came on, a centred timeline of events and the stats",
        "The Matches tab of the drawer lists the team's next three matches and its last ten results, each with its competition and a W/D/L badge",
        "A finished match in the Matches tab opens its details in the Match tab, with a Back link to the team's current match",
        "The Standings tab of the drawer shows a table for each competition the team plays this season, with its group in a group stage, its path in a cup and the knockout rounds once the league phase is over",
        "In a derby, the Matches and Standings tabs of the drawer switch between the two pinned teams with a two-crest switch that opens on the team pinned first, and the competition stays if the other team plays it too, otherwise it falls back to the derby's competition",
      ],
      it: [
        "Il drawer della partita si apre accanto alla chat, che si restringe per lasciare visibili i messaggi e il campo di scrittura; resta aperto finché non lo chiudi, segue la squadra alla partita successiva e ogni chat ricorda il proprio drawer",
        "Il tab Partita del drawer disegna le due formazioni su un solo campo, con gol, cartellini e sostituzioni di ogni giocatore, la panchina con chi è entrato, gli eventi su una linea centrale e le statistiche",
        "Il tab Partite del drawer elenca le prossime tre partite della squadra e gli ultimi dieci risultati, ognuno con la competizione e il badge V/N/P",
        "Una partita finita nel tab Partite apre i suoi dettagli nel tab Partita, con un link per tornare alla partita attuale della squadra",
        "Il tab Classifica del drawer mostra la tabella di ogni competizione della squadra in questa stagione, con il suo girone in una fase a gironi, il suo percorso in una coppa e i turni a eliminazione quando la fase campionato è finita",
        "In un derby, i tab Partite e Classifica del drawer passano da una squadra pinnata all'altra con uno scambio di due stemmi che si apre sulla squadra pinnata per prima, e la competizione resta se anche l'altra squadra la gioca, altrimenti torna a quella del derby",
      ],
    },
  },
  {
    version: "0.1.33",
    items: {
      en: ["A team pin keeps showing the match being played instead of jumping ahead to the team's following fixture"],
      it: ["La squadra pinnata continua a mostrare la partita in corso invece di passare a quella successiva"],
    },
  },
  {
    version: "0.1.31",
    items: {
      en: [
        "Team pins: type /calcio and a team name in a direct chat to pin up to three football teams at the top of the chat. Each shows its next match, the live score and the final score, and a click opens goals, cards, lineups and stats",
      ],
      it: [
        "Squadre pinnate: scrivi /calcio e il nome di una squadra in una chat diretta per fissare fino a tre squadre in cima alla chat. Ognuna mostra la prossima partita, il risultato in diretta e quello finale, e con un clic vedi gol, cartellini, formazioni e statistiche",
      ],
    },
  },
  {
    version: "0.1.30",
    items: {
      en: ["Pin messages in a chat or group: pinned messages are visible to everyone and only the person who pinned one can unpin it"],
      it: ["Puoi pinnare messaggi in una chat o in un gruppo: i messaggi pinnati li vedono tutti e solo chi li ha pinnati può rimuovere il pin"],
    },
  },
  {
    version: "0.1.29",
    items: {
      en: ["Wordle Duel tiles keep the same colours in every theme: green for the right letter in the right place, yellow for a letter in the wrong place, red for a letter not in the word"],
      it: ["Le caselle del Wordle Duel hanno gli stessi colori in ogni tema: verde per la lettera al posto giusto, giallo per la lettera al posto sbagliato, rosso per la lettera che non c'è"],
    },
  },
  {
    version: "0.1.28",
    items: {
      en: [
        "Wordle Duel: type /wordle in a direct chat to challenge a friend on the same five-letter word, in Italian or English. Each of you plays a timed Run (1, 5 or 10 minutes) whenever you like within 24 hours, and the card shows the result once you have both finished, or when the Duel closes: fewer guesses wins, then the faster Run",
      ],
      it: [
        "Wordle Duel: scrivi /wordle in una chat diretta per sfidare un amico sulla stessa parola di cinque lettere, in italiano o in inglese. Ognuno gioca quando vuole, entro 24 ore, una Run a tempo (1, 5 o 10 minuti), e la scheda mostra il risultato quando avete finito entrambi, o quando il Duel si chiude: vince chi usa meno tentativi, poi la Run più veloce",
      ],
    },
  },
  {
    version: "0.1.23",
    items: {
      en: [
        "“Get summary” moves into the hover toolbar next to the add-reaction smile (YouTube and Spotify cards keep their own icon)",
        "Uploaded images sit in a small bordered card; a spinner shows while older messages load",
        "Click a profile picture in someone's profile to see it large; new profile pictures are saved in higher quality",
        "On Windows, the X hides the window in the notification area instead of closing the app, so messages keep coming in; the icon shows a red dot when there are unread messages; click it to reopen the window, or choose “Quit” from its menu to close the app",
      ],
      it: [
        "«Ottieni riassunto» passa nella barra al passaggio del mouse, accanto alla faccina delle reazioni (le card di YouTube e Spotify mantengono la loro icona)",
        "Le immagini caricate stanno in una piccola card con bordo; uno spinner compare mentre si caricano i messaggi più vecchi",
        "Clicca la foto nel profilo di qualcuno per vederla in grande; le nuove foto profilo vengono salvate in qualità migliore",
        "Su Windows la X nasconde la finestra nell'area di notifica invece di chiudere l'app, così i messaggi continuano ad arrivare; l'icona mostra un bollino rosso se ci sono messaggi non letti; clic sull'icona per riaprire la finestra, «Esci» dal suo menu per chiudere l'app",
      ],
    },
  },
  {
    version: "0.1.22",
    items: {
      en: [
        "Messages made only of emoji are shown larger: 1.6× for several, 4× for a single one",
        "On macOS, after an update the app reopens from the same place, so the Dock keeps a single icon",
      ],
      it: [
        "I messaggi fatti solo di emoji si vedono più grandi: 1,6 volte se sono più d'una, 4 volte se è una sola",
        "Su macOS, dopo un aggiornamento l'app si riapre dallo stesso posto, così nel Dock resta una sola icona",
      ],
    },
  },
  {
    version: "0.1.21",
    items: {
      en: [
        "Ping indicator next to your status, under your avatar, next to the paperclip or at the bottom left or right of the sidebar (green under 100 ms, orange up to 350 ms, red above); choose where to show it, or hide it, in Preferences",
      ],
      it: [
        "Indicatore del ping accanto allo stato, sotto l'avatar, accanto alla graffetta o in fondo alla sidebar a sinistra o a destra (verde sotto 100 ms, arancione fino a 350 ms, rosso oltre); dalle Preferenze scegli dove mostrarlo o nasconderlo",
      ],
    },
  },
  {
    version: "0.1.17",
    items: {
      en: [
        "YouTube and Spotify links play right inside the chat, and the player can be resized by dragging its corner; pasted “Embed” code from Spotify or YouTube shows the player too",
        "When a link or video can't be summarized, the button is replaced by a message for everyone",
        "New game: /stone-paper-scissors challenges the other person in a direct chat to a best-of-3 with a countdown every round",
        "New game: /quiz3 and /quiz5 — each player picks 3 or 5 topics (or “Random”), the AI writes one question per topic, and you both answer against a countdown; the right answer turns green and the score updates",
        "New “Games” tab in the chat's media with results and statistics",
      ],
      it: [
        "I link di YouTube e Spotify si riproducono direttamente in chat, e il player si ridimensiona trascinando l'angolo; anche il codice «Incorpora» incollato da Spotify o YouTube mostra il player",
        "Quando un link o un video non si può riassumere, il bottone viene sostituito da un messaggio per tutti",
        "Nuovo gioco: /stone-paper-scissors sfida l'altra persona in una chat diretta a una partita al meglio di 3, con un conto alla rovescia a ogni round",
        "Nuovo gioco: /quiz3 e /quiz5 — ognuno sceglie 3 o 5 argomenti (o «Casuale»), l'AI scrive una domanda per argomento e rispondete a tempo; la risposta giusta diventa verde e il punteggio si aggiorna",
        "Nuova scheda «Giochi» nei media della chat con risultati e statistiche",
      ],
    },
  },
  {
    version: "0.1.16",
    items: {
      en: [
        "/ask answers cite their sources as short numbered links at the end of each paragraph, with a hover popup to copy the full link",
        "Edit a group straight from the sidebar: a pencil appears when you hover it",
        "Delete a group (only its creator can), with a double confirmation",
        "Public and private groups: public ones can be found under “Browse groups” and joined by anyone; private ones show a lock in the sidebar",
        "Add and remove group members at any time, and leave a group",
        "Release notes and the app version in the sidebar",
        "After an update, a window shows what's new in the installed version",
      ],
      it: [
        "Le risposte di /ask citano le fonti con link brevi numerati a fine paragrafo, con popup al passaggio del mouse per copiare il link completo",
        "Modifica un gruppo direttamente dalla sidebar: al passaggio del mouse compare una matita",
        "Elimina un gruppo (solo chi lo ha creato), con doppia conferma",
        "Gruppi pubblici e privati: quelli pubblici si trovano in «Esplora gruppi» e chiunque può unirsi; quelli privati hanno un lucchetto nella sidebar",
        "Aggiungi e rimuovi membri di un gruppo in qualsiasi momento, ed esci da un gruppo",
        "Note di rilascio e versione dell'app nella sidebar",
        "Dopo un aggiornamento una finestra mostra le novità della versione installata",
      ],
    },
  },
  {
    version: "0.1.15",
    items: {
      en: [
        "“Transcribe” is now “Get summary”",
        "Unread badge no longer disappears right away when the app is in the background",
        "Improvements to the summary feature in the conversation view",
      ],
      it: [
        "«Trascrivi» ora è «Ottieni riassunto»",
        "Il badge dei non letti non sparisce più subito quando l'app è in secondo piano",
        "Miglioramenti alla funzione di riassunto nella conversazione",
      ],
    },
  },
  {
    version: "0.1.14",
    items: {
      en: ["AI helper: summaries of links and long texts, /ask with web search, AI usage in Settings", "Link browser and preferences"],
      it: ["AI helper: riassunti di link e testi lunghi, /ask con ricerca sul web, utilizzo AI nelle Impostazioni", "Browser per i link e preferenze"],
    },
  },
  {
    version: "0.1.13",
    items: { en: ["New notification sounds"], it: ["Nuovi suoni di notifica"] },
  },
  {
    version: "0.1.12",
    items: { en: ["Notification badge on the Windows taskbar icon"], it: ["Badge delle notifiche sull'icona nella barra di Windows"] },
  },
  {
    version: "0.1.11",
    items: {
      en: ["Rename groups and give them an icon", "Notification settings and online/offline status", "Layout polish in the chat list"],
      it: ["Rinomina i gruppi e dai loro un'icona", "Impostazioni delle notifiche e stato online/offline", "Ritocchi al layout della lista chat"],
    },
  },
  {
    version: "0.1.10",
    items: { en: ["Messaging improvements and UI polish"], it: ["Miglioramenti ai messaggi e ritocchi all'interfaccia"] },
  },
  {
    version: "0.1.9",
    items: {
      en: ["“is typing…” indicator", "Profile modal: see details of a person and edit your own"],
      it: ["Indicatore «sta scrivendo…»", "Profilo: guarda i dettagli di una persona e modifica il tuo"],
    },
  },
  {
    version: "0.1.8",
    items: { en: ["Adjustable corner roundness"], it: ["Arrotondamento degli angoli regolabile"] },
  },
];
