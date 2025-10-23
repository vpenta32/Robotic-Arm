let ws_arm;
let reconnectAttempts_arm = 0;
const maxReconnectAttempts_arm = 5;
// Variabili per il controllo progressivo del braccio
let armInterval;
let currentArmCommand = null;
const armStepInterval = 50; // ms tra ogni comando
const armReconnectDelay = 2000; // ms tra tentativi di riconnessione

var rec = false;
var ready = false;
var base_angolo;
var intermedio_angolo;
var pinza_stato;

function updateStatus(data){
    data = JSON.parse(data);
    base_angolo = data.base_angolo;
    intermedio_angolo = data.intermedio_angolo;
    pinza_stato = data.pinza_stato;
    grab_stato = data.grab;
    document.getElementById("base-pos").innerHTML = base_angolo;
    document.getElementById("inter-pos").innerHTML = intermedio_angolo;
    if (!grab_stato){
        document.getElementById("pliers-state").innerHTML = pinza_stato;
        document.getElementById("grabBtn").classList.replace('btn-danger', 'btn-warning');
    }else{
        document.getElementById("pliers-state").innerHTML = "xx";
    }
}

function filterRec(rec){
    const filtered = [];
    let previousWasArmStop = false;

    for (const item of rec) {
      if (item.joint === "arm_stop") {
        if (!previousWasArmStop) {
          filtered.push(item);
          previousWasArmStop = true;
        }
      } else {
        filtered.push(item);
        previousWasArmStop = false;
      }
    }

    return filtered;
}

function adjustRec(rec){
    const result = [];
    let currentGroup = null;
    let step = null;

    for (let i = 0; i < rec.length; i++) {
      const item = rec[i];

      if (!currentGroup) {
        currentGroup = {
          joint: item.joint,
          start_value: item.value,
          end_value: item.value
        };
        step = null;
      } else if (item.joint === currentGroup.joint) {
        const diff = item.value - currentGroup.end_value;

        if (step === null) {
          step = diff;
          currentGroup.end_value = item.value;
        } else if (diff === step) {
          currentGroup.end_value = item.value;
        } else {
          result.push(currentGroup);
          currentGroup = {
            joint: item.joint,
            start_value: item.value,
            end_value: item.value
          };
          step = null;
        }
      } else {
        result.push(currentGroup);
        currentGroup = {
          joint: item.joint,
          start_value: item.value,
          end_value: item.value
        };
        step = null;
      }
    }

    if (currentGroup) {
      result.push(currentGroup);
    }

    return result;
}

function saveRec(name, desc, rec) {
    rec = filterRec(rec);
    rec = adjustRec(rec);
    var actual_rec = {
        name: name,
        description: desc,
        rec: rec
    };

    fetch('http://192.168.1.248:3000/dati')  // ← IP del Raspberry
        .then(res => res.json())
        .then(fdata => {
            // Verifica se il nome esiste già nell'array
            const isNameExist = fdata.some(item => item.name === name);

            if (isNameExist) {
                // Mostra un alert se il nome esiste già
                alert('Il nome esiste già, non è possibile aggiungere il record.');
                return;  // Interrompi l'esecuzione della funzione
            }

            // Aggiungi il nuovo record all'array ricevuto
            fdata.push(actual_rec);

            // Converte i dati in formato JSON
            const rec_data_new = JSON.stringify(fdata);

            // Invia la richiesta POST per aggiornare il file JSON
            return fetch('http://192.168.1.248:3000/aggiorna-json', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: rec_data_new
            });
        })
        .then(response => response.json())  // Ottieni la risposta del server
        .then(data => {
            console.log('File aggiornato:', data);
        })
        .catch(error => {
            console.error('Errore:', error);
        });
    full_rec = "";
}

function getRecs(){
    fetch('http://192.168.1.248:3000/dati')  // ← IP del Raspberry
        .then(res => res.json())  // Parsing della risposta come JSON
        .then(data => console.log(data))  // `data` è il risultato della conversione JSON
        .catch(error => console.error('Errore:', error));  // Per gestire eventuali errori
}


function deleteRec(name) {
    fetch('http://192.168.1.248:3000/dati') // ← IP del Raspberry
        .then(res => res.json())
        .then(fdata => {
            // Verifica se il nome esiste
            const index = fdata.findIndex(item => item.name === name);

            if (index === -1) {
                alert('Nessuna rec trovata con questo nome.');
                return; // Interrompi
            }

            // Rimuovi la rec dall'array
            fdata.splice(index, 1);

            // Converti in JSON
            const updatedData = JSON.stringify(fdata);

            // Invia al server per salvare il nuovo JSON
            return fetch('http://192.168.1.248:3000/aggiorna-json', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: updatedData
            });
        })
        .then(response => response.json())
        .then(data => {
            console.log('Rec eliminata con successo:', data);
        })
        .catch(error => {
            console.error('Errore:', error);
        });
}

console.log('deleteRec:', typeof deleteRec);
window.deleteRec = deleteRec;

var full_rec;

// Connessione al braccio
function connect_arm() {
    // MODIFICA QUESTA RIGA CON L'IP DEL TUO SERVER NODE.JS
    // Esempio: 'ws://192.168.1.100:9002' (porta diversa dalla macchina)
    ws_arm = new WebSocket('ws://192.168.1.248:9002');

    ws_arm.onopen = function() {
        console.log('Connected to arm');
        updateConnectionStatus('arm', true);
        reconnectAttempts_arm = 0;
    };

    ws_arm.onclose = function() {
        updateConnectionStatus('arm', false);
        if (reconnectAttempts_arm < maxReconnectAttempts_arm) {
            reconnectAttempts_arm++;
            setTimeout(connect_arm, armReconnectDelay);
        }
    };

    ws_arm.onmessage = function(event) {
        console.log('Message from arm:', event.data);
        if (event.data == "ready"){
            ready = true;
        }else if (JSON.parse(event.data).type == 'status'){
            updateStatus(event.data);
        }else if (JSON.parse(event.data).type == 'alert'){
            alert(JSON.parse(event.data).msg);
            if (JSON.parse(event.data).msg == 'Devi andare in HOME prima di registrare' ){
                rec = false;
                document.getElementById("recBtn").classList.replace('btn-danger', 'btn-warning');
                document.getElementById("recBtn").innerHTML = "Start Rec";
            }
        }else if (JSON.parse(event.data).type == 'rec'){
            full_rec = JSON.parse(event.data).rec;
            showPopup((data) => {
                saveRec(data.name, data.description, JSON.parse(event.data).rec);
            });
        }
    };
}



// Aggiorna lo stato della connessione nell'UI
function updateConnectionStatus(type, isConnected) {
    const statusElement = document.getElementById(`connectionStatus${type === 'arm' ? '-arm' : ''}`);
    const textElement = document.getElementById(`connectionText${type === 'arm' ? '-arm' : ''}`);
    
    if (isConnected) {
        statusElement.classList.replace('disconnected', 'connected');
        textElement.textContent = 'Connected';
        sendCommand_arm('home');
        /* base_angolo = 100;
        intermedio_angolo = 90;
        pinza_stato = 0;
        document.getElementById("base-pos").innerHTML = base_angolo;
        document.getElementById("inter-pos").innerHTML = intermedio_angolo;
        document.getElementById("pliers-state").innerHTML = pinza_stato; */
    } else {
        statusElement.classList.replace('connected', 'disconnected');
        textElement.textContent = 'Disconnected';
    }
}

// Invia comando al braccio
function sendCommand_arm(command) {
    if (ws_arm && ws_arm.readyState === WebSocket.OPEN) {
        if (command == 'home' || command.includes("do_rec")){
            ready = false;
        }
        if (command == "start_rec"){
            rec = true;
            document.getElementById("recBtn").classList.replace('btn-warning', 'btn-danger');
            document.getElementById("recBtn").innerHTML = "Stop Rec";
        }
        if (command == "end_rec"){
            rec = false;
            document.getElementById("recBtn").classList.replace('btn-danger', 'btn-warning');
            document.getElementById("recBtn").innerHTML = "Start Rec";
        }
        if (command == "grab"){
            if (!grab_stato){
                document.getElementById("grabBtn").classList.replace('btn-warning', 'btn-danger');
                document.getElementById("pliers-state").innerHTML = "xx";
            }else{
                document.getElementById("grabBtn").classList.replace('btn-danger', 'btn-warning');
                ready = false;
            }
        }
        ws_arm.send(`${command}#`);
        console.log('Sent arm command:', command);
    } else {
        console.warn('Arm WebSocket not connected');
    }
}

// Gestione pressione pulsante braccio
function handleButtonPress_arm(command) {
    currentArmCommand = command;   
    if (ready){
        if (!(command == "home" && rec)){
            sendCommand_arm(command);
        }else{
            console.log("Can't go home while making a rec");
        }
    }else{
        console.log("Cannot send commands while going home or executing a REC");
    }
    
    
    // Avvia l'invio ripetuto del comando per movimento continuo
    armInterval = setInterval(() => {
        if (ready){
            if (currentArmCommand === command) {
                sendCommand_arm(command);
            }
        }else{
            console.log("Cannot send commands while going home");
        }
    }, armStepInterval);
}

// Gestione rilascio pulsante braccio
function handleButtonRelease_arm() {
    currentArmCommand = null;
    clearInterval(armInterval);
    if (ready){
        sendCommand_arm('arm_stop');
    }else{
        console.log("Cannot send commands while going home");
    }
}

// Configura i pulsanti del braccio
function setupArmControlButtons() {
    const controlButtonsArm = document.querySelectorAll('.control-btn-arm');
    
    controlButtonsArm.forEach(button => {
        const command = button.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
        if (!command) return;
        
        button.removeAttribute('onclick');
        
        // Mouse events
        button.addEventListener('mousedown', () => handleButtonPress_arm(command));
        button.addEventListener('mouseup', handleButtonRelease_arm);
        button.addEventListener('mouseleave', handleButtonRelease_arm);
        
        // Touch events
        button.addEventListener('touchstart', (e) => {
            e.preventDefault();
            handleButtonPress_arm(command);
        });
        button.addEventListener('touchend', (e) => {
            e.preventDefault();
            handleButtonRelease_arm();
        });
        button.addEventListener('touchcancel', (e) => {
            e.preventDefault();
            handleButtonRelease_arm();
        });
    });
}
// Inizializzazione
document.addEventListener('DOMContentLoaded', function() {
    connect_arm();
    setupArmControlButtons();
});


function showPopup(onSaveCallback) {
    // Crea lo sfondo scuro
    const overlay = document.createElement("div");
    overlay.style.position = "fixed";
    overlay.style.top = 0;
    overlay.style.left = 0;
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.backgroundColor = "rgba(0, 0, 0, 0.5)";
    overlay.style.display = "flex";
    overlay.style.justifyContent = "center";
    overlay.style.alignItems = "center";
    overlay.style.zIndex = 1000;

    // Crea la finestra popup
    const popup = document.createElement("div");
    popup.style.backgroundColor = "white";
    popup.style.padding = "20px";
    popup.style.borderRadius = "8px";
    popup.style.width = "300px";
    popup.style.boxShadow = "0 2px 10px rgba(0,0,0,0.3)";
    
    popup.innerHTML = `
        <h3>Inserisci i dati</h3>
        <label for="popupName">Nome:</label><br>
        <input type="text" id="popupName" style="width: 100%; margin-bottom: 10px;"><br>
        <label for="popupDesc">Descrizione:</label><br>
        <textarea id="popupDesc" rows="3" style="width: 100%; margin-bottom: 10px;"></textarea><br>
        <button id="popupSaveBtn">Salva</button>
        <button id="popupCancelBtn" style="margin-left: 10px;">Annulla</button>
    `;

    overlay.appendChild(popup);
    document.body.appendChild(overlay);

    // Gestione pulsanti
    document.getElementById("popupSaveBtn").onclick = () => {
        const name = document.getElementById("popupName").value.trim();
        const desc = document.getElementById("popupDesc").value.trim();
        if (onSaveCallback) onSaveCallback({ name, description: desc });
        document.body.removeChild(overlay);
    };

    document.getElementById("popupCancelBtn").onclick = () => {
        document.body.removeChild(overlay);
    };
}






//Recs
function addRow(nome, descrizione, datiExtra) {
  const table = document.getElementById("recordings-table");

  // --- Riga principale
  const mainRow = document.createElement("tr");
  mainRow.style = "border:0.5px solid; height: 50px";

  const nameCell = document.createElement("td");
  nameCell.innerHTML = `
    <p class="name">
      ${nome} - <font color="gray" class="desc">${descrizione}</font>
    </p>
  `;

  const buttonCell = document.createElement("td");
  buttonCell.innerHTML = `
    <button class="btn btn-success play-btn">Play</button>`;

    if (nome != "Default"){
        buttonCell.innerHTML += ' <button class="btn btn-danger delete-btn">Delete</button><button class="btn btn-secondary toggle-btn">Show moves</button>';
    }
  

  mainRow.appendChild(nameCell);
  mainRow.appendChild(buttonCell);

  // --- Riga dei dettagli
  const detailRow = document.createElement("tr");
  detailRow.className = "dettagli-row";
  detailRow.style.display = "none";

  const detailCell = document.createElement("td");
  detailCell.colSpan = 2;

  let htmlContent = `<div style="padding: 10px;">`;
  htmlContent += `<p><strong>Steps:</strong></p>`;

  datiExtra.forEach(obj => {
    Object.entries(obj).forEach(([key, value]) => {
      htmlContent += `
        <label>${key}: 
          <input type="text" class="form-control" value="${value}" readonly style="margin-bottom: 5px;" />
        </label><br/>
      `;
    });
    htmlContent += `<hr/>`;
  });

  htmlContent += `</div>`;
  detailCell.innerHTML = htmlContent;
  detailRow.appendChild(detailCell);

  // --- Inserisci le righe all'inizio della tabella
  table.insertBefore(detailRow, table.firstChild);
  table.insertBefore(mainRow, table.firstChild);

  // --- Toggle dettagli
  if (nome != "Default"){
    const toggleBtn = buttonCell.querySelector('.toggle-btn');
    toggleBtn.addEventListener('click', function () {
        if (detailRow.style.display === "none") {
        detailRow.style.display = "";
        toggleBtn.textContent = "Hide moves";
        } else {
        detailRow.style.display = "none";
        toggleBtn.textContent = "Show moves";
        }
    });
    }

  // --- Pulsanti Play e Delete
  const playBtn = buttonCell.querySelector('.play-btn');
  const deleteBtn = buttonCell.querySelector('.delete-btn');

  playBtn.addEventListener('click', () => {
    ws_arm.send(JSON.stringify({ type: "do_rec", name: nome }));
  });
  if (nome != "Default"){
    deleteBtn.addEventListener('click', () => {
        deleteRec(nome);
    });
  }
}



var recs;

function getRecs() {
    fetch('http://192.168.1.248:3000/dati')  // IP del Raspberry
        .then(res => res.json())            // Parsing della risposta
        .then(data => {
            recs = data;                    // Assegna i dati
            fill();                         // Chiama la funzione solo dopo che i dati sono pronti
        })
        .catch(error => console.error('Errore:', error));
}


getRecs();

function fill(){
    recs.forEach(element => {
        console.log(element);
        addRow(element.name, element.description, element.rec);
    });       
}

