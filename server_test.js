
const WebSocket = require('ws');

// Configurazione servo motori
const config = {
    port: 9002          // Porta WebSocket per il braccio
};

let base_angolo;
let intermedio_angolo;
let pinza_stato;
let home = false;
const type = 'status';

let rec = false;

class recClass{
    constructor(joint, value){
        this.joint = joint;
        this.value = value;
    }
}

var rec_array = []

var status = new Proxy({
    type,
    base_angolo,
    intermedio_angolo,
    pinza_stato
}, {
    set(target, prop, value) {
    if (rec){
        console.log(`🔍 Cambiamento: ${prop} da ${target[prop]} a ${value}`);
        var joint;
        switch(prop){
            case 'base_angolo':
                joint = 'joint1';
                break;
            case 'intermedio_angolo':
                joint = 'joint2';
                break;
            case 'pinza_stato':
                joint = 'pinza';
                break;    
        }
        rec_array.push(new recClass(joint, value));
    }
    target[prop] = value;
    return true;
    }
  });

    // Crea server WebSocket per il braccio
    const wss = new WebSocket.Server({ port: config.port });
    console.log(`Arm WebSocket server started on port ${config.port}`);

    wss.on('connection', (ws) => {
        console.log('New arm client connected');
        
        function delay(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        }
        
        async function doRec(name) {
            fs.readFile('recs.json', 'utf8', async (err, data) => {  // Aggiungi 'utf8' per leggere come stringa
                if (err) {
                    console.error('Errore nella lettura del file:', err);
                    return;
                }
                data = JSON.parse(data);  // Parsing della stringa JSON
                
                for (let i = 0; i < data.length; i++) {
                    if (data[i].name == name) {
                        let prev;
                        for (let j = 0; j < data[i].rec.length; j++) {
                            let actual = data[i].rec[j];
                            if (j > 0) {    
                                prev = data[i].rec[j-1];
                            }
        
                            if (actual.joint) {  // Aggiungi il controllo che 'actual.joint' esista
                                if (actual.joint == "joint1") {
                                    status.base_angolo = actual.value;
                                    moveBase(status);
                                    ws.send(JSON.stringify(status));
                                    if (j > 0 && prev.joint == "pinza") {
                                        console.log("servoPinza.stop()");
                                    }
                                } else if (actual.joint == "joint2") {
                                    status.intermedio_angolo = actual.value;
                                    moveInter(status);
                                    ws.send(JSON.stringify(status));
                                    if (j > 0 && prev.joint == "pinza") {
                                        console.log("servoPinza.stop()");
                                    }
                                } else if (actual.joint == "pinza") {
                                    if (status.pinza_stato > actual.value) {
                                        openPliers();
                                        status.pinza_stato = actual.value;
                                        ws.send(JSON.stringify(status));
                                    } else if (status.pinza_stato < actual.value) {
                                        closePliers();
                                        status.pinza_stato = actual.value;
                                        ws.send(JSON.stringify(status));
                                    }
                                }
                            }
        
                            // Aspetta 50ms prima di passare alla prossima iterazione
                            await delay(50);
                        }
                        console.log("servoPinza.stop()");
                    }
                    ws.send("ready");
                }
                
            });
        }

        ws.on('message', (message) => {
            const cmd = message.toString().replace('#', '').trim();
            console.log('Received command:', cmd);

            switch(cmd) {
                case 'joint1_front':
                    if (home) home = false;
                    if (status.base_angolo >= 150) break;

                    status.base_angolo += 2;
                    moveBase(status);
                    ws.send(JSON.stringify(status));
                    break;
                case 'joint1_back':
                    if (home) home = false;
                    if (status.base_angolo <= 50) break;
                    
                    status.base_angolo -= 2;
                    moveBase(status);
                    ws.send(JSON.stringify(status));
                    break;
                case 'joint2_front':
                    if (home) home = false;
                    if (status.intermedio_angolo >= 150) break;
                    
                    status.intermedio_angolo += 2;
                    moveInter(status);
                    ws.send(JSON.stringify(status));
                    break;
                case 'joint2_back':
                    if (home) home = false;
                    if (status.intermedio_angolo <= 30) break;
                    
                    status.intermedio_angolo -= 2;
                    moveInter(status);
                    ws.send(JSON.stringify(status));
                    break;
                case 'pliers_open':
                    if (home) home = false;
                    if (status.pinza_stato <= 0) break;
                    status.pinza_stato -= 2;
                    openPliers();
                    ws.send(JSON.stringify(status));
                    break;
                case 'pliers_close':
                    if (home) home = false;
                    if (status.pinza_stato >= 100) break;

                    status.pinza_stato += 2;
                    closePliers();
                    ws.send(JSON.stringify(status));
                    break;
                case 'arm_stop':
                    // Non serve fare nulla, i servo mantengono la posizione
                    console.log('Arm movement stopped');
                    console.log("servoPinza.stop()");
                    break;
                case 'home':
                    console.log("Going Home...{Base a 100, Intermedio 90, pinza aperta}");
                    status.base_angolo = 100;
                    status.intermedio_angolo = 90;
                    status.pinza_stato = 0;
                    console.log("servoDestro.to(" + status.base_angolo + ", 900);");
		            console.log("servoSinistro.to(" + status.base_angolo + ", 900);");
                    console.log("servoCentrale.to(" + status.intermedio_angolo + ", 900);");
                    console.log("pinza.ccw(0.2);");
                    setTimeout(() => {
                        console.log("servoPinza.stop();")
                        console.log("ready");
                        ws.send("ready");
                        home = true;
                        ws.send(JSON.stringify(status));
                    }, 2000);
                    break;
                case 'start_rec':
                    if (home){
                        rec = true;
                    }else{
                        let m = {
                            type: 'alert',
                            msg: 'You must go home before starting a REC'
                        }
                        ws.send(JSON.stringify(m));
                    }
                    break;
                case 'end_rec':
                    rec = false;
                    var to_send = {
                        type: 'rec',
                        rec: rec_array
                    }
                    ws.send(JSON.stringify(to_send));
                    rec_array = [];
                    break;
                default:
                    if (!JSON.parse(cmd).type == 'do_rec'){
                        console.log('Unknown command:', cmd);
                    }else{
                        if (home){
                            home = false;
                            doRec(JSON.parse(cmd).name);
                        }else{
                            let m = {
                                type: 'alert',
                                msg: 'You must go home before starting a REC'
                            }
                            console.log('ready');
                            ws.send('ready');
                            ws.send(JSON.stringify(m));
                        }
                    }
                    break;
            }
        });

        ws.on('close', () => {
            console.log('Arm client disconnected');
        });
    });

    // Muove la base in modo graduale
    function moveBase(status) {
        console.log("servoDestro.to("+status.base_angolo+",20);");
        console.log("servoSinistro.to("+status.base_angolo+",20);");
    }

    function moveInter(status){
        console.log("servoIntermedio.to(" + status.intermedio_angolo +", 20);");
    }

    function openPliers(){
        console.log("servoPinza.ccw(0.2)");
    }

    function closePliers(){
        console.log("servoPinza.cw(0.2)");
    }

    // Chiude tutto alla chiusura del programma
    process.on('SIGINT', () => {
        console.log('Shutting down...');
        wss.close();
        process.exit();
    });




    const express = require('express');
    const path = require('path');
    const cors = require('cors'); // importa il middleware CORS
    const fs = require('fs');
    const bodyParser = require('body-parser');
const { publicEncrypt } = require('crypto');
    
    const app = express();
    const PORT = 3000;
    
    // Abilita CORS per tutte le richieste
    app.use(cors());
    
    // Endpoint per i dati JSON
    app.get('/dati', (req, res) => {
      res.sendFile(path.join(__dirname, 'recs.json'));
    });
    
    // Serve anche file statici dalla cartella "public"
    app.use(express.static('public'));
    
// Middleware per il parsing del JSON nelle richieste
app.use(bodyParser.json());

// Percorso per riscrivere il file JSON
app.post('/aggiorna-json', (req, res) => {
  const newJsonString = JSON.stringify(req.body); // Riceve il JSON dal client
  
  // Scrivere nel file
  fs.writeFile('recs.json', newJsonString, (err) => {
    if (err) {
      console.error('Errore nella scrittura del file:', err);
      return res.status(500).send('Errore nel salvataggio del file.');
    }
    res.status(200).json({ message: 'File aggiornato con successo!' });
  });
});

    // Avvia il server
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server attivo su http://0.0.0.0:${PORT}`);
    });
